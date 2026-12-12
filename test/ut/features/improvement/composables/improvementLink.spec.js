// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";

const mocks = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getImprovements: vi.fn(),
  mounted: [],
  push: vi.fn(),
  expireSession: vi.fn(),
}));
vi.mock("vue", async () => ({
  ...(await vi.importActual("vue")),
  onMounted: (callback) => mocks.mounted.push(callback),
}));
vi.mock("vue-router", async () => ({
  ...(await vi.importActual("vue-router")),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/features/project/api/projectApi", () => ({
  default: { getProjects: mocks.getProjects },
}));
vi.mock("@/features/improvement/api/improvementApi", async () => ({
  ...(await vi.importActual("@/features/improvement/api/improvementApi")),
  getImprovements: mocks.getImprovements,
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));
const project = { projectId: 1, projectKey: "TEST", name: "Test", status: "ACTIVE" };
const issue = {
  projectId: 1,
  improvementId: 10,
  improvementKey: "WMQ-ONE",
  statusCode: "RESOLVED",
  kind: "BUG",
  version: 1,
  title: "One",
  detail: "body",
  evidence: "proof",
  resolution: "done",
};
const target = () => ({ kind: "target", projectId: 1, improvementKey: "WMQ-ONE" });
const deferred = () => {
  let resolve;
  const promise = new Promise((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
};
let scope, request, state, user;
const mount = async (initial = target()) => {
  request = ref(initial);
  scope = effectScope();
  state = scope.run(() => useImprovementPage(() => request.value));
  void mocks.mounted[0]();
  await flushPromises();
  return state;
};
beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetAllMocks();
  mocks.mounted = [];
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "Test",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "PROJECT_READ"],
  });
  mocks.getProjects.mockResolvedValue([project]);
  mocks.getImprovements.mockResolvedValue({ improvements: [issue], nextBeforeId: null });
});
afterEach(() => scope?.stop());
describe("直接リンクから現在の改善課題を開く", () => {
  it("参照可能Projectを確認し、全状態の完全一致検索で解決済みの詳細を開く", async () => {
    await mount();
    expect(mocks.getImprovements).toHaveBeenCalledExactlyOnceWith(
      1,
      undefined,
      "WMQ-ONE",
      undefined,
      20,
      undefined
    );
    expect(state.selectedImprovement.value).toEqual(issue);
    expect(state.keyFilter.value).toBe("WMQ-ONE");
  });
  it("通常の入口はProjectを自動選択しない", async () => {
    await mount({ kind: "none" });
    expect(state.projectId.value).toBeUndefined();
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("不正なURLは固定案内を表示し、課題APIを呼ばない", async () => {
    await mount({ kind: "invalid" });
    expect(state.errorMessages.value.join()).toContain("リンク");
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("候補にないProjectへ課題APIを送らない", async () => {
    await mount({ ...target(), projectId: 999 });
    expect(state.errorMessages.value.length).toBe(1);
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("見つからないキーを別の課題へ置換しない", async () => {
    mocks.getImprovements.mockResolvedValue({ improvements: [], nextBeforeId: null });
    await mount();
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.errorMessages.value.join()).toContain("見つかりません");
  });
  it("遅い旧リンクの応答で新しい課題を開かない", async () => {
    const old = deferred();
    mocks.getImprovements.mockReturnValueOnce(old.promise);
    await mount();
    mocks.getImprovements.mockResolvedValue({
      improvements: [{ ...issue, improvementId: 11, improvementKey: "WMQ-TWO" }],
      nextBeforeId: null,
    });
    request.value = { ...target(), improvementKey: "WMQ-TWO" };
    await flushPromises();
    old.resolve({ improvements: [issue], nextBeforeId: null });
    await flushPromises();
    expect(state.selectedImprovement.value?.improvementKey).toBe("WMQ-TWO");
  });
  it("識別子が同じquery通知では再取得・再開をしない", async () => {
    await mount();
    state.closeDetail();
    request.value = target();
    await flushPromises();
    expect(mocks.getImprovements).toHaveBeenCalledTimes(1);
    expect(state.selectedImprovement.value).toBeNull();
  });
  it.each([{ kind: "none" }, { kind: "invalid" }])(
    "URL解除/不正化で保留した詳細を開かない %j",
    async (next) => {
      const old = deferred();
      mocks.getImprovements.mockReturnValueOnce(old.promise);
      await mount();
      request.value = next;
      old.resolve({ improvements: [issue], nextBeforeId: null });
      await flushPromises();
      expect(state.page.value).toBeNull();
      expect(state.selectedImprovement.value).toBeNull();
      expect(state.projectId.value).toBeUndefined();
    }
  );
  it("候補取得中にリンクが変わったら、古い初期表示を再開しない", async () => {
    const old = deferred();
    mocks.getProjects.mockReturnValueOnce(old.promise);
    await mount();
    mocks.getImprovements.mockResolvedValue({
      improvements: [{ ...issue, improvementKey: "WMQ-TWO" }],
      nextBeforeId: null,
    });
    request.value = { ...target(), improvementKey: "WMQ-TWO" };
    await flushPromises();
    old.resolve([project]);
    await flushPromises();
    expect(mocks.getImprovements).toHaveBeenCalledTimes(1);
    expect(state.selectedImprovement.value?.improvementKey).toBe("WMQ-TWO");
  });
  it("手動Project変更を旧リンクの応答で戻さない", async () => {
    mocks.getProjects.mockResolvedValue([project, { ...project, projectId: 3 }]);
    const old = deferred();
    mocks.getImprovements.mockReturnValueOnce(old.promise);
    await mount();
    mocks.getImprovements.mockResolvedValue({ improvements: [], nextBeforeId: null });
    state.projectId.value = 3;
    await flushPromises();
    old.resolve({ improvements: [issue], nextBeforeId: null });
    await flushPromises();
    expect(state.projectId.value).toBe(3);
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.page.value.improvements).toEqual([]);
  });
  it("archive済みでも参照可能なProjectの解決済み課題を開く", async () => {
    mocks.getProjects.mockResolvedValue([{ ...project, status: "ARCHIVED" }]);
    await mount();
    expect(state.selectedImprovement.value).toEqual(issue);
    expect(state.statusEditor.canOpen.value).toBe(false);
  });
  it.each(["dispose", "permission"])("取得中の%sで詳細を復元しない", async (change) => {
    const old = deferred();
    mocks.getImprovements.mockReturnValueOnce(old.promise);
    await mount();
    if (change === "dispose") scope.stop();
    else user.clearSession();
    old.resolve({ improvements: [issue], nextBeforeId: null });
    await flushPromises();
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.page.value).toBeNull();
  });
});
