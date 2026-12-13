import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import { getAgentWorkChangeTypeLabel } from "@/features/agent-work/utils/agentWork";
import {
  buildAgentWorkVerificationContextDetails,
  buildAgentWorkVerificationScopeLabels,
} from "@/features/agent-work/utils/verificationContext";

/** AI記録の出所と本文を、Taskと改善課題の異なる入力上限へ渡すための未省略の部品。 */
export interface AgentWorkDraftParts {
  titleText: string;
  source: string;
  changeText: string;
  contextText: string;
}

/** 保存された製品・記録時HEAD・明示変更だけを整形し、登録先や未記録の内容を推測しない。 */
export const buildAgentWorkDraftParts = (
  session: AgentWorkSession,
  record: AgentWorkRecord
): AgentWorkDraftParts => {
  const changeSummary = record.changeSummary?.trim();
  const titleText = `[改善] ${(changeSummary || record.summary.trim()).split(/\r?\n/)[0] || "AI作業で見つかった改善"}`;
  const productSource = session.workProfile
    ? `${session.workProfile.productName}（${session.workProfile.productKey}）`
    : "未記録";
  const source = `元のTask: #${session.taskId}（Project #${session.projectId}）\nAI作業の記録: #${record.recordId}\n元の作業製品: ${productSource}\n記録時Git HEAD: ${record.gitHead ?? "未記録"}\n`;
  const changeText =
    changeSummary || record.changeType
      ? `\n【記録された変更】\n${record.changeType ? getAgentWorkChangeTypeLabel(record.changeType) : "種類未記録"}\n${changeSummary || "内容未記録"}\n`
      : "";
  const contextLines = record.verificationContext
    ? [
        `検証範囲: ${buildAgentWorkVerificationScopeLabels(record.verificationContext).join("、")}`,
        ...buildAgentWorkVerificationContextDetails(record.verificationContext).map(
          (detail) => `${detail.label}: ${detail.text}`
        ),
      ]
    : [];
  const contextText = contextLines.length ? `\n\n【検証条件】\n${contextLines.join("\n")}` : "";
  return { titleText, source, changeText, contextText };
};
