import type { ImprovementPage, ImprovementStatus } from "@/features/improvement/types/improvement";
import HttpClient from "@/shared/api/httpClient";
import type { ErrorResponse } from "@/shared/types/error";
import { ApiError, ensureApiSuccess } from "@/shared/utils/apiError";

/** 改善課題参照のHTTPエラー。表示へBackendの生本文を渡さない。 */
export class ImprovementApiError extends ApiError {
  constructor(status: number, response: ErrorResponse | null) {
    super("ImprovementApiError", "改善課題API", status, response);
  }
}

/**
 * Sessionで参照可能なProjectの改善課題をID降順で取得する。書込は行わない。
 * @param status 対応状態。undefinedは全状態
 * @param improvementKey 完全一致のキー。undefinedは条件なし
 * @param beforeId 次ページの排他的cursor。undefinedは先頭
 * @param limit 1～100件
 * @throws ImprovementApiError 未認証・権限不足・参照不可・入力不正等のHTTP失敗
 */
export const getImprovements = async (
  projectId: number,
  status: ImprovementStatus | undefined,
  improvementKey: string | undefined,
  beforeId: number | undefined,
  limit: number
): Promise<ImprovementPage> => {
  const query = new URLSearchParams({ limit: String(limit) });
  if (status !== undefined) query.set("statusCode", status);
  if (improvementKey !== undefined) query.set("improvementKey", improvementKey);
  if (beforeId !== undefined) query.set("beforeId", String(beforeId));
  const response = await HttpClient.getRequest(
    `/api/v1/projects/${projectId}/improvements?${query}`
  );
  await ensureApiSuccess(response, (status, body) => new ImprovementApiError(status, body));
  const payload = (await response.json()) as ImprovementPage;
  return {
    ...payload,
    improvements: payload.improvements ?? [],
    nextBeforeId: payload.nextBeforeId ?? null,
  };
};
