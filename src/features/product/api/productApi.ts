import HttpClient from "@/shared/api/httpClient";
import { ApiError, ensureApiSuccess } from "@/shared/utils/apiError";
import type { ErrorResponse } from "@/shared/types/error";
import type {
  ProductCatalog,
  ProjectProduct,
  ProductCreateRequest,
  ProductUpdateRequest,
} from "@/features/product/types/product";
import { readProductCatalog } from "@/features/product/utils/product";

/** 製品設定のHTTP失敗。現在の認証・認可とversion競合を区別する。 */
export class ProductApiError extends ApiError {
  constructor(status: number, response: ErrorResponse | null) {
    super("ProductApiError", "製品マスターAPI", status, response);
  }
}

/**
 * Sessionで参照できるProjectの現在の製品マスターを取得する。
 * @returns 有効/無効を含む一覧と現在の管理可否
 * @throws ProductApiError HTTP失敗。応答不正ではError
 */
export const getProjectProducts = async (projectId: number): Promise<ProductCatalog> => {
  const response = await HttpClient.getRequest(`/api/v1/projects/${projectId}/products`);
  await ensureApiSuccess(response, (status, body) => new ProductApiError(status, body));
  const catalog = readProductCatalog(await response.json(), projectId);
  if (!catalog) throw new Error("Invalid product catalog response");
  return catalog;
};

/** 管理者が製品を登録する。共通CSRFを使用し、再送では同じcommandと本文を渡す。 */
export const createProjectProduct = async (
  projectId: number,
  request: ProductCreateRequest
): Promise<ProjectProduct> => {
  const response = await HttpClient.postRequest(`/api/v1/projects/${projectId}/products`, request);
  await ensureApiSuccess(response, (status, body) => new ProductApiError(status, body));
  return (await response.json()) as ProjectProduct;
};

/** 管理者が現在versionで表示名・有効状態を変更する。受理後は一覧を再取得する。 */
export const updateProjectProduct = async (
  projectId: number,
  productKey: string,
  request: ProductUpdateRequest
): Promise<ProjectProduct> => {
  const response = await HttpClient.putRequest(
    `/api/v1/projects/${projectId}/products/${encodeURIComponent(productKey)}`,
    request
  );
  await ensureApiSuccess(response, (status, body) => new ProductApiError(status, body));
  return (await response.json()) as ProjectProduct;
};
