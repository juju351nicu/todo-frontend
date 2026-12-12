import { computed, onScopeDispose, ref, watch, type WatchSource } from "vue";
import { isNavigationFailure, useRouter } from "vue-router";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import { useUserStore } from "@/features/auth/stores/user";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import ProjectApi from "@/features/project/api/projectApi";
import type { ProjectSummary } from "@/features/project/types/project";
import {
  TASK_DETAIL_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@/features/task/constants/taskLimits";
import { TASK_DRAFT_QUERY_KEY, useTaskDraftStore } from "@/features/task/stores/taskDraft";
import type { PreparedTaskDraft, TaskDraftContent } from "@/features/task/types/taskDraft";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";

/** 出所が変われば入力を破棄し、明示選択したProjectのTaskフォームへ下書きを一度渡す。DB書込は行わない。 */
export const useTaskDraftPreparation = (sourceKey: WatchSource<string | number | null>) => {
  const user = useUserStore();
  const router = useRouter();
  const transfer = useTaskDraftStore();
  const { expireSession } = useSessionExpiry();
  const requests = createLatestRequestTracker();
  let disposed = false;
  const isOpen = ref(false);
  const isLoading = ref(false);
  const isNavigating = ref(false);
  const projectId = ref<number | undefined>();
  const projects = ref<ProjectSummary[]>([]);
  const title = ref("");
  const detail = ref("");
  const wasTruncated = ref(false);
  const errorMessages = ref<string[]>([]);
  const canPrepare = computed(
    () =>
      user.accountId !== null &&
      user.hasPermission("TASK_READ") &&
      user.hasPermission("TASK_CREATE") &&
      user.hasPermission("PROJECT_READ")
  );
  const projectOptions = computed(() =>
    projects.value.map((project) => ({
      label: `${project.name} (${project.projectKey})`,
      value: project.projectId,
    }))
  );

  /** close・記録切替・認証変更で入力と先行するProject応答を捨てる。 */
  const close = (): void => {
    requests.begin();
    isOpen.value = false;
    isLoading.value = false;
    projectId.value = undefined;
    projects.value = [];
    title.value = "";
    detail.value = "";
    errorMessages.value = [];
    wasTruncated.value = false;
  };

  /** 確認対象の本文を開き、参照可能なACTIVE参加Projectだけを登録先候補として取得する。 */
  const open = async (draft: PreparedTaskDraft): Promise<void> => {
    if (disposed || !canPrepare.value || isNavigating.value) return;
    close();
    const isCurrent = requests.begin();
    title.value = draft.title;
    detail.value = draft.detail;
    wasTruncated.value = draft.wasTruncated;
    isOpen.value = true;
    isLoading.value = true;
    try {
      const loaded = await ProjectApi.getProjects();
      if (!isCurrent()) return;
      projects.value = loaded.filter(
        (project) =>
          project.status === "ACTIVE" &&
          (project.projectRole !== null || user.hasRole("SYSTEM_ADMIN"))
      );
      if (!projects.value.length) errorMessages.value = ["Taskを登録できるProjectがありません。"];
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (isUnauthorizedApiError(error)) await expireSession(close);
      else
        errorMessages.value = [
          "登録先のProjectを取得できませんでした。権限を確認して開き直してください。",
        ];
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  };

  /** 入力済み下書きの識別子だけをURLへ渡す。遷移失敗では下書きを取り消して再操作を案内する。 */
  const continueToTask = async (
    content?: TaskDraftContent & { projectId: number | undefined }
  ): Promise<void> => {
    if (disposed || !canPrepare.value || !isOpen.value || isLoading.value || isNavigating.value)
      return;
    if (content) {
      projectId.value = content.projectId;
      title.value = content.title;
      detail.value = content.detail;
    }
    const destination = projects.value.find((project) => project.projectId === projectId.value);
    if (!destination || !title.value.trim() || !detail.value.trim()) {
      errorMessages.value = ["登録先Project・タイトル・詳細を入力してください。"];
      return;
    }
    if (
      title.value.trim().length > TASK_TITLE_MAX_LENGTH ||
      detail.value.trim().length > TASK_DETAIL_MAX_LENGTH
    ) {
      errorMessages.value = [
        `タイトルは${TASK_TITLE_MAX_LENGTH}文字以内、詳細は${TASK_DETAIL_MAX_LENGTH}文字以内にしてください。`,
      ];
      return;
    }
    const key = transfer.createDraft(destination.projectId, {
      title: title.value.trim(),
      detail: detail.value.trim(),
    });
    if (!key) return;
    const isCurrent = requests.begin();
    isNavigating.value = true;
    errorMessages.value = [];
    try {
      const failure = await router.push({
        name: ROUTE_NAMES.taskBoard,
        params: { projectId: destination.projectId },
        query: { [TASK_DRAFT_QUERY_KEY]: key },
      });
      if (isNavigationFailure(failure)) throw new Error("navigation cancelled");
    } catch {
      transfer.discardDraft(key);
      if (isCurrent())
        errorMessages.value = ["Taskの入力画面を開けませんでした。もう一度操作してください。"];
    } finally {
      isNavigating.value = false;
    }
  };

  watch([() => user.accountId, canPrepare, sourceKey], close, {
    flush: "sync",
  });
  onScopeDispose(() => {
    disposed = true;
    close();
  });
  return {
    canPrepare,
    isOpen,
    isLoading,
    isNavigating,
    projectId,
    projectOptions,
    title,
    detail,
    wasTruncated,
    errorMessages,
    open,
    close,
    continueToTask,
  };
};

/** Task下書きの確認Dialogが共有する状態と操作。 */
export type TaskDraftPreparation = ReturnType<typeof useTaskDraftPreparation>;
