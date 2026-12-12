import type { Ref } from "vue";
import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import { buildImprovementTaskDraft } from "@/features/agent-work/utils/improvementTaskDraft";
import { useTaskDraftPreparation } from "@/features/task/composables/useTaskDraftPreparation";

/** 現在参照するAI作業の記録だけを、共通の登録先確認とTask下書き転送へ接続する。 */
export const useAgentWorkTaskDraft = (selectedSession: Ref<AgentWorkSession | null>) => {
  const preparation = useTaskDraftPreparation(() => selectedSession.value?.sessionId ?? null);
  /** 別作業の記録から下書きを作らず、元Task/Project/記録IDを維持して確認を開く。 */
  const open = async (record: AgentWorkRecord): Promise<void> => {
    const session = selectedSession.value;
    if (!session || record.sessionId !== session.sessionId) return;
    await preparation.open(buildImprovementTaskDraft(session, record));
  };
  return { ...preparation, open };
};
