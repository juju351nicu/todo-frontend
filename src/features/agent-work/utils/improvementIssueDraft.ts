import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import { buildAgentWorkDraftParts } from "@/features/agent-work/utils/agentWorkDraftParts";
import type { PreparedImprovementDraft } from "@/features/improvement/types/improvement";
import { buildPreparedImprovementDraft } from "@/features/improvement/utils/improvementDraft";

/** AI記録を課題の本文と根拠へ分け、登録先・種類・改善対象製品を設定せずに引き継ぐ。 */
export const buildAgentWorkImprovementDraft = (
  session: AgentWorkSession,
  record: AgentWorkRecord
): PreparedImprovementDraft => {
  const { titleText, source, changeText, contextText } = buildAgentWorkDraftParts(session, record);
  return buildPreparedImprovementDraft(
    titleText,
    source,
    `${changeText}\n【気付いたこと】\n${record.summary}\n\n【期待する動作・完了条件】\n`,
    `${record.verification || "未記入"}${contextText}\n${record.artifacts || ""}`
  );
};
