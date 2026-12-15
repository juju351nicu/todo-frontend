import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AgentWorkApiError,
  getAgentWorkReport,
  getAgentWorkRecords,
  getAgentWorkSessions,
  getAgentWorkSession,
} from "@/features/agent-work/api/agentWorkApi";
import { savedProgressScoreFixture } from "../../../../fixtures/progressScore";
import { savedImportDiagnosticsFixture } from "../../../../fixtures/importDiagnostics";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn() }));
vi.mock("@/shared/api/httpClient", () => ({ default: { getRequest: mocks.getRequest } }));

/** 区間の外にも存在する、保存済み正式計測の参照fixture。 */
const latestReference = () => ({
  measurementId: 315,
  projectId: 1,
  taskId: 1125,
  schemaId: "OPTIMUS_NUXT_UI_V2",
  previousProgressPercent: 81.66,
  progressPercent: 81.66,
  recordedAt: "2026-12-13T10:00:00Z",
  importDiagnostics: savedImportDiagnosticsFixture(),
});

describe("AI作業APIの読取契約", () => {
  beforeEach(() => vi.clearAllMocks());
  it("同Taskの区間内と最新計測を混ぜず、一回のGETで保存値と診断を参照する", async () => {
    const latest = latestReference();
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({
          recordCount: 47,
          progressMeasurements: [{ measurementId: 1, progressPercent: 10 }],
          latestTaskMeasurements: [latest],
        }),
        { status: 200 }
      )
    );
    const result = await getAgentWorkReport("2026-12-12", "2026-12-12");
    expect(result.recordCount).toBe(47);
    expect(result.progressMeasurements[0].progressPercent).toBe(10);
    expect(result.latestTaskMeasurements[0]).toMatchObject(latest);
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/agent-work-report?dateFrom=2026-12-12&dateTo=2026-12-12"
    );
  });
  it("旧接続の未対応、収集済み空list、保存された0点と100点を区別する", async () => {
    for (const latest of [
      undefined,
      [],
      [{ ...latestReference(), progressPercent: 0, previousProgressPercent: 0 }],
      [{ ...latestReference(), progressPercent: 100, previousProgressPercent: 100 }],
    ]) {
      mocks.getRequest.mockResolvedValue(
        new Response(JSON.stringify({ latestTaskMeasurements: latest }), { status: 200 })
      );
      const result = await getAgentWorkReport("2026-12-12", "2026-12-12");
      if (latest === undefined) expect(result).not.toHaveProperty("latestTaskMeasurements");
      else if (!latest.length) expect(result.latestTaskMeasurements).toEqual([]);
      else {
        expect(result.latestTaskMeasurements).not.toBeNull();
        expect(result.latestTaskMeasurements[0].progressPercent).toBe(latest[0].progressPercent);
      }
    }
  });
  it("対象Taskの上限200件を受理する", async () => {
    const latestTaskMeasurements = Array.from({ length: 200 }, (_, index) => ({
      ...latestReference(),
      taskId: index + 1,
    }));
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ latestTaskMeasurements }), { status: 200 })
    );
    expect(
      (await getAgentWorkReport("2026-12-12", "2026-12-12")).latestTaskMeasurements
    ).toHaveLength(200);
  });
  it.each([
    null,
    {},
    [null],
    [{ ...latestReference(), taskId: "1125" }],
    [{ ...latestReference(), measurementId: 0 }],
    [{ ...latestReference(), projectId: -1 }],
    [{ ...latestReference(), progressPercent: 101 }],
    [{ ...latestReference(), previousProgressPercent: null }],
    [{ ...latestReference(), recordedAt: "invalid" }],
    [latestReference(), latestReference()],
    Array.from({ length: 201 }, (_, index) => ({ ...latestReference(), taskId: index + 1 })),
  ])(
    "不正な最新計測を区間内データへ混ぜず未取得にする (case %#)",
    async (latestTaskMeasurements) => {
      mocks.getRequest.mockResolvedValue(
        new Response(
          JSON.stringify({
            progressMeasurements: [{ measurementId: 1, progressPercent: 10 }],
            latestTaskMeasurements,
          }),
          { status: 200 }
        )
      );
      const result = await getAgentWorkReport("2026-12-12", "2026-12-12");
      expect(result.latestTaskMeasurements).toBeNull();
      expect(result.progressMeasurements[0].progressPercent).toBe(10);
    }
  );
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

describe("単一区間GETの識別子契約", () => {
  const target = { projectId: 1, taskId: 15, sessionId: "11111111-1111-4111-8111-111111111111" };
  beforeEach(() => vi.clearAllMocks());
  it("本人区間のmetadataを一回のGETで取得し、POSTや所有tokenを要求しない", async () => {
    const session = { ...target, statusCode: "FINISHED", version: 2, threadLabel: "保存した作業" };
    mocks.getRequest.mockResolvedValueOnce(new Response(JSON.stringify(session)));
    expect(await getAgentWorkSession(target)).toEqual(session);
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      `/api/v1/projects/1/tasks/15/agent-sessions/${target.sessionId}`
    );
  });
  it.each([
    null,
    {},
    { ...target, projectId: 2 },
    { ...target, taskId: 16 },
    { ...target, sessionId: "other" },
  ])("異なる対象の応答を公開しない case %#", async (payload) => {
    mocks.getRequest.mockResolvedValueOnce(new Response(JSON.stringify(payload)));
    await expect(getAgentWorkSession(target)).rejects.toThrow(
      "リンク先のAI作業を取得できませんでした"
    );
  });
  it.each([401, 403, 404, 500])("HTTP%sをfeature errorで保持する", async (status) => {
    mocks.getRequest.mockResolvedValueOnce(new Response("", { status }));
    await expect(getAgentWorkSession(target)).rejects.toMatchObject({
      name: "AgentWorkApiError",
      status,
    });
  });
});
