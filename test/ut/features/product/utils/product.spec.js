import { describe, expect, it } from "vitest";
import {
  canAssignProduct,
  isProductKey,
  productLabel,
  readProductCatalog,
  ALL_PRODUCTS_FILTER,
} from "@/features/product/utils/product";
import { productCatalog } from "../fixtures";

describe("DBの製品マスター", () => {
  it("未列挙の製品とALLという製品コードを扱いUIの全件選択と混同しない", () => {
    const catalog = productCatalog();
    catalog.products.push({
      ...catalog.products[0],
      productKey: "ALL",
      displayName: "追加した製品",
    });
    expect(readProductCatalog(catalog, 1)).toEqual(catalog);
    expect(ALL_PRODUCTS_FILTER).not.toBe("ALL");
    expect(isProductKey("NEW_PRODUCT_2027")).toBe(true);
    expect(productLabel("ALL", catalog.products)).toBe("追加した製品");
    expect(canAssignProduct("ALL", catalog.products)).toBe(true);
    expect(canAssignProduct("NOT_REGISTERED", catalog.products)).toBe(false);
  });
  it("無効でも既存分類の名前と検索を保ち新しい分類先から外す", () => {
    const products = productCatalog().products;
    products[0].active = false;
    expect(productLabel(products[0].productKey, products)).toBe("Work Management（無効）");
    expect(canAssignProduct(products[0].productKey, products)).toBe(false);
    expect(canAssignProduct(products[0].productKey, products, products[0].productKey)).toBe(true);
    expect(canAssignProduct("UNASSIGNED", products)).toBe(true);
  });
  it("取得失敗・別Project・重複・不正な有効状態を空マスターへ変換しない", () => {
    for (const value of [
      null,
      {},
      { products: [], canManage: "true" },
      { products: null, canManage: true },
      productCatalog(2),
    ])
      expect(readProductCatalog(value, 1)).toBeUndefined();
    for (const patch of [
      { active: "false" },
      { productKey: "__proto__" },
      { productKey: "UNASSIGNED" },
      { version: -1 },
      { version: "0" },
      { displayName: " " },
    ]) {
      const catalog = productCatalog();
      catalog.products[0] = { ...catalog.products[0], ...patch };
      expect(readProductCatalog(catalog, 1)).toBeUndefined();
    }
    const duplicate = productCatalog();
    duplicate.products.push(duplicate.products[0]);
    expect(readProductCatalog(duplicate, 1)).toBeUndefined();
    expect(readProductCatalog({ products: [], canManage: false }, 1)).toEqual({
      products: [],
      canManage: false,
    });
  });
});
