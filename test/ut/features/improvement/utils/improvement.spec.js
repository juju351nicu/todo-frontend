import { productCatalog } from "../../product/fixtures";
import { describe, expect, it } from "vitest";
import {
  getImprovementKindLabel,
  isValidImprovementRecordInput,
  getImprovementProductLabel,
  isImprovementProductKey,
  getImprovementStatusLabel,
  isValidImprovementKeyFilter,
} from "@/features/improvement/utils/improvement";
import { buildImprovementIssueTaskDraft } from "@/features/improvement/utils/improvementTaskDraft";

const improvement = {
  improvementId: 10,
  projectId: 3,
  improvementKey: "WMQ-20261212-009",
  kind: "FEATURE",
  statusCode: "OPEN",
  title: "改善課題を確認できない",
  detail: "一覧が必要",
  evidence: "MCPで保存済み",
  resolution: "",
};
describe("改善課題の表示とTask下書き", () => {
  it("状態と分類の意味を表示する", () => {
    expect(["OPEN", "IN_PROGRESS", "RESOLVED"].map(getImprovementStatusLabel)).toEqual([
      "未対応",
      "対応中",
      "解決済み",
    ]);
    expect(["BUG", "FEATURE", "PROCESS"].map(getImprovementKindLabel)).toEqual([
      "不具合",
      "機能要望",
      "運用改善",
    ]);
  });
  it.each(["constructor", "__proto__", "FUTURE", "toString"])(
    "未知の%sを既知ラベルへ変換しない",
    (code) => {
      expect(getImprovementStatusLabel(code)).toBe("不明な対応状態");
      expect(getImprovementKindLabel(code)).toBe("不明な分類");
    }
  );
  it.each([
    ["", true],
    ["A", true],
    ["A_1-9", true],
    ["A".repeat(64), true],
    ["A".repeat(65), false],
    ["lower", false],
    ["1ABC", false],
    ["A/B", false],
    ["A\nB", false],
  ])("キー%sのBackend形式との一致は%s", (key, valid) => {
    expect(isValidImprovementKeyFilter(key)).toBe(valid);
  });
  it("出所・根拠・対応結果を引き継ぎ、担当・期限等を作らない", () => {
    const draft = buildImprovementIssueTaskDraft({
      ...improvement,
      resolution: "画面に導線を追加",
    });
    expect(draft).toMatchObject({ title: "[改善] 改善課題を確認できない", wasTruncated: false });
    expect(draft.detail).toMatch(/^元の改善課題: WMQ-20261212-009（#10）\n元のProject: #3\n/);
    for (const content of ["機能要望 / 未対応", "一覧が必要", "MCPで保存済み", "画面に導線を追加"])
      expect(draft.detail).toContain(content);
    expect(Object.keys(draft).sort()).toEqual(["detail", "title", "wasTruncated"]);
  });
  it("長文でも出所を保ち、45/1000文字を超えず孤立surrogateを残さない", () => {
    const draft = buildImprovementIssueTaskDraft({
      ...improvement,
      title: "😀".repeat(120),
      detail: "😀".repeat(4000),
    });
    expect(draft.wasTruncated).toBe(true);
    expect(draft.title.length).toBeLessThanOrEqual(45);
    expect(draft.detail.length).toBeLessThanOrEqual(1000);
    expect(draft.detail).toContain("WMQ-20261212-009（#10）\n元のProject: #3");
    expect(draft.title).not.toMatch(/[\uD800-\uDBFF]$/);
    expect(draft.detail).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

describe("対象製品の明示分類", () => {
  it("改善Taskへ現在の対象製品を出所と一緒に引き継ぎ未記録から推測しない", () => {
    expect(
      buildImprovementIssueTaskDraft(improvement, "OPTIMUS_MAIN", productCatalog().products).detail
    ).toContain("対象製品: Optimus Main\n");
    expect(buildImprovementIssueTaskDraft(improvement, "UNASSIGNED").detail).toContain(
      "対象製品: 未分類\n"
    );
    expect(buildImprovementIssueTaskDraft(improvement).detail).not.toContain("対象製品:");
  });
  it("既知の4製品・未分類と未記録を区別し、未知値を推測しない", () => {
    expect(getImprovementProductLabel("OPTIMUS_MAIN", productCatalog().products)).toBe(
      "Optimus Main"
    );
    expect(getImprovementProductLabel("OPTIMUS_EDI", productCatalog().products)).toBe(
      "Optimus EDI"
    );
    expect(getImprovementProductLabel("WORK_MANAGEMENT", productCatalog().products)).toBe(
      "Work Management"
    );
    expect(isImprovementProductKey("WORK_TOOLS")).toBe(true);
    expect(getImprovementProductLabel("WORK_TOOLS", productCatalog().products)).toBe("work-tools");
    expect(
      buildImprovementIssueTaskDraft(improvement, "WORK_TOOLS", productCatalog().products).detail
    ).toContain("対象製品: work-tools\n");
    expect(getImprovementProductLabel("UNASSIGNED")).toBe("未分類");
    expect(getImprovementProductLabel(undefined)).toBe("未記録");
    expect(isImprovementProductKey("UNKNOWN")).toBe(true);
    for (const unknown of ["constructor", "toString", "__proto__"]) {
      expect(isImprovementProductKey(unknown)).toBe(false);
      expect(getImprovementProductLabel(unknown)).toBe(`製品コード: ${unknown}`);
    }
  });
});

describe("改善課題の登録入力契約", () => {
  const valid = {
    improvementKey: "UI-ONE",
    kind: "BUG",
    title: "件名",
    detail: "現象",
    evidence: "根拠",
  };
  it.each(["BUG", "FEATURE", "PROCESS"])("既知の分類%sを許可する", (kind) => {
    expect(isValidImprovementRecordInput({ ...valid, kind })).toBe(true);
  });
  it("キー64文字・件名120文字・各本文4000文字の境界を許可する", () => {
    expect(
      isValidImprovementRecordInput({
        ...valid,
        improvementKey: "K".repeat(64),
        title: "件".repeat(120),
        detail: "現".repeat(4000),
        evidence: "根".repeat(4000),
      })
    ).toBe(true);
    expect(isValidImprovementRecordInput({ ...valid, title: "😀".repeat(60) })).toBe(true);
    expect(isValidImprovementRecordInput({ ...valid, title: "😀".repeat(61) })).toBe(false);
  });
  it.each([
    { improvementKey: "" },
    { improvementKey: "lower-case" },
    { improvementKey: "K".repeat(65) },
    { kind: "constructor" },
    { kind: "__proto__" },
    { title: "　 " },
    { title: "件".repeat(121) },
    { detail: null },
    { detail: "現".repeat(4001) },
    { evidence: [] },
    { evidence: "根".repeat(4001) },
  ])("不正な項目(%#)を拒否する", (invalid) => {
    expect(isValidImprovementRecordInput({ ...valid, ...invalid })).toBe(false);
  });
  it.each([null, undefined, [], "text"])("外部の不正な形(%#)を拒否する", (input) => {
    expect(isValidImprovementRecordInput(input)).toBe(false);
  });
});

describe("新規課題の任意製品コード", () => {
  it.each([
    [undefined, true],
    ["OPTIMUS_EDI", true],
    ["UNASSIGNED", true],
    [null, false],
    [1, false],
    ["", false],
    ["lower", false],
    ["A".repeat(65), false],
  ])("%sの形式を検査しnullや別型を暗黙変換しない", (productKey, expected) => {
    expect(
      isValidImprovementRecordInput({
        improvementKey: "ISSUE-ONE",
        kind: "BUG",
        title: "件名",
        detail: "現象",
        evidence: "根拠",
        productKey,
      })
    ).toBe(expected);
  });
});
