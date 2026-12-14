import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getImprovements,
  recordImprovement,
  ImprovementApiError,
  ImprovementKeywordFilterError,
  updateImprovementStatus,
  appendImprovementEvidence,
  updateImprovementProduct,
} from "@/features/improvement/api/improvementApi";

const mocks = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock("@/shared/api/httpClient", () => ({
  default: { getRequest: mocks.getRequest, postRequest: mocks.postRequest },
}));
beforeEach(() => vi.clearAllMocks());

describe("改善課題の参照API", () => {
  it("literalな検索語をqueryへencodeし、実際に適用した応答だけを返す", async () => {
    const keyword = "100%_引用&日本語";
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ improvements: [], keywordFilter: keyword }))
    );
    const page = await getImprovements(1, "OPEN", undefined, 44, 20, "OPTIMUS_EDI", ` ${keyword} `);
    const url = new URL(mocks.getRequest.mock.calls[0][0], "https://local.invalid");
    expect(url.searchParams.get("keyword")).toBe(keyword);
    expect(url.searchParams.get("productKey")).toBe("OPTIMUS_EDI");
    expect(url.searchParams.get("beforeId")).toBe("44");
    expect(page.keywordFilter).toBe(keyword);
    expect(mocks.postRequest).not.toHaveBeenCalled();
  });
  it.each([undefined, null, "別の語", 123, true])(
    "適用確認が%sの応答を検索済みと扱わない",
    async (keywordFilter) => {
      mocks.getRequest.mockResolvedValue(
        new Response(JSON.stringify({ improvements: [{ title: "無条件の結果" }], keywordFilter }))
      );
      await expect(
        getImprovements(1, undefined, undefined, undefined, 20, undefined, "必要な語")
      ).rejects.toBeInstanceOf(ImprovementKeywordFilterError);
    }
  );
  it("上限超過では通信せず、空白だけでは検索語を送らない", async () => {
    await expect(
      getImprovements(1, undefined, undefined, undefined, 20, undefined, "a".repeat(201))
    ).rejects.toBeInstanceOf(RangeError);
    expect(mocks.getRequest).not.toHaveBeenCalled();
    mocks.getRequest.mockResolvedValue(new Response("{}"));
    await getImprovements(1, undefined, undefined, undefined, 20, undefined, "　 ");
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements?limit=20"
    );
  });
  it("完全一致のキー・状態・排他的cursorをGET queryへ渡す", async () => {
    const saved = { improvementId: 32, projectId: 7, detail: "根拠" };
    mocks.getRequest.mockResolvedValue(
      new Response(JSON.stringify({ improvements: [saved], nextBeforeId: 32 }))
    );
    expect(await getImprovements(7, "OPEN", "WMQ-20261212-009", 53, 20)).toEqual({
      improvements: [saved],
      nextBeforeId: 32,
      statusUpdatableImprovementIds: [],
      productKeysByImprovementId: undefined,
      productUpdatableImprovementIds: [],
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
      productKeysByImprovementId: undefined,
      productUpdatableImprovementIds: [],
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

describe("改善課題の製品分類API", () => {
  it.each([null, [], "invalid"])(
    "不正な製品metadata%sを検索・更新対応と扱わない",
    async (metadata) => {
      mocks.getRequest.mockResolvedValue(
        new Response(
          JSON.stringify({
            improvements: [{ improvementId: 32 }],
            productKeysByImprovementId: metadata,
            productUpdatableImprovementIds: [32],
          })
        )
      );
      const result = await getImprovements(1, undefined, undefined, undefined, 20);
      expect(result.productKeysByImprovementId).toBeUndefined();
      expect(result.productUpdatableImprovementIds).toEqual([]);
    }
  );
  it("製品条件と現在ページ内metadataを保存し他ページや不正な更新IDを除く", async () => {
    mocks.getRequest.mockResolvedValue(
      new Response(
        JSON.stringify({
          improvements: [{ improvementId: 32 }],
          productKeysByImprovementId: { 32: "OPTIMUS_MAIN", 99: "WORK_MANAGEMENT" },
          productUpdatableImprovementIds: [32, 99, "32", -1, null, 1.5],
        })
      )
    );
    const result = await getImprovements(1, "OPEN", "WMQ-ONE", 53, 20, "OPTIMUS_MAIN");
    expect(mocks.getRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements?limit=20&statusCode=OPEN&improvementKey=WMQ-ONE&productKey=OPTIMUS_MAIN&beforeId=53"
    );
    expect(result.productKeysByImprovementId).toEqual({ 32: "OPTIMUS_MAIN" });
    expect(result.productUpdatableImprovementIds).toEqual([32]);
  });
  it("分類解除も製品専用pathとcommand・versionを保ってPOSTする", async () => {
    const request = {
      commandKey: "11111111-1111-4111-8111-111111111111",
      version: 3,
      productKey: "UNASSIGNED",
    };
    const accepted = { improvementId: 10, projectId: 1, productKey: "UNASSIGNED", version: 4 };
    mocks.postRequest.mockResolvedValue(new Response(JSON.stringify(accepted)));
    expect(await updateImprovementProduct(1, 10, request)).toEqual(accepted);
    expect(mocks.postRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements/10/product",
      request
    );
  });
  it.each([400, 401, 403, 404, 409, 500])("製品変更の%sを型付きerrorに変換する", async (status) => {
    mocks.postRequest.mockResolvedValue(new Response("private detail", { status }));
    await expect(
      updateImprovementProduct(1, 10, { commandKey: "key", version: 1, productKey: "OPTIMUS_MAIN" })
    ).rejects.toMatchObject({ status, errorResponse: null });
  });
});

describe("改善課題の新規登録API", () => {
  const request = {
    commandKey: "a9bded76-2b43-4233-87dc-997a5c8303cb",
    improvementKey: "UI-ONE",
    kind: "BUG",
    title: "件名",
    detail: "現象",
    evidence: "根拠",
  };
  it("同じcommandと本文を既存POSTへ渡し、履歴を改変しない", async () => {
    const accepted = { improvementId: 40, projectId: 7, statusCode: "OPEN", version: 0 };
    mocks.postRequest.mockResolvedValue(new Response(JSON.stringify(accepted)));
    expect(await recordImprovement(7, request)).toEqual(accepted);
    expect(mocks.postRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/7/improvements",
      request
    );
    expect(mocks.getRequest).not.toHaveBeenCalled();
  });
  it.each([400, 401, 403, 404, 409, 500])("登録失敗%sをfeature例外として返す", async (status) => {
    mocks.postRequest.mockResolvedValue(new Response("not-json", { status }));
    await expect(recordImprovement(1, request)).rejects.toMatchObject({
      status,
      errorResponse: null,
    });
  });
});

describe("改善課題の根拠追記API", () => {
  const request = {
    commandKey: "31a6fd19-35e7-46c3-99e4-44be35d66184",
    version: 3,
    evidence: "追加分だけ",
  };
  it("追加分だけを専用POSTへ渡し同じ受理Responseを返す", async () => {
    const accepted = {
      improvementId: 10,
      projectId: 1,
      evidence: "初期\n\n追加分だけ",
      version: 4,
    };
    mocks.postRequest.mockResolvedValue(new Response(JSON.stringify(accepted)));
    expect(await appendImprovementEvidence(1, 10, request)).toEqual(accepted);
    expect(mocks.postRequest).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/projects/1/improvements/10/evidence",
      request
    );
  });
  it.each([400, 401, 403, 404, 409, 500])("追記の%sを型付きerrorにする", async (status) => {
    mocks.postRequest.mockResolvedValue(new Response("private detail", { status }));
    await expect(appendImprovementEvidence(1, 10, request)).rejects.toMatchObject({
      status,
      errorResponse: null,
    });
  });
});
