import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { useUserStore } from "@/features/auth/stores/user";
import {
  getImprovements,
  ImprovementApiError,
  updateImprovementStatus,
} from "@/features/improvement/api/improvementApi";
import type {
  Improvement,
  ImprovementPage,
  ImprovementStatus,
  ImprovementStatusInput,
  ImprovementStatusRequest,
  ImprovementStatusSubmission,
} from "@/features/improvement/types/improvement";
import {
  isValidImprovementKeyFilter,
  IMPROVEMENT_KEY_MAX_LENGTH,
  isImprovementStatus,
  isValidImprovementStatusInput,
} from "@/features/improvement/utils/improvement";
import { buildImprovementIssueTaskDraft } from "@/features/improvement/utils/improvementTaskDraft";
import ProjectApi from "@/features/project/api/projectApi";
import type { ProjectSummary } from "@/features/project/types/project";
import { useTaskDraftPreparation } from "@/features/task/composables/useTaskDraftPreparation";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";

/** Backendの100件上限以下に制限した一回の表示件数。 */
const PAGE_SIZE = 20;
const STATUS_CONFLICT_MESSAGE =
  "ほかの操作で更新されています。最新状態を確認してから保存してください。入力内容は保持しています。";

/**
 * 参照可能なProjectの改善課題を検索・cursor移動し、対応状態の更新とTask下書きを準備する。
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
  const noticeMessage = ref("");
  const isStatusEditing = ref(false);
  const isSavingStatus = ref(false);
  const isRefreshingStatus = ref(false);
  const statusErrorMessages = ref<string[]>([]);
  const statusNeedsRefresh = ref(false);
  const statusPreviousDraft = ref<ImprovementStatusInput | null>(null);
  const statusEditorKey = ref(0);
  const isStatusBusy = computed(() => isSavingStatus.value || isRefreshingStatus.value);
  const statusPermission = computed(() => user.hasPermission("TASK_UPDATE"));
  const currentCursor = ref<number | undefined>();
  const previousCursors = ref<(number | undefined)[]>([]);
  const listRequests = createLatestRequestTracker();
  const projectRequests = createLatestRequestTracker();
  const statusRequests = createLatestRequestTracker();
  let refreshListOnDetailClose = false;
  let statusCommand: { fingerprint: string; request: ImprovementStatusRequest } | null = null;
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
  const canUpdateSelectedStatus = computed(() => {
    const selected = selectedImprovement.value;
    return (
      canRead.value &&
      statusPermission.value &&
      !isLoading.value &&
      selected !== null &&
      selected.projectId === projectId.value &&
      isImprovementStatus(selected.statusCode) &&
      projects.value.some(
        (project) => project.projectId === selected.projectId && project.status === "ACTIVE"
      ) &&
      (page.value?.statusUpdatableImprovementIds?.includes(selected.improvementId) ?? false)
    );
  });

  /** 開き直した画面へ古い保存通知・応答や再送commandを持ち越さない。 */
  const clearStatusEditor = (): void => {
    statusRequests.begin();
    statusEditorKey.value += 1;
    isStatusEditing.value = false;
    isSavingStatus.value = false;
    isRefreshingStatus.value = false;
    statusErrorMessages.value = [];
    statusNeedsRefresh.value = false;
    statusPreviousDraft.value = null;
    statusCommand = null;
    refreshListOnDetailClose = false;
  };

  /** 新しい表示対象では古い一覧・詳細・下書きとcursorを残さない。 */
  const clearList = (): void => {
    clearStatusEditor();
    noticeMessage.value = "";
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
    clearStatusEditor();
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
    noticeMessage.value = "";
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
    if (current) {
      clearStatusEditor();
      selectedImprovement.value = current;
    }
  };
  /** 状態の再取得後だけ一覧も更新し、通常の閲覧取消でAPIを増やさない。 */
  const closeDetail = (): void => {
    if (isStatusBusy.value) return;
    const shouldRefresh = refreshListOnDetailClose || statusNeedsRefresh.value;
    const cursor = currentCursor.value;
    clearStatusEditor();
    selectedImprovement.value = null;
    if (shouldRefresh && canRead.value) void loadPage(cursor);
  };
  /** 保存中のEsc/外側clickで入力と結果の所有を解放しない。 */
  const handleDetailVisibility = (open: boolean): void => {
    if (!open) closeDetail();
  };
  /** 一覧が通知した現在の更新範囲だけで編集を開く。 */
  const openStatusEditor = (): void => {
    if (disposed || !canUpdateSelectedStatus.value || isStatusBusy.value || isStatusEditing.value)
      return;
    statusRequests.begin();
    statusEditorKey.value += 1;
    statusCommand = null;
    statusPreviousDraft.value = null;
    statusErrorMessages.value = statusNeedsRefresh.value ? [STATUS_CONFLICT_MESSAGE] : [];
    isStatusEditing.value = true;
  };
  /** 競合した対象には再読込を要求したまま、未確定の入力だけを破棄する。 */
  const cancelStatusEditing = (): void => {
    if (isStatusBusy.value) return;
    statusRequests.begin();
    statusEditorKey.value += 1;
    isStatusEditing.value = false;
    statusErrorMessages.value = [];
    statusPreviousDraft.value = null;
    statusCommand = null;
  };
  /** 認証・参照先・編集期間の変化後に、保存や再取得の結果を反映しない。 */
  const beginStatusRequest = (selected: Improvement) => {
    const accountId = user.accountId;
    const isLatest = statusRequests.begin();
    return () =>
      !disposed &&
      isLatest() &&
      canRead.value &&
      user.accountId === accountId &&
      projectId.value === selected.projectId &&
      selectedImprovement.value?.projectId === selected.projectId &&
      selectedImprovement.value?.improvementId === selected.improvementId;
  };
  /** 保存権限の拒否と参照先の消失は旧表示を除き、401は共通のSession破棄へ渡す。 */
  const handleStatusAccessFailure = async (error: unknown): Promise<boolean> => {
    if (isUnauthorizedApiError(error)) {
      await expireSession(clearAll);
      return true;
    }
    if (error instanceof ImprovementApiError && (error.status === 403 || error.status === 404)) {
      clearList();
      errorMessages.value = [
        "この課題の更新権限または参照先を確認できません。再検索してください。",
      ];
      return true;
    }
    return false;
  };
  /**
   * 同じ内容の明示再試行だけでcommandKeyを再利用する。受理Responseは履歴なので一覧を再取得する。
   * 古いform・別の対象・競合の未確認状態からの保存は開始しない。
   */
  const saveStatus = async (submission: ImprovementStatusSubmission): Promise<void> => {
    const selected = selectedImprovement.value;
    if (
      disposed ||
      !submission ||
      !isStatusEditing.value ||
      !canUpdateSelectedStatus.value ||
      isStatusBusy.value ||
      statusNeedsRefresh.value ||
      selected === null ||
      submission.editorKey !== statusEditorKey.value ||
      submission.projectId !== selected.projectId ||
      submission.improvementId !== selected.improvementId ||
      submission.version !== selected.version
    )
      return;
    if (!isValidImprovementStatusInput(submission)) {
      statusErrorMessages.value = [
        "対応状態と対応結果を確認してください。解決時は検証内容が必要です。",
      ];
      return;
    }
    const input = { statusCode: submission.statusCode, resolution: submission.resolution };
    const fingerprint = JSON.stringify({
      projectId: selected.projectId,
      improvementId: selected.improvementId,
      version: selected.version,
      ...input,
    });
    if (statusCommand?.fingerprint !== fingerprint) {
      statusCommand = {
        fingerprint,
        request: { ...input, version: selected.version, commandKey: crypto.randomUUID() },
      };
    }
    const request = statusCommand.request;
    const isCurrent = beginStatusRequest(selected);
    isSavingStatus.value = true;
    statusErrorMessages.value = [];
    try {
      await updateImprovementStatus(selected.projectId, selected.improvementId, request);
      if (!isCurrent()) return;
      noticeMessage.value = "対応状況の変更を受け付けました。";
      await loadPage(currentCursor.value);
    } catch (error: unknown) {
      if (!isCurrent() || (await handleStatusAccessFailure(error))) return;
      if (!isCurrent()) return;
      if (error instanceof ImprovementApiError && error.status === 409) {
        statusNeedsRefresh.value = true;
        statusPreviousDraft.value = input;
        statusCommand = null;
        statusErrorMessages.value = [STATUS_CONFLICT_MESSAGE];
      } else {
        statusErrorMessages.value = [
          error instanceof ImprovementApiError && error.status === 400
            ? "対応状態と対応結果を確認してください。"
            : "保存結果を確認できませんでした。同じ内容で再試行するか、閉じて一覧を再検索してください。",
        ];
      }
    } finally {
      if (isCurrent()) isSavingStatus.value = false;
    }
  };
  /** 競合後は最新のversionと権限を読み、入力を別に保持して明示的に再検討できるようにする。 */
  const refreshStatusTarget = async (): Promise<void> => {
    const selected = selectedImprovement.value;
    if (
      disposed ||
      !canRead.value ||
      !isStatusEditing.value ||
      !statusNeedsRefresh.value ||
      isStatusBusy.value ||
      !selected
    )
      return;
    const isCurrent = beginStatusRequest(selected);
    isRefreshingStatus.value = true;
    try {
      const loaded = await getImprovements(
        selected.projectId,
        undefined,
        selected.improvementKey,
        undefined,
        1
      );
      if (!isCurrent()) return;
      const current = loaded.improvements.find(
        (improvement) =>
          improvement.improvementId === selected.improvementId &&
          improvement.projectId === selected.projectId &&
          improvement.improvementKey === selected.improvementKey
      );
      if (!current) {
        clearList();
        errorMessages.value = ["更新対象の改善課題が見つかりません。再検索してください。"];
        return;
      }
      const allowed = new Set(page.value?.statusUpdatableImprovementIds ?? []);
      allowed.delete(current.improvementId);
      if (loaded.statusUpdatableImprovementIds?.includes(current.improvementId))
        allowed.add(current.improvementId);
      if (page.value)
        page.value = {
          ...page.value,
          statusUpdatableImprovementIds: page.value.improvements
            .filter((improvement) => allowed.has(improvement.improvementId))
            .map((improvement) => improvement.improvementId),
        };
      selectedImprovement.value = current;
      statusEditorKey.value += 1;
      statusCommand = null;
      statusNeedsRefresh.value = false;
      statusErrorMessages.value = canUpdateSelectedStatus.value
        ? []
        : ["現在の権限またはProject状態では更新できません。"];
      refreshListOnDetailClose = true;
    } catch (error: unknown) {
      if (!isCurrent() || (await handleStatusAccessFailure(error))) return;
      if (!isCurrent()) return;
      statusErrorMessages.value = ["最新状態を取得できませんでした。入力内容を保持しています。"];
    } finally {
      if (isCurrent()) isRefreshingStatus.value = false;
    }
  };
  /** 選択中の改善課題だけを、元Project/キー付きのTask下書きへ引き継ぐ。 */
  const prepareTask = async (): Promise<void> => {
    if (
      disposed ||
      !canRead.value ||
      !selectedImprovement.value ||
      isStatusEditing.value ||
      isStatusBusy.value
    )
      return;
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
    statusPermission,
    () => {
      clearStatusEditor();
      if (page.value) page.value = { ...page.value, statusUpdatableImprovementIds: [] };
      if (canRead.value && projectId.value !== undefined) void loadPage(currentCursor.value);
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
    noticeMessage,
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
    closeDetail,
    handleDetailVisibility,
    statusEditor: {
      canOpen: canUpdateSelectedStatus,
      isOpen: isStatusEditing,
      isBusy: isStatusBusy,
      isSaving: isSavingStatus,
      key: statusEditorKey,
      errorMessages: statusErrorMessages,
      needsRefresh: statusNeedsRefresh,
      previousDraft: statusPreviousDraft,
      open: openStatusEditor,
      cancel: cancelStatusEditing,
      save: saveStatus,
      refreshLatest: refreshStatusTarget,
      clearPreviousDraft: () => {
        statusPreviousDraft.value = null;
      },
    },
    prepareTask,
  };
};
