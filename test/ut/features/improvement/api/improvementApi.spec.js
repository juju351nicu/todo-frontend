import { beforeEach, describe, expect, it, vi } from "vitest";
import { getImprovements, ImprovementApiError } from "@/features/improvement/api/improvementApi";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn() }));
vi.mock("@/shared/api/httpClient", () => ({ default: { getRequest: mocks.getRequest } }));
beforeEach(() => vi.clearAllMocks());

describe("改善課題の参照API", () => {
  it("完全一致のキー・状態・排他的cursorをGET queryへ渡す", async () => {
    const saved = { improvementId: 32, projectId: 7, detail: "根拠" };
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ improvements: [saved], nextBeforeId: 32 }))
    );
    expect(await getImprovements(7, "OPEN", "WMQ-20261212-009", 53, 20)).toEqual({
      improvements: [saved],
      nextBeforeId: 32,
    });
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/7/improvements?limit=20&statusCode=OPEN&improvementKey=WMQ-20261212-009&beforeId=53"
    );
  });
  it("全件先頭では未指定条件を送らず、欠落配列・cursorを空へ正規化する", async () => {
    mocks.getRequest.mockResolvedValue(new Response("{}"));
    expect(await getImprovements(1, undefined, undefined, undefined, 20)).toEqual({
      improvements: [],
      nextBeforeId: null,
    });
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements?limit=20"
    );
  });
  it.each([400, 401, 403, 404, 500])("%sはstatusを保った例外へ変換する", async (status) => {
    mocks.getRequest.mockResolvedValue(new Response("not-json", { status }));
    await expect(getImprovements(1, undefined, undefined, undefined, 20)).rejects.toMatchObject({
      status,
      errorResponse: null,
    });
    mocks.getRequest.mockResolvedValue(new Response(null, { status }));
    await expect(getImprovements(1, undefined, undefined, undefined, 20)).rejects.toBeInstanceOf(
      ImprovementApiError
    );
  });
});
