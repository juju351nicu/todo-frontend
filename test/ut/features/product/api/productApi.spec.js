import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getProjectProducts,
  createProjectProduct,
  updateProjectProduct,
} from "@/features/product/api/productApi";
import { productCatalog } from "../fixtures";
const mocks = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  putRequest: vi.fn(),
}));
vi.mock("@/shared/api/httpClient", () => ({ default: mocks }));
beforeEach(() => vi.resetAllMocks());
describe("製品マスターのHTTP契約", () => {
  it("現在のProjectのマスターをGETし別Projectの応答は拒否する", async () => {
    mocks.getRequest.mockResolvedValueOnce(Response.json(productCatalog()));
    expect(await getProjectProducts(1)).toEqual(productCatalog());
    expect(mocks.getRequest).toHaveBeenCalledWith("/api/v1/projects/1/products");
    mocks.getRequest.mockResolvedValueOnce(Response.json(productCatalog(3)));
    await expect(getProjectProducts(1)).rejects.toThrow();
  });
  it("登録はPOST、変更はPUTで同じcommandとversionを渡す", async () => {
    const create = {
      commandKey: "same-key",
      productKey: "NEW_PRODUCT",
      displayName: "新製品",
      active: true,
    };
    mocks.postRequest.mockResolvedValueOnce(Response.json({ version: 0 }));
    await createProjectProduct(1, create);
    expect(mocks.postRequest).toHaveBeenCalledWith("/api/v1/projects/1/products", create);
    const update = { commandKey: "other-key", version: 3, displayName: "変更後", active: false };
    mocks.putRequest.mockResolvedValueOnce(Response.json({ version: 4 }));
    await updateProjectProduct(1, "NEW_PRODUCT", update);
    expect(mocks.putRequest).toHaveBeenCalledWith(
      "/api/v1/projects/1/products/NEW_PRODUCT",
      update
    );
  });
  it.each([400, 401, 403, 404, 409, 500])(
    "HTTP%sを型付きerrorとし生の本文を表示へ渡さない",
    async (status) => {
      mocks.getRequest.mockResolvedValueOnce(new Response("private detail", { status }));
      await expect(getProjectProducts(1)).rejects.toMatchObject({ status, errorResponse: null });
    }
  );
});
