import {
  ALL_PRODUCTS_FILTER,
  UNASSIGNED_PRODUCT,
  canAssignProduct,
} from "@/features/product/utils/product";
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { useUserStore } from "@/features/auth/stores/user";
import {
  getImprovements,
  ImprovementApiError,
  ImprovementKeywordFilterError,
  updateImprovementStatus,
  appendImprovementEvidence,
  updateImprovementProduct,
  recordImprovement,
} from "@/features/improvement/api/improvementApi";
import type {
  Improvement,
  ImprovementPage,
  ImprovementStatus,
  ImprovementStatusInput,
  ImprovementEvidenceInput,
  ImprovementProductInput,
  ImprovementProductKey,
  ImprovementRecordRequest,
  ImprovementRecordSubmission,
  PreparedImprovementDraft,
} from "@/features/improvement/types/improvement";
import {
  isValidImprovementKeyFilter,
  isValidImprovementRecordInput,
  IMPROVEMENT_KEY_MAX_LENGTH,
  IMPROVEMENT_KEYWORD_MAX_LENGTH,
  isImprovementStatus,
  isValidImprovementStatusInput,
  isValidImprovementEvidenceInput,
  isImprovementProductKey,
  getImprovementProductLabel,
} from "@/features/improvement/utils/improvement";
import { buildImprovementIssueTaskDraft } from "@/features/improvement/utils/improvementTaskDraft";
import type { ImprovementLinkRequest } from "@/features/improvement/utils/improvementLink";
import { useImprovementEditor } from "@/features/improvement/composables/useImprovementEditor";
import ProjectApi from "@/features/project/api/projectApi";
import type { ProjectSummary } from "@/features/project/types/project";
import { useTaskDraftPreparation } from "@/features/task/composables/useTaskDraftPreparation";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";
import { useImprovementDraftStore } from "@/features/improvement/stores/improvementDraft";

/** Backendの100件上限以下に制限した一回の表示件数。 */
const PAGE_SIZE = 20;
/**
 * 参照可能なProjectの改善課題を製品付きで記録・検索し、対応状態の更新とTask下書きを準備する。
 * 認証・Project・条件変更と破棄で古い応答を失効させる。定期polling・Task/課題の自動登録は行わない。
 * @param readLinkRequest 検証済みの現在URL識別子。省略時はProjectの自動選択を行わない。
 * @param readDraftKey 本人の一時下書きを指す現在URLの値。本文や登録先はURLから取得しない。
 * @param clearDraftLink 確認完了・取消後に、その下書きの識別子だけをURLから除く。
 */
export const useImprovementPage = (
  readLinkRequest: () => ImprovementLinkRequest = () => ({ kind: "none" }),
  readDraftKey: () => unknown = () => undefined,
  clearDraftLink: (key: string) => void = () => undefined
) => {
  const user = useUserStore();
  const draftTransfer = useImprovementDraftStore();
  const consumedDraftKey = ref<string | undefined>();
  const sourceDraft = computed(() =>
    readDraftKey() === consumedDraftKey.value ? null : draftTransfer.peekDraft(readDraftKey())
  );
  const draftUnavailable = computed(
    () =>
      readDraftKey() !== undefined &&
      readDraftKey() !== consumedDraftKey.value &&
      sourceDraft.value === null
  );
  const creationInitialDraft = ref<PreparedImprovementDraft | null>(null);
  const creationSourceDraftKey = ref<string | null>(null);
  const { expireSession } = useSessionExpiry();
  const canRead = computed(
    () =>
      user.accountId !== null &&
      user.hasPermission("TASK_READ") &&
      user.hasPermission("PROJECT_READ")
  );
  const projects = ref<ProjectSummary[]>([]);
  const projectId = ref<number | undefined>();
  const creationProject = computed(() =>
    projects.value.find((project) => project.projectId === projectId.value)
  );
  const canCreate = computed(
    () =>
      canRead.value &&
      user.hasPermission("TASK_CREATE") &&
      !isProjectsLoading.value &&
      creationProject.value?.status === "ACTIVE" &&
      (creationProject.value.projectRole !== null || user.hasRole("SYSTEM_ADMIN"))
  );
  const isCreationOpen = ref(false);
  const isCreating = ref(false);
  const creationKey = ref(0);
  const creationErrorMessages = ref<string[]>([]);
  const acceptedCreation = ref<{
    projectId: number;
    improvementKey: string;
    improvementId: number;
  } | null>(null);
  const creationRequests = createLatestRequestTracker();
  let creationCommand: { fingerprint: string; request: ImprovementRecordRequest } | null = null;
  const statusFilter = ref<ImprovementStatus | "ALL">("ALL");
  const keyFilter = ref("");
  const keywordFilter = ref("");
  const productFilter = ref<ImprovementProductKey>(ALL_PRODUCTS_FILTER);
  const page = ref<ImprovementPage | null>(null);
  const selectedImprovement = ref<Improvement | null>(null);
  const productCatalog = computed(() => page.value?.productCatalog);
  const creationInitialProductKey = computed(() =>
    productCatalog.value && canAssignProduct(productFilter.value, productCatalog.value.products)
      ? productFilter.value
      : UNASSIGNED_PRODUCT
  );
  const canFilterProducts = computed(
    () => page.value?.productKeysByImprovementId !== undefined && productCatalog.value !== undefined
  );
  const productFilters = computed(() => [
    { value: ALL_PRODUCTS_FILTER, label: "すべて" },
    { value: UNASSIGNED_PRODUCT, label: "未分類" },
    ...(productCatalog.value?.products ?? []).map((product) => ({
      value: product.productKey,
      label: `${product.displayName}${product.active ? "" : "（無効）"}`,
    })),
  ]);
  const errorMessages = ref<string[]>([]);
  const isProjectsLoading = ref(false);
  const hasLoadedProjects = ref(false);
  const isLoading = ref(false);
  const noticeMessage = ref("");
  const statusPermission = computed(() => user.hasPermission("TASK_UPDATE"));
  const isEditorBusy = computed(
    () => editors.some((editor) => editor.isBusy.value) || isCreating.value
  );
  const currentCursor = ref<number | undefined>();
  const previousCursors = ref<(number | undefined)[]>([]);
  const listRequests = createLatestRequestTracker();
  const projectRequests = createLatestRequestTracker();
  const linkRequests = createLatestRequestTracker();
  let disposed = false;
  let applyingLink = false;
  let activeQuery: string | null = null;
  let appliedKey = "";
  let appliedKeyword = "";
  /** 登録先・利用者・入力期間を離れた処理を、同じProjectへ戻った後にも採用しない。 */
  const clearCreation = (): void => {
    creationRequests.begin();
    creationKey.value += 1;
    isCreationOpen.value = false;
    isCreating.value = false;
    creationErrorMessages.value = [];
    acceptedCreation.value = null;
    creationCommand = null;
    creationInitialDraft.value = null;
    creationSourceDraftKey.value = null;
  };
  /** 取消・受理した入力の元だけを破棄する。Project切替や通信失敗では再確認用の出所を残す。 */
  const discardCreationSource = (): void => {
    const key = creationSourceDraftKey.value;
    if (key !== null) {
      draftTransfer.discardDraft(key);
      consumedDraftKey.value = key;
    }
  };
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
  const canUpdateSelected = (identifiers: number[] | undefined): boolean => {
    const selected = selectedImprovement.value;
    return (
      canRead.value &&
      statusPermission.value &&
      !isLoading.value &&
      selected !== null &&
      selected.projectId === projectId.value &&
      projects.value.some(
        (project) => project.projectId === selected.projectId && project.status === "ACTIVE"
      ) &&
      (identifiers?.includes(selected.improvementId) ?? false)
    );
  };
  const canUpdateSelectedStatus = computed(
    () =>
      canUpdateSelected(page.value?.statusUpdatableImprovementIds) &&
      isImprovementStatus(selectedImprovement.value?.statusCode)
  );
  const canUpdateSelectedProduct = computed(
    () =>
      canFilterProducts.value &&
      canUpdateSelected(page.value?.productUpdatableImprovementIds) &&
      isImprovementProductKey(
        selectedImprovement.value
          ? page.value?.productKeysByImprovementId?.[selectedImprovement.value.improvementId]
          : undefined
      )
  );
  const editorContextKey = (): string | null => {
    const selected = selectedImprovement.value;
    return !disposed && canRead.value && selected && selected.projectId === projectId.value
      ? `${user.accountId}:${selected.projectId}:${selected.improvementId}`
      : null;
  };
  const editorOptions = {
    selected: selectedImprovement,
    contextKey: editorContextKey,
    reloadPage: () => loadPage(currentCursor.value),
    reloadTarget: (selected: Improvement, isCurrent: () => boolean) =>
      reloadEditorTarget(selected, isCurrent),
    onAccessFailure: (error: unknown) => handleEditorAccessFailure(error),
    onMissingTarget: () => {
      clearList();
      errorMessages.value = ["更新対象の改善課題が見つかりません。再検索してください。"];
    },
  };
  const statusEditor = useImprovementEditor<ImprovementStatusInput>({
    ...editorOptions,
    canWrite: canUpdateSelectedStatus,
    readInput: (input) =>
      isValidImprovementStatusInput(input)
        ? { statusCode: input.statusCode, resolution: input.resolution }
        : null,
    persist: (selected, request) =>
      updateImprovementStatus(selected.projectId, selected.improvementId, request),
    onAccepted: () => {
      noticeMessage.value = "対応状況の変更を受け付けました。";
    },
    invalidMessage: "対応状態と対応結果を確認してください。解決時は検証内容が必要です。",
  });
  const productEditor = useImprovementEditor<ImprovementProductInput>({
    ...editorOptions,
    canWrite: canUpdateSelectedProduct,
    readInput: (input) =>
      typeof input === "object" &&
      input !== null &&
      "productKey" in input &&
      isImprovementProductKey(input.productKey) &&
      productCatalog.value !== undefined &&
      canAssignProduct(
        input.productKey,
        productCatalog.value.products,
        selectedImprovement.value
          ? page.value?.productKeysByImprovementId?.[selectedImprovement.value.improvementId]
          : undefined
      )
        ? { productKey: input.productKey }
        : null,
    persist: (selected, request) =>
      updateImprovementProduct(selected.projectId, selected.improvementId, request),
    onAccepted: () => {
      noticeMessage.value = "対象製品の変更を受け付けました。";
    },
    invalidMessage: "対象製品を選択してください。",
  });
  const evidenceEditor = useImprovementEditor<ImprovementEvidenceInput>({
    ...editorOptions,
    canWrite: computed(() => canUpdateSelected(page.value?.statusUpdatableImprovementIds)),
    readInput: (input) =>
      selectedImprovement.value &&
      isValidImprovementEvidenceInput(input, selectedImprovement.value.evidence)
        ? { evidence: input.evidence }
        : null,
    persist: (selected, request) =>
      appendImprovementEvidence(selected.projectId, selected.improvementId, request),
    onAccepted: () => {
      noticeMessage.value = "根拠の追記を受け付けました。";
    },
    invalidMessage: "追加の根拠を入力し、結合後の文字数上限を確認してください。",
  });
  const editors = [statusEditor, productEditor, evidenceEditor];
  const isAnyEditorOpen = computed(() => editors.some((editor) => editor.isOpen.value));
  /** 編集種類を増やしても、排他と競合後の再確認を同じ規則で扱う。 */
  const editorControls = <Input extends object>(
    editor: ReturnType<typeof useImprovementEditor<Input>>
  ) => ({
    ...editor,
    open: () => {
      const others = editors.filter((candidate) => candidate.isOpen !== editor.isOpen);
      if (others.some((candidate) => candidate.isOpen.value || candidate.isBusy.value)) return;
      editor.needsRefresh.value ||= others.some((candidate) => candidate.needsRefresh.value);
      editor.open();
    },
  });
  /** 別の対象・Project・利用者へ未確定の編集と再送commandを持ち越さない。 */
  const clearEditors = (): void => {
    editors.forEach((editor) => editor.clear());
  };
  const getProductLabel = (identifier: number): string =>
    getImprovementProductLabel(
      page.value?.productKeysByImprovementId?.[identifier],
      productCatalog.value?.products
    );

  /** 新しい表示対象では古い一覧・詳細・下書きとcursorを残さない。 */
  const clearList = (): void => {
    linkRequests.begin();
    clearEditors();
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
    keywordFilter.value = "";
    appliedKeyword = "";
    consumedDraftKey.value = undefined;
    clearCreation();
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
    else if (error instanceof ImprovementKeywordFilterError) {
      clearList();
      errorMessages.value = [
        "接続先でキーワード検索の適用を確認できません。接続先を更新するか、検索語を空にして再検索してください。",
      ];
    } else if (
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
    const query = JSON.stringify([
      sourceProjectId,
      statusFilter.value,
      productFilter.value,
      appliedKey,
      appliedKeyword,
      beforeId ?? null,
    ]);
    if (activeQuery === query) return false;
    activeQuery = query;
    const isCurrent = listRequests.begin();
    clearEditors();
    isLoading.value = true;
    selectedImprovement.value = null;
    errorMessages.value = [];
    try {
      const loaded = await getImprovements(
        sourceProjectId,
        statusFilter.value === "ALL" ? undefined : statusFilter.value,
        appliedKey || undefined,
        beforeId,
        PAGE_SIZE,
        productFilter.value === ALL_PRODUCTS_FILTER ? undefined : productFilter.value,
        ...(appliedKeyword ? ([appliedKeyword] as const) : [])
      );
      if (!isCurrent()) return false;
      if (
        productFilter.value !== ALL_PRODUCTS_FILTER &&
        (loaded.productKeysByImprovementId === undefined || loaded.productCatalog === undefined)
      ) {
        productFilter.value = ALL_PRODUCTS_FILTER;
        return false;
      }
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
  /** キー形式と検索語の上限を確認し、確定した条件で先頭から検索する。 */
  const search = async (): Promise<void> => {
    if (disposed || !canRead.value) return;
    noticeMessage.value = "";
    const key = keyFilter.value.trim();
    const keyword = keywordFilter.value.trim();
    if (!isValidImprovementKeyFilter(key)) {
      errorMessages.value = [
        `課題キーは英大文字で始まる${IMPROVEMENT_KEY_MAX_LENGTH}文字以内の英大文字・数字・_・-で入力してください。`,
      ];
      return;
    }
    if (keyword.length > IMPROVEMENT_KEYWORD_MAX_LENGTH) {
      errorMessages.value = [
        `検索語は${IMPROVEMENT_KEYWORD_MAX_LENGTH}文字以内で入力してください。`,
      ];
      return;
    }
    if (key !== appliedKey || keyword !== appliedKeyword) {
      appliedKey = key;
      appliedKeyword = keyword;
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
      clearEditors();
      selectedImprovement.value = current;
    }
  };
  /** 現在操作できる登録先で、本人の下書きまたは空の入力を確認する期間を開始する。 */
  const openCreation = (): void => {
    if (
      disposed ||
      !canCreate.value ||
      isEditorBusy.value ||
      isLoading.value ||
      isCreationOpen.value
    )
      return;
    clearCreation();
    clearEditors();
    selectedImprovement.value = null;
    creationInitialDraft.value = sourceDraft.value;
    const sourceKey = readDraftKey();
    creationSourceDraftKey.value =
      creationInitialDraft.value && typeof sourceKey === "string" ? sourceKey : null;
    isCreationOpen.value = true;
  };
  const cancelCreation = (): void => {
    if (!isCreating.value) {
      const sourceKey = creationSourceDraftKey.value;
      discardCreationSource();
      clearCreation();
      if (sourceKey !== null) clearDraftLink(sourceKey);
    }
  };
  /** 受理済みの課題は再POSTせず、完全一致GETで現在状態を確認する。 */
  const reloadCreatedImprovement = async (): Promise<void> => {
    const accepted = acceptedCreation.value;
    if (
      disposed ||
      !canRead.value ||
      !isCreationOpen.value ||
      isCreating.value ||
      !accepted ||
      accepted.projectId !== projectId.value
    )
      return;
    const isCurrent = creationRequests.begin();
    isCreating.value = true;
    creationErrorMessages.value = [];
    try {
      clearList();
      applyingLink = true;
      try {
        keyFilter.value = accepted.improvementKey;
        appliedKey = accepted.improvementKey;
        keywordFilter.value = "";
        appliedKeyword = "";
        statusFilter.value = "ALL";
        productFilter.value = ALL_PRODUCTS_FILTER;
      } finally {
        applyingLink = false;
      }
      const loaded = await loadPage(undefined);
      if (!isCurrent()) return;
      const current = loaded
        ? page.value?.improvements.find(
            (improvement) =>
              improvement.improvementId === accepted.improvementId &&
              improvement.projectId === accepted.projectId &&
              improvement.improvementKey === accepted.improvementKey
          )
        : undefined;
      if (!current) {
        creationErrorMessages.value = [
          "課題の登録は受け付けました。現在の内容を取得できていません。再読込するか、課題キーで検索してください。",
        ];
        return;
      }
      const sourceKey = creationSourceDraftKey.value;
      clearCreation();
      openDetail(current);
      noticeMessage.value = "改善課題を記録しました。";
      if (sourceKey !== null) clearDraftLink(sourceKey);
    } finally {
      if (isCurrent()) isCreating.value = false;
    }
  };
  /** 現在の入力だけを一回保存し、通信再試行では同じ本文とcommandを維持する。 */
  const saveCreation = async (submission: ImprovementRecordSubmission): Promise<void> => {
    if (
      disposed ||
      !canCreate.value ||
      !isCreationOpen.value ||
      isCreating.value ||
      acceptedCreation.value ||
      isLoading.value ||
      !submission ||
      submission.projectId !== projectId.value ||
      submission.editorKey !== creationKey.value
    )
      return;
    if (!isValidImprovementRecordInput(submission)) {
      creationErrorMessages.value = [
        "課題キー・分類・件名・現象・根拠の必須項目と文字数を確認してください。",
      ];
      return;
    }
    const productKey = submission.productKey;
    if (
      productKey !== undefined &&
      productKey !== UNASSIGNED_PRODUCT &&
      (productCatalog.value === undefined ||
        !canAssignProduct(productKey, productCatalog.value.products))
    ) {
      creationErrorMessages.value = [
        "対象製品を選び直してください。製品一覧を更新して現在の有効な製品を確認できます。",
      ];
      return;
    }
    const { improvementKey, kind, title, detail, evidence } = submission;
    const input = {
      improvementKey,
      kind,
      title,
      detail,
      evidence,
      ...(productKey !== undefined && productKey !== UNASSIGNED_PRODUCT ? { productKey } : {}),
    };
    const fingerprint = JSON.stringify({ projectId: submission.projectId, ...input });
    if (creationCommand?.fingerprint !== fingerprint)
      creationCommand = {
        fingerprint,
        request: { ...input, commandKey: crypto.randomUUID() },
      };
    const isCurrent = creationRequests.begin();
    isCreating.value = true;
    creationErrorMessages.value = [];
    try {
      const accepted = await recordImprovement(submission.projectId, creationCommand.request);
      if (!isCurrent()) return;
      discardCreationSource();
      acceptedCreation.value = {
        projectId: submission.projectId,
        improvementKey,
        improvementId: accepted.improvementId,
      };
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (isUnauthorizedApiError(error)) await expireSession(clearAll);
      else if (
        error instanceof ImprovementApiError &&
        (error.status === 403 || error.status === 404)
      ) {
        clearCreation();
        await handleFailure(error);
      } else
        creationErrorMessages.value = [
          error instanceof ImprovementApiError && error.status === 409
            ? "同じ課題キーが登録されています。課題キーを確認するか、そのキーで検索してください。"
            : error instanceof ImprovementApiError && error.status === 400
              ? "入力内容と対象製品を確認してください。製品の状態が変わった場合は「製品一覧を更新」してください。"
              : "改善課題を記録できませんでした。同じ内容で再試行できます。",
        ];
    } finally {
      if (isCurrent()) isCreating.value = false;
    }
    if (isCurrent() && acceptedCreation.value) await reloadCreatedImprovement();
  };
  /** URLの識別子も参照可能Projectを確認し、現在の完全一致結果だけを詳細へ渡す。 */
  const openLinkRequest = async (request: ImprovementLinkRequest): Promise<void> => {
    if (disposed || !canRead.value) return;
    clearList();
    const isCurrent = linkRequests.begin();
    errorMessages.value = [];
    // Project/条件の同期watchによる途中の無条件検索を発生させない。
    applyingLink = true;
    try {
      projectId.value = undefined;
      keyFilter.value = "";
      appliedKey = "";
      keywordFilter.value = "";
      appliedKeyword = "";
      statusFilter.value = "ALL";
      productFilter.value = ALL_PRODUCTS_FILTER;
    } finally {
      applyingLink = false;
    }
    if (request.kind === "none") return;
    if (request.kind === "invalid") {
      errorMessages.value = [
        "改善課題のリンクを確認してください。Projectと課題キーの指定が不正です。",
      ];
      return;
    }
    if (!hasLoadedProjects.value) await loadProjects();
    if (!isCurrent() || !hasLoadedProjects.value) return;
    if (!projects.value.some((project) => project.projectId === request.projectId)) {
      errorMessages.value = [
        "このリンクのProjectを参照できません。Projectと権限を確認してください。",
      ];
      return;
    }
    applyingLink = true;
    try {
      keyFilter.value = request.improvementKey;
      appliedKey = request.improvementKey;
      projectId.value = request.projectId;
    } finally {
      applyingLink = false;
    }
    if (!(await loadPage(undefined)) || !isCurrent()) return;
    const current = page.value?.improvements.find(
      (improvement) =>
        improvement.projectId === request.projectId &&
        improvement.improvementKey === request.improvementKey
    );
    if (current) openDetail(current);
    else
      errorMessages.value = [
        "リンク先の改善課題が見つかりません。Projectと課題キーを確認してください。",
      ];
  };
  /** 状態の再取得後だけ一覧も更新し、通常の閲覧取消でAPIを増やさない。 */
  const closeDetail = (): void => {
    if (isEditorBusy.value) return;
    const shouldRefresh = editors.some((editor) => editor.needsListRefresh.value);
    const cursor = currentCursor.value;
    clearEditors();
    selectedImprovement.value = null;
    if (shouldRefresh && canRead.value) void loadPage(cursor);
  };
  /** 保存中のEsc/外側clickで入力と結果の所有を解放しない。 */
  const handleDetailVisibility = (open: boolean): void => {
    if (!open) closeDetail();
  };
  /** 保存権限の拒否と参照先の消失は旧表示を除き、401は共通のSession破棄へ渡す。 */
  const handleEditorAccessFailure = async (error: unknown): Promise<boolean> => {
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
  /** 最新の対象を取得し、ページ内のその課題だけの現在権限と製品metadataを更新する。 */
  const reloadEditorTarget = async (
    selected: Improvement,
    isCurrent: () => boolean
  ): Promise<Improvement | null> => {
    const context = editorContextKey();
    const loaded = await getImprovements(
      selected.projectId,
      undefined,
      selected.improvementKey,
      undefined,
      1
    );
    if (!isCurrent() || context === null || context !== editorContextKey()) return null;
    const current = loaded.improvements.find(
      (item) =>
        item.improvementId === selected.improvementId &&
        item.projectId === selected.projectId &&
        item.improvementKey === selected.improvementKey
    );
    if (!current) return null;
    if (page.value) {
      const mergeAllowed = (
        previous: number[] | undefined,
        latest: number[] | undefined
      ): number[] =>
        page
          .value!.improvements.filter((item) =>
            item.improvementId === current.improvementId
              ? latest?.includes(item.improvementId)
              : previous?.includes(item.improvementId)
          )
          .map((item) => item.improvementId);
      const productKeys = { ...page.value.productKeysByImprovementId };
      delete productKeys[current.improvementId];
      const productKey = loaded.productKeysByImprovementId?.[current.improvementId];
      if (typeof productKey === "string") productKeys[current.improvementId] = productKey;
      page.value = {
        ...page.value,
        statusUpdatableImprovementIds: mergeAllowed(
          page.value.statusUpdatableImprovementIds,
          loaded.statusUpdatableImprovementIds
        ),
        productUpdatableImprovementIds: mergeAllowed(
          page.value.productUpdatableImprovementIds,
          loaded.productUpdatableImprovementIds
        ),
        productKeysByImprovementId: productKeys,
        productCatalog: loaded.productCatalog,
      };
    }
    editors.forEach((editor) => {
      editor.needsRefresh.value = false;
    });
    return current;
  };
  /** 選択中の改善課題だけを、元Project/キー付きのTask下書きへ引き継ぐ。 */
  const prepareTask = async (): Promise<void> => {
    if (
      disposed ||
      !canRead.value ||
      !selectedImprovement.value ||
      isAnyEditorOpen.value ||
      isEditorBusy.value
    )
      return;
    await taskDraft.open(
      buildImprovementIssueTaskDraft(
        selectedImprovement.value,
        page.value?.productKeysByImprovementId?.[selectedImprovement.value.improvementId],
        productCatalog.value?.products
      )
    );
  };
  watch([() => user.accountId, projectId, canCreate], clearCreation, { flush: "sync" });
  watch(
    [projectId, statusFilter, productFilter],
    () => {
      if (applyingLink) return;
      clearList();
      errorMessages.value = [];
      void loadPage(undefined);
    },
    { flush: "sync" }
  );
  watch(
    statusPermission,
    () => {
      clearEditors();
      if (page.value)
        page.value = {
          ...page.value,
          statusUpdatableImprovementIds: [],
          productUpdatableImprovementIds: [],
        };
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
  watch(
    () => {
      const request = readLinkRequest();
      return request.kind === "target"
        ? `${request.projectId}:${request.improvementKey}`
        : request.kind;
    },
    () => void openLinkRequest(readLinkRequest()),
    { flush: "sync" }
  );
  // URLの出所変更では入力期間を閉じ、前の本文を別記録の下書きとして扱わない。
  watch(
    readDraftKey,
    () => {
      clearCreation();
      consumedDraftKey.value = undefined;
    },
    { flush: "sync" }
  );
  onMounted(async () => {
    const isCurrent = linkRequests.begin();
    await loadProjects();
    if (!isCurrent() || !hasLoadedProjects.value) return;
    const request = readLinkRequest();
    if (request.kind !== "none") await openLinkRequest(request);
  });
  onScopeDispose(() => {
    disposed = true;
    clearAll();
  });
  return {
    canRead,
    creation: {
      canOpen: canCreate,
      project: creationProject,
      initialProductKey: computed(() =>
        creationInitialDraft.value ? UNASSIGNED_PRODUCT : creationInitialProductKey.value
      ),
      initialDraft: creationInitialDraft,
      sourceDraft,
      draftUnavailable,
      isOpen: isCreationOpen,
      isBusy: isCreating,
      key: creationKey,
      errorMessages: creationErrorMessages,
      accepted: acceptedCreation,
      open: openCreation,
      cancel: cancelCreation,
      save: saveCreation,
      reload: reloadCreatedImprovement,
    },
    projects,
    projectId,
    projectOptions,
    statusFilter,
    productFilter,
    canFilterProducts,
    productCatalog,
    productFilters,
    reloadProducts: () => loadPage(currentCursor.value),
    getProductLabel,
    isEditorBusy,
    keyFilter,
    keywordFilter,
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
    statusEditor: editorControls(statusEditor),
    productEditor: editorControls(productEditor),
    evidenceEditor: editorControls(evidenceEditor),
    isAnyEditorOpen,
    prepareTask,
  };
};
