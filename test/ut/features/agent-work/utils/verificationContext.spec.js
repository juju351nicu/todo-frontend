import { describe, expect, it } from "vitest";
import {
  buildAgentWorkVerificationContextDetails,
  buildAgentWorkVerificationScopeLabels,
} from "@/features/agent-work/utils/verificationContext";

describe("AI検証条件の表示境界", () => {
  it("欠落とnullを空の明示情報として返し、過去の本文から分類しない", () => {
    expect(buildAgentWorkVerificationScopeLabels()).toEqual([]);
    expect(buildAgentWorkVerificationScopeLabels(null)).toEqual([]);
    expect(buildAgentWorkVerificationContextDetails(null)).toEqual([]);
  });
  it("未知codeを既知の検証範囲へ読み替えない", () => {
    expect(
      buildAgentWorkVerificationScopeLabels({ scopeCodes: ["FUTURE", "constructor", "__proto__"] })
    ).toEqual(["不明な検証範囲", "不明な検証範囲", "不明な検証範囲"]);
  });
  it("空白の条件を省き、記録した制限の文字列を保持する", () => {
    expect(
      buildAgentWorkVerificationContextDetails({ conditions: "　 ", limitations: "実DBは未検証" })
    ).toEqual([{ label: "未検証事項・制限", text: "実DBは未検証" }]);
  });
});
