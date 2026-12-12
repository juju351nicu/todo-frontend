import type { ProductCatalog, ProjectProduct } from "@/features/product/types/product";

/** 分類解除のAPI予約値。製品マスターの一行ではない。 */
export const UNASSIGNED_PRODUCT = "UNASSIGNED";
/** UIの全製品。製品コードとして使えない形式にして実データと区別する。 */
export const ALL_PRODUCTS_FILTER = "__ALL_PRODUCTS__";
/** Backendの表示名上限。 */
export const PRODUCT_NAME_MAX = 120;
/** BackendのProject内製品コード上限。 */
export const PRODUCT_KEY_MAX = 64;
/** 一つのProjectで管理できる有効・無効の合計上限。 */
export const PRODUCT_CATALOG_MAX = 500;

/** 外部応答の識別子とコード形式を検査する。個別の製品コードは列挙しない。 */
export const isProductKey = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Z][A-Z0-9_-]{0,63}$/.test(value);

/**
 * DBマスターの応答を検証する。欠落・未知の形式を空マスターへ補完しない。
 * @returns 正常なマスター。不正/旧Backendではundefined
 */
export const readProductCatalog = (
  value: unknown,
  projectId: number
): ProductCatalog | undefined => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("products" in value) ||
    !("canManage" in value)
  )
    return undefined;
  if (
    !Array.isArray(value.products) ||
    typeof value.canManage !== "boolean" ||
    value.products.length > PRODUCT_CATALOG_MAX
  )
    return undefined;
  const products: ProjectProduct[] = [];
  const keys = new Set<string>();
  for (const raw of value.products as unknown[]) {
    if (typeof raw !== "object" || raw === null) return undefined;
    const product = raw as Record<string, unknown>;
    if (
      product.projectId !== projectId ||
      !isProductKey(product.productKey) ||
      product.productKey === UNASSIGNED_PRODUCT ||
      keys.has(product.productKey) ||
      typeof product.displayName !== "string" ||
      !product.displayName.trim() ||
      product.displayName.length > PRODUCT_NAME_MAX ||
      typeof product.active !== "boolean" ||
      typeof product.version !== "number" ||
      !Number.isSafeInteger(product.version) ||
      product.version < 0 ||
      typeof product.updatedAt !== "string"
    )
      return undefined;
    keys.add(product.productKey);
    products.push({
      projectId,
      productKey: product.productKey,
      displayName: product.displayName,
      active: product.active,
      version: product.version,
      updatedAt: product.updatedAt,
    });
  }
  return { products, canManage: value.canManage };
};

/** 未登録のコードは文字列として表示し、製品名を推測しない。無効な既存製品も名前を保持する。 */
export const productLabel = (
  key: string | undefined,
  products: readonly ProjectProduct[] = []
): string => {
  if (key === undefined) return "未記録";
  if (key === UNASSIGNED_PRODUCT) return "未分類";
  const product = products.find((item) => item.productKey === key);
  return product
    ? `${product.displayName}${product.active ? "" : "（無効）"}`
    : `製品コード: ${key}`;
};

/** 分類先は有効製品か現在の分類だけを許可し、無効な製品への新しい割当を防ぐ。 */
export const canAssignProduct = (
  key: string,
  products: readonly ProjectProduct[],
  currentKey?: string
): boolean =>
  key === UNASSIGNED_PRODUCT ||
  products.some((product) => product.productKey === key && (product.active || key === currentKey));
