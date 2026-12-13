import { describe, expect, it } from "vitest";
import { buildAgentWorkImprovementDraft } from "@/features/agent-work/utils/improvementIssueDraft";
const session = {
  projectId: 1,
  taskId: 1125,
  workProfile: { productKey: "OPTIMUS_MAIN", productName: "Optimus Main" },
};
const record = {
  recordId: 936,
  summary: "記録の要約",
  changeType: "REFACTOR",
  changeSummary: "公開APIの整理",
  verification: "<img src=x onerror=alert(1)>",
  artifacts: "https://example.invalid/do-not-fetch",
  gitHead: "a".repeat(40),
  verificationContext: {
    scopeCodes: ["UNIT", "MOCK_API"],
    conditions: "Chromium",
    limitations: "実DBは未検証",
  },
};
describe("AI記録からDB改善課題の入力を作る", () => {
  it("出所と変更内容を本文へ、検証条件と非実行の資料を根拠へ分ける", () => {
    const draft = buildAgentWorkImprovementDraft(session, record);
    expect(draft.title).toBe("[改善] 公開APIの整理");
    expect(draft.detail).toContain("元の作業製品: Optimus Main（OPTIMUS_MAIN）");
    expect(draft.detail).toContain("AI作業の記録: #936");
    expect(draft.detail).toContain(`記録時Git HEAD: ${record.gitHead}`);
    expect(draft.detail).toContain("リファクタリング");
    expect(draft.evidence).toContain(record.verification);
    expect(draft.evidence).toContain(record.artifacts);
    expect(draft.evidence).toContain("実DBは未検証");
    expect(draft.wasTruncated).toBe(false);
    expect(Object.keys(draft).sort()).toEqual(["detail", "evidence", "title", "wasTruncated"]);
  });
  it("旧記録から製品・HEAD・分類・登録先を推測しない", () => {
    const draft = buildAgentWorkImprovementDraft(
      { ...session, workProfile: null, gitHead: "b".repeat(40) },
      {
        recordId: 1,
        kind: "BUG_FIX",
        summary: "旧記録",
        verification: "",
        artifacts: "",
        gitHead: null,
      }
    );
    expect(draft.detail).toContain("元の作業製品: 未記録");
    expect(draft.detail).toContain("記録時Git HEAD: 未記録");
    expect(draft.detail).not.toContain("b".repeat(40));
    expect(draft.detail).not.toContain("【記録された変更】");
    expect(draft.evidence).toContain("未記入");
    expect(draft).not.toHaveProperty("kind");
    expect(draft).not.toHaveProperty("productKey");
  });
  it("本文と根拠それぞれの上限を守り、出所と省略通知・絵文字境界を保持する", () => {
    const draft = buildAgentWorkImprovementDraft(session, {
      ...record,
      summary: "🛠".repeat(3000),
      changeSummary: "🧰".repeat(1000),
      verification: "🧪".repeat(3000),
    });
    expect(draft.title.length).toBeLessThanOrEqual(120);
    expect(draft.detail.length).toBeLessThanOrEqual(4000);
    expect(draft.evidence.length).toBeLessThanOrEqual(4000);
    for (const text of [draft.title, draft.detail, draft.evidence])
      expect(text).not.toMatch(/[\uD800-\uDBFF]$/);
    expect(draft.detail).toContain("元の作業製品: Optimus Main（OPTIMUS_MAIN）");
    expect(draft.detail).toContain("AI作業の記録: #936");
    expect(draft.wasTruncated).toBe(true);
  });
});
