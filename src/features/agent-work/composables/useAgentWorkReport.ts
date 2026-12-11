import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { AgentWorkApiError, getAgentWorkReport } from "@/features/agent-work/api/agentWorkApi";
import type { AgentWorkReport } from "@/features/agent-work/types/agentWorkReport";
import { isValidAgentWorkReportRange } from "@/features/agent-work/utils/agentWorkReport";
import { useUserStore } from "@/features/auth/stores/user";
import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { getBusinessToday } from "@/shared/utils/businessDate";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";
import { isUnauthorizedApiError } from "@/shared/utils/apiError";

/** 本人の開始日別レポートを明示取得し、期間変更・認証変更・破棄で古い応答を失効させる。 */
export const useAgentWorkReport = () => {
  const user = useUserStore();
  const { expireSession } = useSessionExpiry();
  const canRead = computed(() => user.accountId !== null && user.hasPermission("TASK_READ"));
  const now = new Date();
  const dateFrom = ref(getBusinessToday(new Date(now.getTime() - 6 * 86400000)));
  const dateTo = ref(getBusinessToday(now));
  const report = ref<AgentWorkReport | null>(null);
  const isLoading = ref(false);
  const errorMessages = ref<string[]>([]);
  const requests = createLatestRequestTracker();
  let activeQuery: string | null = null;
  /** 古い本人・期間の応答と表示を同時に破棄する。 */
  const clear = (): void => {
    requests.begin();
    report.value = null;
    activeQuery = null;
    isLoading.value = false;
    errorMessages.value = [];
  };
  /** 期間を確認して同じ検索の二重送信を抑止し、最新の本人応答だけを反映する。 */
  const load = async (): Promise<void> => {
    if (!canRead.value) return;
    if (!isValidAgentWorkReportRange(dateFrom.value, dateTo.value)) {
      errorMessages.value = ["開始日の範囲を31日以内で指定してください。"];
      return;
    }
    const query = `${dateFrom.value}:${dateTo.value}`;
    if (activeQuery === query) return;
    activeQuery = query;
    const isCurrent = requests.begin();
    isLoading.value = true;
    errorMessages.value = [];
    try {
      const loaded = await getAgentWorkReport(dateFrom.value, dateTo.value);
      if (isCurrent()) report.value = loaded;
    } catch (error: unknown) {
      if (!isCurrent()) return;
      if (isUnauthorizedApiError(error)) {
        await expireSession(clear);
        return;
      }
      if (error instanceof AgentWorkApiError && (error.status === 403 || error.status === 404)) {
        clear();
        errorMessages.value = ["作業レポートを参照できません。権限を確認してください。"];
      } else if (error instanceof AgentWorkApiError && error.status === 400) {
        errorMessages.value = ["取得範囲が上限を超えています。開始日の期間を絞ってください。"];
      } else
        errorMessages.value = ["作業レポートを取得できませんでした。もう一度読み込んでください。"];
    } finally {
      if (isCurrent()) {
        isLoading.value = false;
        activeQuery = null;
      }
    }
  };
  /** 画面復帰時だけ更新し、定期通信でSession期限を延長しない。 */
  const onFocus = (): void => {
    if (document.visibilityState === "visible") void load();
  };
  watch([dateFrom, dateTo], clear, { flush: "sync" });
  watch(
    [() => user.accountId, canRead],
    () => {
      clear();
      if (canRead.value) void load();
    },
    { flush: "sync" }
  );
  onMounted(() => {
    void load();
    window.addEventListener("focus", onFocus);
  });
  onScopeDispose(() => {
    clear();
    window.removeEventListener("focus", onFocus);
  });
  return { canRead, dateFrom, dateTo, report, isLoading, errorMessages, load };
};
