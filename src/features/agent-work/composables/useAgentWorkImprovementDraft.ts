import { computed, onScopeDispose, ref, watch, type Ref } from "vue";
import { isNavigationFailure, useRouter } from "vue-router";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import { useUserStore } from "@/features/auth/stores/user";
import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import { buildAgentWorkImprovementDraft } from "@/features/agent-work/utils/improvementIssueDraft";
import { useImprovementDraftStore } from "@/features/improvement/stores/improvementDraft";
import { IMPROVEMENT_DRAFT_QUERY_KEY } from "@/features/improvement/utils/improvementDraft";
import { createLatestRequestTracker } from "@/shared/utils/latestRequest";

/** 現在の本人AI記録から課題の確認画面へ本文だけを渡す。DB課題・Taskの登録通信は行わない。 */
export const useAgentWorkImprovementDraft = (selectedSession: Ref<AgentWorkSession | null>) => {
  const user = useUserStore();
  const router = useRouter();
  const transfer = useImprovementDraftStore();
  const requests = createLatestRequestTracker();
  const isNavigating = ref(false);
  const errorMessages = ref<string[]>([]);
  let disposed = false;
  const canPrepare = computed(
    () =>
      user.accountId !== null &&
      user.hasPermission("TASK_READ") &&
      user.hasPermission("TASK_CREATE") &&
      user.hasPermission("PROJECT_READ")
  );
  /** 別記録や権限変更後の遷移結果を現在の画面へ反映しない。 */
  const clear = (): void => {
    requests.begin();
    isNavigating.value = false;
    errorMessages.value = [];
  };
  /** URLには本文を含めない識別子だけを渡し、失敗時はその下書きだけを破棄する。 */
  const open = async (record: AgentWorkRecord): Promise<void> => {
    const session = selectedSession.value;
    if (
      disposed ||
      !canPrepare.value ||
      isNavigating.value ||
      !session ||
      record.sessionId !== session.sessionId
    )
      return;
    const key = transfer.createDraft(buildAgentWorkImprovementDraft(session, record));
    if (!key) return;
    const isCurrent = requests.begin();
    isNavigating.value = true;
    errorMessages.value = [];
    try {
      const failure = await router.push({
        name: ROUTE_NAMES.improvements,
        query: { [IMPROVEMENT_DRAFT_QUERY_KEY]: key },
      });
      if (isNavigationFailure(failure)) throw new Error("navigation cancelled");
    } catch {
      transfer.discardDraft(key);
      if (isCurrent())
        errorMessages.value = ["改善課題の入力画面を開けませんでした。もう一度操作してください。"];
    } finally {
      if (isCurrent()) isNavigating.value = false;
    }
  };
  watch([() => user.accountId, canPrepare, () => selectedSession.value?.sessionId], clear, {
    flush: "sync",
  });
  onScopeDispose(() => {
    disposed = true;
    clear();
  });
  return { canPrepare, isNavigating, errorMessages, open };
};
