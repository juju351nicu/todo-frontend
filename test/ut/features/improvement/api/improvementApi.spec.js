import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getImprovements,
  ImprovementApiError,
  updateImprovementStatus,
} from "@/features/improvement/api/improvementApi";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock("@/shared/api/httpClient", () => ({
  default: { getRequest: mocks.getRequest, postRequest: mocks.postRequest },
}));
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
      statusUpdatableImprovementIds: [],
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
      statusUpdatableImprovementIds: [],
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

describe("改善課題の状態変更APIと更新範囲", () => {
  it("更新候補は現在ページの正の安全な整数IDだけを採用する", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({
          improvements: [{ improvementId: 32 }],
          nextBeforeId: null,
          statusUpdatableImprovementIds: [32, 99, "32", -1, null, 1.5],
        })
      )
    );
    expect(
      (await getImprovements(1, undefined, undefined, undefined, 20)).statusUpdatableImprovementIds
    ).toEqual([32]);
  });
  it.each([null, "32", {}])("配列ではない更新範囲%sは空へ正規化する", async (ids) => {
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({
          improvements: [{ improvementId: 32 }],
          statusUpdatableImprovementIds: ids,
        })
      )
    );
    expect(
      (await getImprovements(1, undefined, undefined, undefined, 20)).statusUpdatableImprovementIds
    ).toEqual([]);
  });
  it("状態変更のpathとversion・commandKey・結果をそのままPOSTへ渡す", async () => {
    const request = {
      commandKey: "11111111-1111-4111-8111-111111111111",
      version: 3,
      statusCode: "RESOLVED",
      resolution: " 検証結果 ",
    };
    const accepted = { improvementId: 10, projectId: 1, version: 4 };
    mocks.postRequest.mockResolvedValue(new Response(JSON.stringify(accepted)));
    expect(await updateImprovementStatus(1, 10, request)).toEqual(accepted);
    expect(mocks.postRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements/10/status",
      request
    );
  });
  it.each([400, 401, 403, 404, 409, 500])(
    "状態変更の%sは生本文を表示せずstatusを保った例外へ変換する",
    async (status) => {
      mocks.postRequest.mockResolvedValue(new Response("private backend detail", { status }));
      await expect(
        updateImprovementStatus(1, 10, {
          commandKey: "key",
          version: 1,
          statusCode: "OPEN",
          resolution: "",
        })
      ).rejects.toMatchObject({ status, errorResponse: null });
    }
  );
});
