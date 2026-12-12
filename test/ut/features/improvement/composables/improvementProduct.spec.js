// @vitest-environment happy-dom
import { productCatalog } from "../../product/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";
import { ImprovementApiError } from "@/features/improvement/api/improvementApi";
const mocks = vi.hoisted(() => ({
  projects: vi.fn(),
  list: vi.fn(),
  update: vi.fn(),
  expire: vi.fn(),
}));
vi.mock("vue", async () => ({ ...(await vi.importActual("vue")), onMounted: () => undefined }));
vi.mock("vue-router", async () => ({
  ...(await vi.importActual("vue-router")),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/features/project/api/projectApi", async () => ({
  ...(await vi.importActual("@/features/project/api/projectApi")),
  default: { getProjects: mocks.projects },
}));
vi.mock("@/features/improvement/api/improvementApi", async () => ({
  ...(await vi.importActual("@/features/improvement/api/improvementApi")),
  getImprovements: mocks.list,
  updateImprovementProduct: mocks.update,
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expire }),
}));
const issue = {
  improvementId: 10,
  projectId: 1,
  improvementKey: "WMQ-ONE",
  title: "件名から製品を推測しない",
  kind: "FEATURE",
  detail: "現象",
  evidence: "根拠",
  statusCode: "OPEN",
  resolution: "",
  version: 1,
};
const page = (productKey = "UNASSIGNED", version = 1) => ({
  improvements: [{ ...issue, version }],
  nextBeforeId: null,
  statusUpdatableImprovementIds: [10],
  productUpdatableImprovementIds: [10],
  productKeysByImprovementId: { 10: productKey },
  productCatalog: productCatalog(),
});
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
};
let scope, user;
const open = async () => {
  scope = effectScope();
  const state = scope.run(useImprovementPage);
  await state.loadProjects();
  state.projectId.value = 1;
  await flushPromises();
  state.openDetail(state.page.value.improvements[0]);
  state.productEditor.open();
  return state;
};
const submission = (state, values = {}) => ({
  projectId: 1,
  improvementId: 10,
  version: state.selectedImprovement.value.version,
  editorKey: state.productEditor.key.value,
  productKey: "OPTIMUS_MAIN",
  ...values,
});
beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetAllMocks();
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
  });
  mocks.projects.mockResolvedValue(
    [1, 3].map((projectId) => ({
      projectId,
      name: "共有",
      projectKey: "SHARED",
      status: "ACTIVE",
      projectRole: "MEMBER",
    }))
  );
  mocks.list.mockResolvedValue(page());
  mocks.update.mockResolvedValue({ productKey: "OPTIMUS_MAIN", version: 2 });
  mocks.expire.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope?.stop());
describe("改善課題の対象製品と現在の編集期間", () => {
  it("製品検索に未対応の接続先では絞込を無効にし条件が無視された一覧を表示しない", async () => {
    mocks.list.mockResolvedValue({
      improvements: [issue],
      nextBeforeId: null,
      statusUpdatableImprovementIds: [10],
    });
    const state = await open();
    expect(state.canFilterProducts.value).toBe(false);
    state.productFilter.value = "OPTIMUS_MAIN";
    await flushPromises();
    expect(state.productFilter.value).toBe("__ALL_PRODUCTS__");
    expect(mocks.list).toHaveBeenLastCalledWith(1, undefined, undefined, undefined, 20, undefined);
    expect(state.getProductLabel(10)).toBe("未記録");
  });

  it("製品の競合を取り消して状態編集へ移っても最新確認を必要とする", async () => {
    const state = await open();
    mocks.update.mockRejectedValueOnce(new ImprovementApiError(409, null));
    await state.productEditor.save(submission(state));
    state.productEditor.cancel();
    state.statusEditor.open();
    expect(state.statusEditor.needsRefresh.value).toBe(true);
    mocks.list.mockResolvedValue(page("WORK_MANAGEMENT", 6));
    await state.statusEditor.refreshLatest();
    expect(state.selectedImprovement.value.version).toBe(6);
    expect(state.productEditor.needsRefresh.value).toBe(false);
    state.statusEditor.cancel();
    state.productEditor.open();
    expect(state.productEditor.needsRefresh.value).toBe(false);
  });

  it("競合再取得の遅い成功がProjectのABA後の新しい分類metadataを上書きしない", async () => {
    const state = await open();
    mocks.update.mockRejectedValueOnce(new ImprovementApiError(409, null));
    await state.productEditor.save(submission(state));
    const pending = deferred();
    mocks.list.mockReturnValueOnce(pending.promise);
    const refreshing = state.productEditor.refreshLatest();
    mocks.list.mockResolvedValue(page("WORK_MANAGEMENT", 6));
    state.projectId.value = 3;
    state.projectId.value = 1;
    await flushPromises();
    state.openDetail(state.page.value.improvements[0]);
    state.productEditor.open();
    const key = state.productEditor.key.value;
    pending.resolve(page("OPTIMUS_EDI", 2));
    await refreshing;
    expect(state.getProductLabel(10)).toBe("Work Management");
    expect(state.selectedImprovement.value.version).toBe(6);
    expect(state.productEditor.key.value).toBe(key);
    expect(state.productEditor.errorMessages.value).toEqual([]);
  });

  it("未分類をmetadataから表示し製品filterをAPIとcursorの所有に含める", async () => {
    const state = await open();
    expect(state.getProductLabel(10)).toBe("未分類");
    state.productFilter.value = "OPTIMUS_MAIN";
    await flushPromises();
    expect(mocks.list).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      "OPTIMUS_MAIN"
    );
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.productEditor.isOpen.value).toBe(false);
  });
  it("現在versionと製品だけを送り受理履歴を採用せず一覧を再取得する", async () => {
    const state = await open();
    mocks.list.mockResolvedValue(page("WORK_MANAGEMENT", 9));
    await state.productEditor.save(submission(state));
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(mocks.update.mock.calls[0]).toEqual([
      1,
      10,
      expect.objectContaining({
        productKey: "OPTIMUS_MAIN",
        version: 1,
        commandKey: expect.stringMatching(/^[a-f0-9-]{36}$/),
      }),
    ]);
    expect(state.getProductLabel(10)).toBe("Work Management");
    expect(state.page.value.improvements[0].version).toBe(9);
  });
  it("古いBackendと更新許可のないIDでは編集とAPIを開始しない", async () => {
    mocks.list.mockResolvedValue({
      improvements: [issue],
      nextBeforeId: null,
      statusUpdatableImprovementIds: [10],
    });
    const state = await open();
    expect(state.getProductLabel(10)).toBe("未記録");
    expect(state.productEditor.isOpen.value).toBe(false);
    await state.productEditor.save(submission(state));
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each(["UNKNOWN", "constructor", "toString", "__proto__", null])(
    "不正な製品%sを保存しない",
    async (productKey) => {
      const state = await open();
      await state.productEditor.save(submission(state, { productKey }));
      expect(mocks.update).not.toHaveBeenCalled();
    }
  );
  it("明示再試行だけで同じcommandと本文を使い変更した入力には新しいcommandを使う", async () => {
    const state = await open();
    mocks.update.mockRejectedValue(new TypeError("network"));
    await state.productEditor.save(submission(state));
    await state.productEditor.save(submission(state));
    expect(mocks.update.mock.calls[0][2]).toEqual(mocks.update.mock.calls[1][2]);
    await state.productEditor.save(submission(state, { productKey: "WORK_MANAGEMENT" }));
    expect(mocks.update.mock.calls[2][2].commandKey).not.toBe(
      mocks.update.mock.calls[0][2].commandKey
    );
  });
  it("待機中は二重保存・取消・詳細close・状態編集へ移動しない", async () => {
    const pending = deferred();
    mocks.update.mockReturnValue(pending.promise);
    const state = await open();
    const first = state.productEditor.save(submission(state));
    await state.productEditor.save(submission(state));
    state.productEditor.cancel();
    state.closeDetail();
    state.statusEditor.open();
    expect(mocks.update).toHaveBeenCalledOnce();
    expect(state.productEditor.isOpen.value).toBe(true);
    expect(state.statusEditor.isOpen.value).toBe(false);
    expect(state.selectedImprovement.value).not.toBeNull();
    pending.resolve({});
    await first;
  });
  it("409後は入力を保持し最新分類とversionを読んで明示的に再保存する", async () => {
    const state = await open();
    mocks.update.mockRejectedValueOnce(new ImprovementApiError(409, null));
    await state.productEditor.save(submission(state));
    expect(state.productEditor.needsRefresh.value).toBe(true);
    expect(state.productEditor.previousDraft.value).toEqual({ productKey: "OPTIMUS_MAIN" });
    await state.productEditor.save(submission(state));
    expect(mocks.update).toHaveBeenCalledOnce();
    mocks.list.mockResolvedValue(page("OPTIMUS_EDI", 5));
    await state.productEditor.refreshLatest();
    expect(state.selectedImprovement.value.version).toBe(5);
    expect(state.getProductLabel(10)).toBe("Optimus EDI");
    expect(state.productEditor.previousDraft.value).toEqual({ productKey: "OPTIMUS_MAIN" });
    await state.productEditor.save(submission(state));
    expect(mocks.update.mock.calls[1][2].version).toBe(5);
  });
  it.each([401, 403, 404])("保存の%sで旧表示を破棄し401だけSessionを失効する", async (status) => {
    const state = await open();
    mocks.update.mockRejectedValue(new ImprovementApiError(status, null));
    await state.productEditor.save(submission(state));
    expect(state.page.value).toBeNull();
    expect(mocks.expire).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  });
  it("ProjectのABA後に古い保存失敗を新しい編集へ反映しない", async () => {
    const pending = deferred();
    mocks.update.mockReturnValue(pending.promise);
    const state = await open();
    const first = state.productEditor.save(submission(state));
    state.projectId.value = 3;
    state.projectId.value = 1;
    await flushPromises();
    state.openDetail(state.page.value.improvements[0]);
    state.productEditor.open();
    const key = state.productEditor.key.value;
    pending.reject(new ImprovementApiError(401, null));
    await first;
    expect(mocks.expire).not.toHaveBeenCalled();
    expect(state.productEditor.key.value).toBe(key);
    expect(state.productEditor.errorMessages.value).toEqual([]);
  });
  it("編集を開き直した古い通知と画面破棄後の保存は拒否する", async () => {
    const state = await open();
    const old = submission(state);
    state.productEditor.cancel();
    state.productEditor.open();
    await state.productEditor.save(old);
    const current = submission(state);
    scope.stop();
    await state.productEditor.save(current);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
