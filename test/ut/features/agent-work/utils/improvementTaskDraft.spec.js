import { describe, expect, it } from "vitest";
import { buildImprovementTaskDraft } from "@/features/agent-work/utils/improvementTaskDraft";
const session = { projectId: 1, taskId: 1125, sessionId: "source-session" };
const record = {
  recordId: 47,
  summary: "改善提案の登録ができない",
  verification: "<img src=x onerror=alert(1)>",
  artifacts: "https://example.invalid/do-not-open",
};
describe("AI記録から改善Taskの入力を作る", () => {
  it("元のTaskと記録ID、要約・検証・根拠を文字列として引き継ぐ", () => {
    const draft = buildImprovementTaskDraft(session, record);
    expect(draft.title).toBe("[改善] 改善提案の登録ができない");
    expect(draft.detail).toContain("元のTask: #1125（Project #1）");
    expect(draft.detail).toContain("AI作業の記録: #47");
    expect(draft.detail).toContain(record.verification);
    expect(draft.detail).toContain(record.artifacts);
    expect(draft.wasTruncated).toBe(false);
  });
  it("長い記録を上限内へ収めて省略を通知し、元記録への参照を残す", () => {
    const draft = buildImprovementTaskDraft(session, { ...record, summary: "長".repeat(2000) });
    expect(draft.title.length).toBeLessThanOrEqual(45);
    expect(draft.detail.length).toBeLessThanOrEqual(1000);
    expect(draft.detail).toContain("AI作業の記録: #47");
    expect(draft.wasTruncated).toBe(true);
  });
  it("文字数境界で絵文字のsurrogateを分断しない", () => {
    const draft = buildImprovementTaskDraft(session, { ...record, summary: "🛠".repeat(1000) });
    expect(draft.title).not.toMatch(/[\uD800-\uDBFF]$/);
    expect(draft.detail).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

it("構造化された検証範囲・実施条件・制限を改善Taskへ引き継ぐ", () => {
  const draft = buildImprovementTaskDraft(session, {
    ...record,
    verificationContext: {
      scopeCodes: ["COMPONENT_SCENE", "MOCK_API"],
      conditions: "320px",
      limitations: "実DBは未検証",
    },
  });
  expect(draft.detail).toContain("部品・親子scene");
  expect(draft.detail).toContain("合成API");
  expect(draft.detail).toContain("320px");
  expect(draft.detail).toContain("実DBは未検証");
});

it("保存された元製品と記録時HEADを出所へ保持し、変更内容をタイトルへ渡す", () => {
  const draft = buildImprovementTaskDraft(
    { ...session, workProfile: { productKey: "OPTIMUS_MAIN", productName: "Optimus Main" } },
    {
      ...record,
      changeType: "REFACTOR",
      changeSummary: "公開フォームを整理する",
      gitHead: "a".repeat(40),
    }
  );
  expect(draft.title).toBe("[改善] 公開フォームを整理する");
  expect(draft.detail).toContain("元の作業製品: Optimus Main（OPTIMUS_MAIN）");
  expect(draft.detail).toContain(`記録時Git HEAD: ${"a".repeat(40)}`);
  expect(draft.detail).toContain("【記録された変更】\nリファクタリング\n公開フォームを整理する");
  expect(draft.detail).toContain(record.summary);
});

it.each([undefined, null])(
  "未記録の製品やHEADを作業場所・開始時HEADから推測しない: %s",
  (workProfile) => {
    const draft = buildImprovementTaskDraft(
      { ...session, workProfile, workspacePath: "/workspace/optimus", gitHead: "b".repeat(40) },
      { ...record, gitHead: null, changeSummary: "   " }
    );
    expect(draft.title).toBe("[改善] 改善提案の登録ができない");
    expect(draft.detail).toContain("元の作業製品: 未記録");
    expect(draft.detail).toContain("記録時Git HEAD: 未記録");
    expect(draft.detail).not.toContain("b".repeat(40));
    expect(draft.detail).not.toContain("【記録された変更】");
  }
);

it("長い変更本文でも元製品/Task/記録/HEADを残して上限と省略通知を守る", () => {
  const draft = buildImprovementTaskDraft(
    { ...session, workProfile: { productKey: "WORK_MANAGEMENT", productName: "Work Management" } },
    { ...record, changeType: "BUG_FIX", changeSummary: "🛠".repeat(1000), gitHead: "c".repeat(40) }
  );
  expect(draft.detail).toContain("元の作業製品: Work Management（WORK_MANAGEMENT）");
  expect(draft.detail).toContain(`記録時Git HEAD: ${"c".repeat(40)}`);
  expect(draft.detail).toContain("AI作業の記録: #47");
  expect(draft.detail.length).toBeLessThanOrEqual(1000);
  expect(draft.detail).not.toMatch(/[\uD800-\uDBFF]$/);
  expect(draft.title).not.toMatch(/[\uD800-\uDBFF]$/);
  expect(draft.wasTruncated).toBe(true);
});
