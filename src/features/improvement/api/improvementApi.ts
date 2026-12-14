import { readProductCatalog } from "@/features/product/utils/product";
import type {
  Improvement,
  ImprovementPage,
  ImprovementStatus,
  ImprovementStatusRequest,
  ImprovementEvidenceRequest,
  ImprovementProductKey,
  ImprovementProductRequest,
  ImprovementProductResponse,
  ImprovementRecordRequest,
} from "@/features/improvement/types/improvement";
import HttpClient from "@/shared/api/httpClient";
import type { ErrorResponse } from "@/shared/types/error";
import { ApiError, ensureApiSuccess } from "@/shared/utils/apiError";
import { IMPROVEMENT_KEYWORD_MAX_LENGTH } from "@/features/improvement/utils/improvement";

/** 検索語が適用されていない応答を、検索結果として表示しないための契約エラー。 */
export class ImprovementKeywordFilterError extends Error {
  constructor() {
    super("The improvement keyword filter was not confirmed");
    this.name = "ImprovementKeywordFilterError";
  }
}

/** 改善課題APIのHTTPエラー。表示へBackendの生本文を渡さない。 */
export class ImprovementApiError extends ApiError {
  constructor(status: number, response: ErrorResponse | null) {
    super("ImprovementApiError", "改善課題API", status, response);
  }
}

/**
 * 担当・日程未定の改善課題を記録する。Session/CSRFと同一commandの再送を使う。
 * @returns 最初の受理時点の課題。現在の内容・製品・操作可否は一覧から再取得する
 * @throws ImprovementApiError 入力不正・権限不足・archive・同じキーの競合等のHTTP失敗
 */
export const recordImprovement = async (
  projectId: number,
  request: ImprovementRecordRequest
): Promise<Improvement> => {
  const response = await HttpClient.postRequest(
    `/api/v1/projects/${projectId}/improvements`,
    request
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  return (await response.json()) as Improvement;
};

/**
 * Sessionで参照可能なProjectの改善課題をID降順で取得する。書込は行わない。
 * @param status 対応状態。undefinedは全状態
 * @param improvementKey 完全一致のキー。undefinedは条件なし
 * @param beforeId 次ページの排他的cursor。undefinedは先頭
 * @param limit 1～100件
 * @param productKey 対象製品。UNASSIGNEDは未分類、undefinedはすべて
 * @param keyword キー・件名・現象・根拠・対応結果の部分一致検索語。空白は条件なし
 * @throws ImprovementApiError 未認証・権限不足・参照不可・入力不正等のHTTP失敗
 */
export const getImprovements = async (
  projectId: number,
  status: ImprovementStatus | undefined,
  improvementKey: string | undefined,
  beforeId: number | undefined,
  limit: number,
  productKey?: ImprovementProductKey,
  keyword?: string
): Promise<ImprovementPage> => {
  const normalizedKeyword = keyword?.trim() || undefined;
  if (normalizedKeyword !== undefined && normalizedKeyword.length > IMPROVEMENT_KEYWORD_MAX_LENGTH)
    throw new RangeError("Improvement keyword exceeds limit");
  const query = new URLSearchParams({ limit: String(limit) });
  if (status !== undefined) query.set("statusCode", status);
  if (improvementKey !== undefined) query.set("improvementKey", improvementKey);
  if (productKey !== undefined) query.set("productKey", productKey);
  if (beforeId !== undefined) query.set("beforeId", String(beforeId));
  if (normalizedKeyword !== undefined) query.set("keyword", normalizedKeyword);
  const response = await HttpClient.getRequest(
    `/api/v1/projects/${projectId}/improvements?${query}`
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  const payload = (await response.json()) as ImprovementPage;
  if (normalizedKeyword !== undefined && payload.keywordFilter !== normalizedKeyword)
    throw new ImprovementKeywordFilterError();
  const improvements = payload.improvements ?? [];
  const productMetadata = payload.productKeysByImprovementId;
  const hasProductMetadata =
    typeof productMetadata === "object" &&
    productMetadata !== null &&
    !Array.isArray(productMetadata);
  return {
    ...payload,
    improvements,
    productCatalog: readProductCatalog(payload.productCatalog, projectId),
    nextBeforeId: payload.nextBeforeId ?? null,
    productKeysByImprovementId: hasProductMetadata
      ? Object.fromEntries(
          improvements.flatMap((improvement) => {
            const code = productMetadata[improvement.improvementId];
            return typeof code === "string" ? [[improvement.improvementId, code]] : [];
          })
        )
      : undefined,
    productUpdatableImprovementIds:
      hasProductMetadata && Array.isArray(payload.productUpdatableImprovementIds)
        ? payload.productUpdatableImprovementIds.filter(
            (identifier) =>
              Number.isSafeInteger(identifier) &&
              identifier > 0 &&
              improvements.some((improvement) => improvement.improvementId === identifier)
          )
        : [],
    statusUpdatableImprovementIds: Array.isArray(payload.statusUpdatableImprovementIds)
      ? payload.statusUpdatableImprovementIds.filter(
          (identifier) =>
            Number.isSafeInteger(identifier) &&
            identifier > 0 &&
            improvements.some((improvement) => improvement.improvementId === identifier)
        )
      : [],
  };
};

/**
 * 報告者または管理者が、現在versionを指定して対応状態を変更する。
 * @returns 受理時点のResponse。現在の状態は一覧から再取得する
 * @throws ImprovementApiError 認可・入力・version競合等のHTTP失敗
 */
export const updateImprovementStatus = async (
  projectId: number,
  improvementId: number,
  request: ImprovementStatusRequest
): Promise<Improvement> => {
  const response = await HttpClient.postRequest(
    `/api/v1/projects/${projectId}/improvements/${improvementId}/status`,
    request
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  return (await response.json()) as Improvement;
};

/**
 * 報告者・管理者が対象製品だけを変更する。現在の分類は受理後の一覧再取得で確認する。
 * @throws ImprovementApiError 認可・入力・version競合等のHTTP失敗
 */
export const updateImprovementProduct = async (
  projectId: number,
  improvementId: number,
  request: ImprovementProductRequest
): Promise<ImprovementProductResponse> => {
  const response = await HttpClient.postRequest(
    `/api/v1/projects/${projectId}/improvements/${improvementId}/product`,
    request
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  return (await response.json()) as ImprovementProductResponse;
};

/** 追加分だけを送って根拠を追記する。受理履歴を現在状態へ上書きしない。 */
export const appendImprovementEvidence = async (
  projectId: number,
  improvementId: number,
  request: ImprovementEvidenceRequest
): Promise<Improvement> => {
  const response = await HttpClient.postRequest(
    `/api/v1/projects/${projectId}/improvements/${improvementId}/evidence`,
    request
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  return (await response.json()) as Improvement;
};
