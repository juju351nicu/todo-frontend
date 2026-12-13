import {
  buildAgentWorkVerificationContextDetails,
  buildAgentWorkVerificationScopeLabels,
} from "@/features/agent-work/utils/verificationContext";
import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import type { PreparedTaskDraft } from "@/features/task/types/taskDraft";
import { buildPreparedTaskDraft } from "@/features/task/utils/taskDraft";
import { getAgentWorkChangeTypeLabel } from "@/features/agent-work/utils/agentWork";

/** 元記録がTaskの入力上限に収まらない場合、確認画面で省略を知らせるための下書き。 */
export type ImprovementTaskDraft = PreparedTaskDraft;

/**
 * 要約・検証・資料を通常の文字列としてTaskへ引き継ぐ。HTMLや参照先は実行しない。
 * 元Task・Project・記録IDと保存された製品/HEADは先頭へ置き、省略時も出所を失わない。
 * 元作業の製品は出所であり、改善対象や登録先を決める情報として扱わない。
 */
export const buildImprovementTaskDraft = (
  session: AgentWorkSession,
  record: AgentWorkRecord
): ImprovementTaskDraft => {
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
  const body = `${changeText}\n【気付いたこと】\n${record.summary}\n\n【検証・根拠】\n${record.verification || "未記入"}${contextText}\n${record.artifacts || ""}\n\n【期待する動作・完了条件】\n`;
  return buildPreparedTaskDraft(titleText, source, body);
};
