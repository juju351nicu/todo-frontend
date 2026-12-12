import {
  buildAgentWorkVerificationContextDetails,
  buildAgentWorkVerificationScopeLabels,
} from "@/features/agent-work/utils/verificationContext";
import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import {
  TASK_DETAIL_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
} from "@/features/task/constants/taskLimits";
import type { TaskDraftContent } from "@/features/task/types/taskDraft";

/** 元記録がTaskの入力上限に収まらない場合、確認画面で省略を知らせるための下書き。 */
export type ImprovementTaskDraft = TaskDraftContent & { wasTruncated: boolean };

/** UTF-16の入力上限を守り、切断位置の孤立した上位surrogateを残さない。 */
const shorten = (text: string, length: number): string =>
  text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");

/**
 * 要約・検証・資料を通常の文字列としてTaskへ引き継ぐ。HTMLや参照先は実行しない。
 * 元Task・Project・記録IDは先頭へ置き、本文を省略しても出所を失わない。
 */
export const buildImprovementTaskDraft = (
  session: AgentWorkSession,
  record: AgentWorkRecord
): ImprovementTaskDraft => {
  const titleText = `[改善] ${record.summary.trim().split(/\r?\n/)[0] || "AI作業で見つかった改善"}`;
  const source = `元のTask: #${session.taskId}（Project #${session.projectId}）\nAI作業の記録: #${record.recordId}\n`;
  const contextLines = record.verificationContext
    ? [
        `検証範囲: ${buildAgentWorkVerificationScopeLabels(record.verificationContext).join("、")}`,
        ...buildAgentWorkVerificationContextDetails(record.verificationContext).map(
          (detail) => `${detail.label}: ${detail.text}`
        ),
      ]
    : [];
  const contextText = contextLines.length ? `\n\n【検証条件】\n${contextLines.join("\n")}` : "";
  const body = `\n【気付いたこと】\n${record.summary}\n\n【検証・根拠】\n${record.verification || "未記入"}${contextText}\n${record.artifacts || ""}\n\n【期待する動作・完了条件】\n`;
  const title = shorten(titleText, TASK_TITLE_MAX_LENGTH);
  const detail = source + shorten(body, Math.max(0, TASK_DETAIL_MAX_LENGTH - source.length));
  return { title, detail, wasTruncated: title !== titleText || detail !== source + body };
};
