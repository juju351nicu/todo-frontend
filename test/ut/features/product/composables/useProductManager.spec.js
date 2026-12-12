// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useProductManager } from "@/features/product/composables/useProductManager";
import { ProductApiError } from "@/features/product/api/productApi";
import { productCatalog } from "../fixtures";
const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("@/features/product/api/productApi", async () => ({
  ...(await vi.importActual("@/features/product/api/productApi")),
  getProjectProducts: mocks.list,
  createProjectProduct: mocks.create,
  updateProjectProduct: mocks.update,
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expire }),
}));
let scope, user, project;
const setup = () => scope.run(() => useProductManager(() => project.value, vi.fn()));
const fill = (state) => {
  state.productKey.value = "NEW_PRODUCT";
  state.displayName.value = "追加した製品";
  state.active.value = true;
};
const deferred = () => {
  let resolve;
  const promise = new Promise((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
};
beforeEach(() => {
  vi.clearAllMocks();
  setActivePinia(createPinia());
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "本人",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "TASK_UPDATE"],
  });
  project = ref(1);
  scope = effectScope();
  mocks.list.mockResolvedValue(productCatalog());
  mocks.create.mockResolvedValue({});
  mocks.update.mockResolvedValue({});
  mocks.expire.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope.stop());
describe("製品管理の保存と現在の所有範囲", () => {
  it("保存は現在のProjectへ送り受理後に現在のマスターを取得する", async () => {
    const state = setup();
    await state.open();
    fill(state);
    await state.save();
    expect(mocks.create).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        productKey: "NEW_PRODUCT",
        displayName: "追加した製品",
        active: true,
        commandKey: expect.any(String),
      })
    );
    expect(mocks.list).toHaveBeenCalledTimes(2);
    expect(state.productKey.value).toBe("");
  });
  it("応答を失った同じ入力の明示再送ではcommandを保ち二重送信を拒否する", async () => {
    const state = setup();
    await state.open();
    fill(state);
    mocks.create.mockRejectedValueOnce(new Error("response lost"));
    await state.save();
    const first = mocks.create.mock.calls[0][1];
    const pending = deferred();
    mocks.create.mockReturnValueOnce(pending.promise);
    const saving = state.save();
    await state.save();
    expect(mocks.create).toHaveBeenCalledTimes(2);
    expect(mocks.create.mock.calls[1][1]).toEqual(first);
    state.close();
    expect(state.isOpen.value).toBe(true);
    pending.resolve({});
    await saving;
  });
  it("別Projectの遅いマスター応答と保存応答を現在画面へ反映しない", async () => {
    const state = setup();
    const pending = deferred();
    mocks.list.mockReturnValueOnce(pending.promise);
    const opening = state.open();
    project.value = 3;
    pending.resolve(productCatalog());
    await opening;
    expect(state.catalog.value).toBeNull();
    expect(state.isOpen.value).toBe(false);
  });
  it("競合では入力を保ち最新versionを自動採用せず明示的な選び直しを要求する", async () => {
    const state = setup();
    await state.open();
    state.edit(state.catalog.value.products[0]);
    state.displayName.value = "入力を保持";
    mocks.update.mockRejectedValueOnce(new ProductApiError(409, null));
    await state.save();
    expect(state.needsRefresh.value).toBe(true);
    expect(state.displayName.value).toBe("入力を保持");
    const latest = productCatalog();
    latest.products[0].version = 4;
    mocks.list.mockResolvedValue(latest);
    await state.load();
    await state.save();
    expect(mocks.update).toHaveBeenCalledTimes(1);
    state.edit(state.catalog.value.products[0]);
    state.restore();
    await state.save();
    expect(mocks.update).toHaveBeenLastCalledWith(
      1,
      "WORK_MANAGEMENT",
      expect.objectContaining({ version: 4, displayName: "入力を保持" })
    );
  });
  it("現在の管理可否がない場合や対象コードが変わった場合は保存しない", async () => {
    const state = setup();
    mocks.list.mockResolvedValueOnce(productCatalog(1, false));
    await state.open();
    fill(state);
    await state.save();
    expect(mocks.create).not.toHaveBeenCalled();
    mocks.list.mockResolvedValue(productCatalog());
    await state.load();
    state.edit(state.catalog.value.products[0]);
    state.productKey.value = "WORK_TOOLS";
    await state.save();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each([401, 403, 404])(
    "保存の%sで旧マスターを破棄し401だけSessionを失効する",
    async (status) => {
      const state = setup();
      await state.open();
      fill(state);
      mocks.create.mockRejectedValueOnce(new ProductApiError(status, null));
      await state.save();
      expect(state.catalog.value).toBeNull();
      expect(state.isOpen.value).toBe(false);
      expect(mocks.expire).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
    }
  );
});
