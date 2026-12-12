import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { useUserStore } from "@/features/auth/stores/user";
import { getImprovements, ImprovementApiError } from "@/features/improvement/api/improvementApi";
import type {
  Improvement,
  ImprovementPage,
  ImprovementStatus,
} from "@/features/improvement/types/improvement";
import {
  isValidImprovementKeyFilter,
  IMPROVEMENT_KEY_MAX_LENGTH,
} from "@/features/improvement/utils/improvement";
import { buildImprovementIssueTaskDraft } from "@/features/improvement/utils/improvementTaskDraft";
import ProjectApi from "@/features/project/api/projectApi";
import type { ProjectSummary } from "@/features/project/types/project";
import { useTaskDraftPreparation } from "@/features/task/composables/useTaskDraftPreparation";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";

/** Backendの100件上限以下に制限した一回の表示件数。 */
const PAGE_SIZE = 20;

/**
 * 参照可能なProjectの改善課題を検索・cursor移動し、現在の課題からTask下書きを準備する。
 * 認証・Project・条件変更と破棄で古い応答を失効させる。定期polling・Task/課題の自動登録は行わない。
 */
export const useImprovementPage = () => {
  const user = useUserStore();
  const { expireSession } = useSessionExpiry();
  const canRead = computed(
    () =>
      user.accountId !== null &&
      user.hasPermission("TASK_READ") &&
      user.hasPermission("PROJECT_READ")
  );
  const projects = ref<ProjectSummary[]>([]);
  const projectId = ref<number | undefined>();
  const statusFilter = ref<ImprovementStatus | "ALL">("ALL");
  const keyFilter = ref("");
  const page = ref<ImprovementPage | null>(null);
  const selectedImprovement = ref<Improvement | null>(null);
  const errorMessages = ref<string[]>([]);
  const isProjectsLoading = ref(false);
  const hasLoadedProjects = ref(false);
  const isLoading = ref(false);
  const currentCursor = ref<number | undefined>();
  const previousCursors = ref<(number | undefined)[]>([]);
  const listRequests = createLatestRequestTracker();
  const projectRequests = createLatestRequestTracker();
  let disposed = false;
  let activeQuery: string | null = null;
  let appliedKey = "";
  const taskDraft = useTaskDraftPreparation(() => {
    const selected = selectedImprovement.value;
    return selected ? `${selected.projectId}:${selected.improvementId}:${selected.version}` : null;
  });
  const projectOptions = computed(() =>
    projects.value.map((project) => ({
      label: `${project.name} (${project.projectKey})${project.status === "ARCHIVED" ? " / アーカイブ" : ""}`,
      value: project.projectId,
    }))
  );

  /** 新しい表示対象では古い一覧・詳細・下書きとcursorを残さない。 */
  const clearList = (): void => {
    listRequests.begin();
    activeQuery = null;
    page.value = null;
    selectedImprovement.value = null;
    currentCursor.value = undefined;
    previousCursors.value = [];
    isLoading.value = false;
  };
  /** 利用者/参照権限変更と画面終了でProject取得も失効させる。 */
  const clearAll = (): void => {
    projectRequests.begin();
    projects.value = [];
    hasLoadedProjects.value = false;
    projectId.value = undefined;
    isProjectsLoading.value = false;
    errorMessages.value = [];
    clearList();
  };
  /** 401は共通Session破棄、403/404は旧表示を除去し、通信失敗は固定案内へ変換する。 */
  const handleFailure = async (error: unknown): Promise<void> => {
    if (isUnauthorizedApiError(error)) await expireSession(clearAll);
    else if (
      error instanceof ImprovementApiError &&
      (error.status === 403 || error.status === 404)
    ) {
      clearList();
      errorMessages.value = [
        "このProjectの改善課題を参照できません。Projectと権限を確認してください。",
      ];
    } else errorMessages.value = ["改善課題を取得できませんでした。もう一度操作してください。"];
  };
  /** 現在の参照先候補を取得する。Projectは自動選択せず、archive済みも参照候補に含める。 */
  const loadProjects = async (): Promise<void> => {
    if (disposed || !canRead.value) return;
    const isCurrent = projectRequests.begin();
    isProjectsLoading.value = true;
    errorMessages.value = [];
    try {
      const loaded = await ProjectApi.getProjects();
      if (!isCurrent()) return;
      projects.value = loaded;
      hasLoadedProjects.value = true;
      if (
        projectId.value !== undefined &&
        !loaded.some((project) => project.projectId === projectId.value)
      ) {
        projectId.value = undefined;
        clearList();
      }
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (isUnauthorizedApiError(error)) await expireSession(clearAll);
      else {
        clearAll();
        errorMessages.value = ["Projectを取得できませんでした。権限を確認して再読込してください。"];
      }
    } finally {
      if (isCurrent()) isProjectsLoading.value = false;
    }
  };
  /** 現在の条件に属する最新ページだけを反映する。同一待機要求はまとめる。 */
  const loadPage = async (beforeId: number | undefined): Promise<boolean> => {
    const sourceProjectId = projectId.value;
    if (
      disposed ||
      !canRead.value ||
      sourceProjectId === undefined ||
      !projects.value.some((project) => project.projectId === sourceProjectId)
    )
      return false;
    const query = `${sourceProjectId}:${statusFilter.value}:${appliedKey}:${beforeId ?? "first"}`;
    if (activeQuery === query) return false;
    activeQuery = query;
    const isCurrent = listRequests.begin();
    isLoading.value = true;
    selectedImprovement.value = null;
    errorMessages.value = [];
    try {
      const loaded = await getImprovements(
        sourceProjectId,
        statusFilter.value === "ALL" ? undefined : statusFilter.value,
        appliedKey || undefined,
        beforeId,
        PAGE_SIZE
      );
      if (!isCurrent()) return false;
      page.value = loaded;
      currentCursor.value = beforeId;
      return true;
    } catch (error: unknown) {
      if (isCurrent()) await handleFailure(error);
      return false;
    } finally {
      if (isCurrent()) {
        isLoading.value = false;
        activeQuery = null;
      }
    }
  };
  /** 空欄またはBackendと同じキー形式だけで先頭から検索する。 */
  const search = async (): Promise<void> => {
    if (disposed || !canRead.value) return;
    const key = keyFilter.value.trim();
    if (!isValidImprovementKeyFilter(key)) {
      errorMessages.value = [
        `課題キーは英大文字で始まる${IMPROVEMENT_KEY_MAX_LENGTH}文字以内の英大文字・数字・_・-で入力してください。`,
      ];
      return;
    }
    if (key !== appliedKey) {
      appliedKey = key;
      clearList();
    }
    if (await loadPage(undefined)) previousCursors.value = [];
  };
  /** 次の排他的cursorへ進み、成功した場合だけ戻り先を増やす。 */
  const nextPage = async (): Promise<void> => {
    const next = page.value?.nextBeforeId;
    if (isLoading.value || next == null) return;
    const previous = currentCursor.value;
    if (await loadPage(next)) previousCursors.value.push(previous);
  };
  /** 取得失敗では現在ページと戻り先を保持する。 */
  const previousPage = async (): Promise<void> => {
    if (isLoading.value || !previousCursors.value.length) return;
    if (await loadPage(previousCursors.value.at(-1))) previousCursors.value.pop();
  };
  /** 現在ページの行だけを詳細へ渡し、古いProjectやページのclickを採用しない。 */
  const openDetail = (improvement: Improvement): void => {
    if (disposed || !canRead.value || isLoading.value) return;
    const current = page.value?.improvements.find(
      (item) =>
        item.improvementId === improvement.improvementId && item.projectId === projectId.value
    );
    if (current) selectedImprovement.value = current;
  };
  /** 選択中の改善課題だけを、元Project/キー付きのTask下書きへ引き継ぐ。 */
  const prepareTask = async (): Promise<void> => {
    if (disposed || !canRead.value || !selectedImprovement.value) return;
    await taskDraft.open(buildImprovementIssueTaskDraft(selectedImprovement.value));
  };
  watch(
    [projectId, statusFilter],
    () => {
      clearList();
      errorMessages.value = [];
      void loadPage(undefined);
    },
    { flush: "sync" }
  );
  watch(
    [() => user.accountId, canRead],
    () => {
      clearAll();
      if (canRead.value) void loadProjects();
    },
    { flush: "sync" }
  );
  onMounted(() => {
    void loadProjects();
  });
  onScopeDispose(() => {
    disposed = true;
    clearAll();
  });
  return {
    canRead,
    projects,
    projectId,
    projectOptions,
    statusFilter,
    keyFilter,
    page,
    selectedImprovement,
    errorMessages,
    isProjectsLoading,
    hasLoadedProjects,
    isLoading,
    taskDraft,
    canPrevious: computed(() => !isLoading.value && previousCursors.value.length > 0),
    canNext: computed(() => !isLoading.value && page.value?.nextBeforeId != null),
    loadProjects,
    search,
    nextPage,
    previousPage,
    openDetail,
    prepareTask,
  };
};
