import { describe, expect, it } from "vitest";
import {
  readImprovementLink,
  buildImprovementLink,
} from "@/features/improvement/utils/improvementLink";

describe("改善課題の直接リンク", () => {
  it("リンク指定のない通常画面を区別する", () => {
    expect(readImprovementLink({})).toEqual({ kind: "none" });
  });
  it("有効なProjectと課題キーだけを取り込む", () => {
    expect(
      readImprovementLink({ projectId: "1", improvementKey: "WMQ-ONE", body: "ignored" })
    ).toEqual({ kind: "target", projectId: 1, improvementKey: "WMQ-ONE" });
  });
  it.each([
    null,
    [],
    { projectId: "1" },
    { improvementKey: "WMQ-ONE" },
    { projectId: "0", improvementKey: "WMQ-ONE" },
    { projectId: "01", improvementKey: "WMQ-ONE" },
    { projectId: "1.5", improvementKey: "WMQ-ONE" },
    { projectId: "1e2", improvementKey: "WMQ-ONE" },
    { projectId: "9007199254740992", improvementKey: "WMQ-ONE" },
    { projectId: ["1", "2"], improvementKey: "WMQ-ONE" },
    { projectId: "1", improvementKey: ["WMQ-ONE", "WMQ-TWO"] },
    { projectId: "1", improvementKey: "" },
    { projectId: "1", improvementKey: " wm-ONE " },
    { projectId: "1", improvementKey: "<script>" },
    { projectId: "1", improvementKey: "A".repeat(65) },
  ])("不正な指定を拒否する %j", (query) =>
    expect(readImprovementLink(query)).toEqual({ kind: "invalid" })
  );
  it("本文・根拠・製品分類をリンクへ含めない", () => {
    expect(
      buildImprovementLink({ projectId: 1, improvementKey: "WMQ-ONE", detail: "private" })
    ).toEqual({ name: "Improvements", query: { projectId: "1", improvementKey: "WMQ-ONE" } });
  });
});
