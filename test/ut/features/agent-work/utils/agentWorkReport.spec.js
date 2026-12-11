import { describe, expect, it } from "vitest";
import {
  buildAgentWorkActivityRows,
  isValidAgentWorkReportRange,
} from "@/features/agent-work/utils/agentWorkReport";

describe("作業配分と開始日期間", () => {
  it("31日・実在日・両端の順序をUTCで検証する", () => {
    expect(isValidAgentWorkReportRange("2026-01-01", "2026-01-31")).toBe(true);
    expect(isValidAgentWorkReportRange("2026-01-01", "2026-02-01")).toBe(false);
    expect(isValidAgentWorkReportRange("2026-02-29", "2026-03-01")).toBe(false);
    expect(isValidAgentWorkReportRange("2028-02-29", "2028-02-29")).toBe(true);
    expect(isValidAgentWorkReportRange("2026-12-12", "2026-12-11")).toBe(false);
    expect(isValidAgentWorkReportRange("", "2026-12-11")).toBe(false);
  });
  it("申告した分類のミリ秒だけで配分を計算し未知時間や記録数を分母にしない", () => {
    const rows = buildAgentWorkActivityRows({
      recordCount: 47,
      unclassifiedMillis: 999999,
      activityMillis: { IMPLEMENTATION: 60000, VERIFICATION: 20000 },
    });
    expect(rows.find((row) => row.code === "IMPLEMENTATION")).toMatchObject({
      percent: 75,
      millis: 60000,
    });
    expect(rows.find((row) => row.code === "VERIFICATION")).toMatchObject({ percent: 25 });
    expect(rows.find((row) => row.code === "DOCUMENTATION")).toMatchObject({ percent: 0 });
  });
  it("0秒・未分類・不正値でNaNや負の割合を表示しない", () => {
    const rows = buildAgentWorkActivityRows({
      activityMillis: { IMPLEMENTATION: -1, VERIFICATION: Number.NaN },
    });
    expect(rows.every((row) => row.percent === 0 && row.millis === 0)).toBe(true);
  });
});
