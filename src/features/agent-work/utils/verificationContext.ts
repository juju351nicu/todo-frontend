import type {
  AgentWorkVerificationContext,
  AgentWorkVerificationScopeCode,
} from "@/features/agent-work/types/agentWork";

const VERIFICATION_SCOPE_LABELS: Record<AgentWorkVerificationScopeCode, string> = {
  UNIT: "単体テスト",
  COMPONENT_SCENE: "部品・親子scene",
  APPLICATION_ROUTE: "実画面のルート",
  MOCK_API: "合成API",
  LOCAL_API: "ローカル実API",
  LOCAL_DATABASE: "ローカル実DB",
  PRODUCTION_ARTIFACT: "本番生成物",
  STATIC_REVIEW: "ソース確認",
};

/** 明示した範囲だけを表示名へ変換し、欠落や将来の未知codeから範囲を推測しない。 */
export const buildAgentWorkVerificationScopeLabels = (
  context?: AgentWorkVerificationContext | null
): string[] =>
  (context?.scopeCodes ?? []).map((code) =>
    Object.hasOwn(VERIFICATION_SCOPE_LABELS, code)
      ? VERIFICATION_SCOPE_LABELS[code]
      : "不明な検証範囲"
  );

/** 明示した実施条件・制限の空白以外の本文を、表示とTask下書きで共用する。 */
export const buildAgentWorkVerificationContextDetails = (
  context?: AgentWorkVerificationContext | null
): { label: string; text: string }[] => {
  const rows = [
    { label: "実施条件", text: context?.conditions ?? "" },
    { label: "未検証事項・制限", text: context?.limitations ?? "" },
  ];
  return rows.filter((row) => row.text.trim().length > 0);
};
