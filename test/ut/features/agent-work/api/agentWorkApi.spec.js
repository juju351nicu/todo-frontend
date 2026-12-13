import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AgentWorkApiError,
  getAgentWorkReport,
  getAgentWorkRecords,
  getAgentWorkSessions,
} from "@/features/agent-work/api/agentWorkApi";
import { savedProgressScoreFixture } from "../../../../fixtures/progressScore";
import { savedImportDiagnosticsFixture } from "../../../../fixtures/importDiagnostics";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn() }));
vi.mock("@/shared/api/httpClient", () => ({ default: { getRequest: mocks.getRequest } }));

describe("AI作業APIの読取契約", () => {
  beforeEach(() => vi.clearAllMocks());
  it("補助診断を旧履歴・不正応答と区別し、保存進捗を変えない", async () => {
    const diagnostics = savedImportDiagnosticsFixture();
    const invalid = savedImportDiagnosticsFixture();
    invalid[0].head = "bad";
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({
          progressMeasurements: [
            { measurementId: 3, progressPercent: 81.66, importDiagnostics: diagnostics },
            { measurementId: 2, progressPercent: 81.66 },
            { measurementId: 1, progressPercent: 80, importDiagnostics: invalid },
          ],
        }),
        { status: 200 }
      )
    );
    const report = await getAgentWorkReport("2026-12-11", "2026-12-12");
    expect(report.progressMeasurements.map((row) => row.importDiagnostics)).toEqual([
      diagnostics,
      undefined,
      null,
    ]);
    expect(report.progressMeasurements.map((row) => row.progressPercent)).toEqual([
      81.66, 81.66, 80,
    ]);
    expect(mocks.getRequest).toHaveBeenCalledTimes(1);
  });
  it("保存採点を正式値と別に読み取り欠落と不正な内訳を0点で埋めない", async () => {
    const score = savedProgressScoreFixture();
    const partial = { ...score, parts: [{ ...score.parts[0], earnedPoints: null }] };
    const rows = [
      { measurementId: 3, progressPercent: 69.99, scoreBreakdown: score },
      { measurementId: 2, progressPercent: 49.99 },
      { measurementId: 1, progressPercent: 25, scoreBreakdown: partial },
    ];
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ progressMeasurements: rows }), { status: 200 })
    );
    const report = await getAgentWorkReport("2026-12-11", "2026-12-12");
    expect(report.progressMeasurements.map((row) => row.progressPercent)).toEqual([
      69.99, 49.99, 25,
    ]);
    expect(report.progressMeasurements.map((row) => row.scoreBreakdown)).toEqual([
      score,
      null,
      null,
    ]);
    expect(mocks.getRequest).toHaveBeenCalledTimes(1);
  });
  it.each([
    [
      "WORK_MANAGEMENT",
      "productKey=WORK_MANAGEMENT",
      { productKey: "WORK_MANAGEMENT", unclassified: false },
    ],
    ["UNASSIGNED", "productKey=UNASSIGNED", { productKey: "UNASSIGNED", unclassified: false }],
    [null, "unclassified=true", { productKey: null, unclassified: true }],
  ])(
    "製品指定%sを完全一致または明示未分類の条件へ変換する",
    async (productKey, query, productFilter) => {
      mocks.getRequest.mockResolvedValue(
        new Response(JSON.stringify({ sessions: [], totalElements: 0, productFilter }), {
          status: 200,
        })
      );
      const page = await getAgentWorkSessions("FINISHED", 20, 40, productKey);
      expect(mocks.getRequest).toHaveBeenCalledWith(
        `/api/v1/agent-sessions?limit=20&offset=40&statusCode=FINISHED&${query}`
      );
      expect(page.productFilter).toEqual(productFilter);
    }
  );
  it.each([
    undefined,
    null,
    {},
    { productKey: "OPTIMUS_MAIN", unclassified: false },
    { productKey: "WORK_MANAGEMENT", unclassified: true },
  ])("条件が無視された応答%jを絞り込み済みとして返さない", async (productFilter) => {
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({ sessions: [{ sessionId: "other" }], totalElements: 1, productFilter }),
        { status: 200 }
      )
    );
    await expect(getAgentWorkSessions(undefined, 20, 0, "WORK_MANAGEMENT")).rejects.toMatchObject({
      name: "AgentWorkProductFilterUnsupportedError",
    });
  });
  it("未分類指定でも旧応答を全製品と取り違えず拒否する", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ sessions: [], totalElements: 0 }), { status: 200 })
    );
    await expect(getAgentWorkSessions(undefined, 20, 0, null)).rejects.toMatchObject({
      name: "AgentWorkProductFilterUnsupportedError",
    });
  });
  it("状態・件数・offsetを本人一覧へ送り欠落配列を空へ正規化する", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ totalElements: 0 }), { status: 200 })
    );
    const page = await getAgentWorkSessions("RUNNING", 20, 40);
    expect(mocks.getRequest).toHaveBeenCalledWith(
      "/api/v1/agent-sessions?limit=20&offset=40&statusCode=RUNNING"
    );
    expect(page.sessions).toEqual([]);
  });
  it("全状態では状態queryを送らない", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ sessions: [], totalElements: 0 }), { status: 200 })
    );
    await getAgentWorkSessions(undefined, 20, 0);
    expect(mocks.getRequest).toHaveBeenCalledWith("/api/v1/agent-sessions?limit=20&offset=0");
  });
  it("成果は選択したProject・Task・作業UUIDへページ指定して取得する", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ totalElements: 0 }), { status: 200 })
    );
    const page = await getAgentWorkRecords(
      { projectId: 3, taskId: 42, sessionId: "work/id" },
      20,
      20
    );
    expect(mocks.getRequest).toHaveBeenCalledWith(
      "/api/v1/projects/3/tasks/42/agent-sessions/work%2Fid/records?limit=20&offset=20"
    );
    expect(page.records).toEqual([]);
  });
  it.each([401, 403, 404, 500])("本文なし%sを型付きエラーへ変換する", async (status) => {
    mocks.getRequest.mockResolvedValue(new Response(null, { status }));
    await expect(getAgentWorkSessions(undefined, 20, 0)).rejects.toEqual(
      expect.objectContaining({ status, errorResponse: null })
    );
    mocks.getRequest.mockResolvedValue(new Response("not-json", { status }));
    await expect(getAgentWorkSessions(undefined, 20, 0)).rejects.toBeInstanceOf(AgentWorkApiError);
  });
  it("開始日範囲をレポートAPIへ送り欠落配列だけを正規化する", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ recordCount: 47 }), { status: 200 })
    );
    const report = await getAgentWorkReport("2026-12-11", "2026-12-12");
    expect(mocks.getRequest).toHaveBeenCalledWith(
      "/api/v1/agent-work-report?dateFrom=2026-12-11&dateTo=2026-12-12"
    );
    expect(report.products).toEqual([]);
    expect(report.progressMeasurements).toEqual([]);
    expect(report.recordCount).toBe(47);
  });
});
