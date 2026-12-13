import type { AgentWorkRecord, AgentWorkSession } from "@/features/agent-work/types/agentWork";
import type { PreparedTaskDraft } from "@/features/task/types/taskDraft";
import { buildPreparedTaskDraft } from "@/features/task/utils/taskDraft";
import { buildAgentWorkDraftParts } from "@/features/agent-work/utils/agentWorkDraftParts";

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
  const { titleText, source, changeText, contextText } = buildAgentWorkDraftParts(session, record);
  const body = `${changeText}\n【気付いたこと】\n${record.summary}\n\n【検証・根拠】\n${record.verification || "未記入"}${contextText}\n${record.artifacts || ""}\n\n【期待する動作・完了条件】\n`;
  return buildPreparedTaskDraft(titleText, source, body);
};
