import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import {
  AgentWorkApiError,
  AgentWorkProductFilterUnsupportedError,
  getAgentWorkRecords,
  getAgentWorkSessions,
  getAgentWorkSession,
} from "@/features/agent-work/api/agentWorkApi";
import type {
  AgentWorkRecordPage,
  AgentWorkProductSelection,
  AgentWorkSession,
  AgentWorkSessionPage,
  AgentWorkStatus,
} from "@/features/agent-work/types/agentWork";
import type { AgentWorkLinkRequest } from "@/features/agent-work/utils/agentWorkLink";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { useUserStore } from "@/features/auth/stores/user";
import { DISPLAY_MESSAGES } from "@/shared/constants/displayMessages";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";

/** 一覧と成果の共通ページ件数。Backendの100件上限以下とする。 */
const PAGE_SIZE = 20;
/** Backendの深いページ上限。 */
const MAX_OFFSET = 100000;

/**
 * 本人AI作業のfilter・paging・成果参照を管理する。書込・token保存・定期pollingは行わない。
 * 401・参照範囲変更・画面破棄では表示と遅延応答を破棄する。通信失敗では直前表示を維持する。
 * @param readLinkRequest 検証済みroute queryの現在値。変更時は単一区間GETから成果を開く
 * @param clearLinkRequest 明示close・手動選択・条件変更時に区間のqueryだけを除くRouter操作
 */
export const useAgentWorkPage = (
  readLinkRequest: () => AgentWorkLinkRequest = () => ({ kind: "none" }),
  clearLinkRequest: () => void = () => {}
) => {
  const userStore = useUserStore();
  const { expireSession } = useSessionExpiry();
  const canRead = computed(
    () => userStore.accountId !== null && userStore.hasPermission("TASK_READ")
  );
  let disposed = false;
  const productFilter = ref<AgentWorkProductSelection | null>(null);
  const statusFilter = ref<AgentWorkStatus | "ALL">("RUNNING");
  const page = ref<AgentWorkSessionPage | null>(null);
  const records = ref<AgentWorkRecordPage | null>(null);
  const selectedSession = ref<AgentWorkSession | null>(null);
  const offset = ref(0);
  const recordOffset = ref(0);
  const isLoading = ref(false);
  const isRecordsLoading = ref(false);
  const errorMessages = ref<string[]>([]);
  const recordErrorMessages = ref<string[]>([]);
  const isLinkLoading = ref(false);
  const linkErrorMessages = ref<string[]>([]);
  const linkTracker = createLatestRequestTracker();
  let recordsOrigin: "link" | "manual" | null = null;
  const listTracker = createLatestRequestTracker();
  const recordsTracker = createLatestRequestTracker();
  let activeListQuery: string | null = null;

  /** Dialogのclose後に遅れた成果応答で表示を復元しない。 */
  const closeRecords = (eraseLink = true): void => {
    linkTracker.begin();
    isLinkLoading.value = false;
    linkErrorMessages.value = [];
    recordsOrigin = null;
    if (eraseLink && readLinkRequest().kind !== "none") clearLinkRequest();
    recordsTracker.begin();
    selectedSession.value = null;
    records.value = null;
    recordOffset.value = 0;
    recordErrorMessages.value = [];
    isRecordsLoading.value = false;
  };

  /** 認証・参照範囲変更と画面破棄で並列応答と旧表示をまとめて失効させる。 */
  const clearPage = (eraseLink = true): void => {
    listTracker.begin();
    activeListQuery = null;
    page.value = null;
    offset.value = 0;
    isLoading.value = false;
    closeRecords(eraseLink);
  };

  /** 認証・公開範囲を失ったときは、旧製品名を含む選択も表示から取り除く。 */
  const clearReferenceScope = (): void => {
    productFilter.value = null;
    clearPage(false);
  };

  /** 401だけをSession失効とし、403・404では旧参照範囲を破棄する。Backend本文は直接表示しない。 */
  const handleFailure = async (error: unknown, forRecords: boolean): Promise<void> => {
    if (isUnauthorizedApiError(error)) {
      await expireSession(clearReferenceScope);
      return;
    }
    if (error instanceof AgentWorkApiError && (error.status === 403 || error.status === 404)) {
      clearReferenceScope();
      errorMessages.value = [DISPLAY_MESSAGES.agentWork.readUnavailable];
      return;
    }
    if (error instanceof AgentWorkProductFilterUnsupportedError && !forRecords) {
      clearPage();
      errorMessages.value = [DISPLAY_MESSAGES.agentWork.productFilterUnsupported];
      return;
    }
    const destination = forRecords ? recordErrorMessages : errorMessages;
    destination.value = [DISPLAY_MESSAGES.agentWork.loadFailed];
  };

  /** 指定filter・offsetの最新応答だけを反映し、同じ検索の重複送信を抑止する。 */
  const loadSessions = async (nextOffset = offset.value): Promise<void> => {
    if (disposed || !canRead.value || nextOffset < 0 || nextOffset > MAX_OFFSET) return;
    const filter = statusFilter.value;
    const product = productFilter.value;
    const queryKey = `${filter}:${nextOffset}:${product === null ? "all" : JSON.stringify(product.productKey)}`;
    if (activeListQuery === queryKey) return;
    activeListQuery = queryKey;
    const isCurrent = listTracker.begin();
    isLoading.value = true;
    errorMessages.value = [];
    try {
      const status = filter === "ALL" ? undefined : filter;
      const loaded =
        product === null
          ? await getAgentWorkSessions(status, PAGE_SIZE, nextOffset)
          : await getAgentWorkSessions(status, PAGE_SIZE, nextOffset, product.productKey);
      if (!isCurrent()) return;
      page.value = loaded;
      offset.value = nextOffset;
    } catch (error: unknown) {
      if (isCurrent()) await handleFailure(error, false);
    } finally {
      if (isCurrent()) {
        isLoading.value = false;
        activeListQuery = null;
      }
    }
  };

  /** 選択した作業の成果だけを反映し、別作業への切替・closeで古い応答を捨てる。 */
  const loadRecords = async (session: AgentWorkSession, nextOffset = 0): Promise<void> => {
    if (disposed || !canRead.value || nextOffset < 0 || nextOffset > MAX_OFFSET) return;
    const isCurrent = recordsTracker.begin();
    if (selectedSession.value?.sessionId !== session.sessionId) {
      linkTracker.begin();
      isLinkLoading.value = false;
      linkErrorMessages.value = [];
      recordsOrigin = "manual";
      if (readLinkRequest().kind !== "none") clearLinkRequest();
      records.value = null;
    }
    selectedSession.value = session;
    isRecordsLoading.value = true;
    recordErrorMessages.value = [];
    try {
      const loaded = await getAgentWorkRecords(session, PAGE_SIZE, nextOffset);
      if (!isCurrent()) return;
      records.value = loaded;
      recordOffset.value = nextOffset;
    } catch (error: unknown) {
      if (isCurrent()) await handleFailure(error, true);
    } finally {
      if (isCurrent()) isRecordsLoading.value = false;
    }
  };

  /** 一覧外の区間を現在権限で解決し、URL変更・close・本人変更より古い応答を捨てる。 */
  const loadLinkedSession = async (): Promise<void> => {
    const request = readLinkRequest();
    closeRecords(false);
    if (disposed || !canRead.value || request.kind === "none") return;
    if (request.kind === "invalid") {
      linkErrorMessages.value = [DISPLAY_MESSAGES.agentWork.invalidLink];
      return;
    }
    const isCurrent = linkTracker.begin();
    isLinkLoading.value = true;
    try {
      const loaded = await getAgentWorkSession(request);
      if (!isCurrent()) return;
      selectedSession.value = loaded;
      recordsOrigin = "link";
      await loadRecords(loaded);
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (isUnauthorizedApiError(error)) await expireSession(clearReferenceScope);
      else {
        if (error instanceof AgentWorkApiError && (error.status === 403 || error.status === 404))
          clearReferenceScope();
        linkErrorMessages.value = [DISPLAY_MESSAGES.agentWork.linkUnavailable];
      }
    } finally {
      if (isCurrent()) isLinkLoading.value = false;
    }
  };

  /** 製品変更で旧ページと成果Dialogを破棄し、全期間の同じ状態条件から先頭を取得する。 */
  const selectProduct = (product: AgentWorkProductSelection | null): void => {
    if (disposed || !canRead.value) return;
    const current = productFilter.value;
    if (
      (current === null && product === null) ||
      (current !== null && product !== null && current.productKey === product.productKey)
    )
      return;
    productFilter.value =
      product === null
        ? null
        : { productKey: product.productKey, productName: product.productName };
    clearPage();
    void loadSessions(0);
  };

  const isRecordsOpen = computed({
    get: () => selectedSession.value !== null,
    set: (open: boolean) => {
      if (!open) closeRecords();
    },
  });
  const canPrevious = computed(() => offset.value > 0 && !isLoading.value);
  const canNext = computed(
    () =>
      !isLoading.value &&
      offset.value + PAGE_SIZE < (page.value?.totalElements ?? 0) &&
      offset.value + PAGE_SIZE <= MAX_OFFSET
  );
  const canPreviousRecords = computed(() => recordOffset.value > 0 && !isRecordsLoading.value);
  const canNextRecords = computed(
    () =>
      !isRecordsLoading.value &&
      recordOffset.value + PAGE_SIZE < (records.value?.totalElements ?? 0) &&
      recordOffset.value + PAGE_SIZE <= MAX_OFFSET
  );

  /** 一覧と開いている成果を明示更新する。定期RequestでSession期限を延長しない。 */
  const reload = async (): Promise<void> => {
    const selected = selectedSession.value;
    await Promise.all([
      loadSessions(),
      ...(selected
        ? [loadRecords(selected, recordOffset.value)]
        : !isLinkLoading.value && linkErrorMessages.value.length > 0
          ? [loadLinkedSession()]
          : []),
    ]);
  };

  /** 画面復帰時だけ状態を確認し、非表示中の背景通信を行わない。 */
  const refreshOnFocus = (): void => {
    if (document.visibilityState === "visible") void reload();
  };

  watch(statusFilter, () => {
    clearPage();
    void loadSessions(0);
  });
  watch(
    () => `${userStore.accountId}:${canRead.value}`,
    () => {
      clearReferenceScope();
      if (canRead.value) {
        void loadSessions(0);
        void loadLinkedSession();
      }
    },
    { flush: "sync" }
  );
  watch(
    () => JSON.stringify(readLinkRequest()),
    () => {
      if (readLinkRequest().kind !== "none") void loadLinkedSession();
      else if (recordsOrigin === "link" || isLinkLoading.value) closeRecords(false);
      else linkErrorMessages.value = [];
    },
    { immediate: true, flush: "sync" }
  );
  onMounted(() => {
    void loadSessions(0);
    window.addEventListener("focus", refreshOnFocus);
  });
  onScopeDispose(() => {
    disposed = true;
    clearReferenceScope();
    window.removeEventListener("focus", refreshOnFocus);
  });

  return {
    canRead,
    productFilter,
    selectProduct,
    statusFilter,
    page,
    records,
    selectedSession,
    offset,
    recordOffset,
    isLoading,
    isRecordsLoading,
    errorMessages,
    recordErrorMessages,
    isLinkLoading,
    linkErrorMessages,
    isRecordsOpen,
    canPrevious,
    canNext,
    canPreviousRecords,
    canNextRecords,
    loadSessions,
    loadRecords,
    closeRecords,
    reload,
    nextPage: () => {
      if (canNext.value) void loadSessions(offset.value + PAGE_SIZE);
    },
    previousPage: () => {
      if (canPrevious.value) void loadSessions(offset.value - PAGE_SIZE);
    },
    nextRecords: () => {
      if (canNextRecords.value && selectedSession.value)
        void loadRecords(selectedSession.value, recordOffset.value + PAGE_SIZE);
    },
    previousRecords: () => {
      if (canPreviousRecords.value && selectedSession.value)
        void loadRecords(selectedSession.value, recordOffset.value - PAGE_SIZE);
    },
  };
};
