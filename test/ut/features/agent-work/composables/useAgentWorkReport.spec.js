// @vitest-environment happy-dom
import { effectScope, nextTick, reactive } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAgentWorkReport } from "@/features/agent-work/composables/useAgentWorkReport";
import { AgentWorkApiError } from "@/features/agent-work/api/agentWorkApi";
const mocks = vi.hoisted(() => ({
  getReport: vi.fn(),
  expireSession: vi.fn(),
  mounted: [],
  user: null,
}));
vi.mock("vue", async () => ({
  ...(await vi.importActual("vue")),
  onMounted: (callback) => mocks.mounted.push(callback),
}));
vi.mock("@/features/auth/stores/user", () => ({ useUserStore: () => mocks.user }));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));
vi.mock("@/features/agent-work/api/agentWorkApi", async () => ({
  ...(await vi.importActual("@/features/agent-work/api/agentWorkApi")),
  getAgentWorkReport: mocks.getReport,
}));
const payload = { products: [], progressMeasurements: [], recordCount: 0 };
const pending = () => {
  let resolve;
  const promise = new Promise((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
};
let scope;
const setup = () => {
  scope = effectScope();
  return scope.run(useAgentWorkReport);
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.mounted = [];
  mocks.user = reactive({
    accountId: 1,
    readable: true,
    hasPermission() {
      return this.readable;
    },
  });
  mocks.getReport.mockResolvedValue(payload);
  mocks.expireSession.mockImplementation(async (cleanup) => {
    cleanup();
    mocks.user.accountId = null;
  });
});
afterEach(() => scope?.stop());
describe("開始日別の本人作業レポート", () => {
  it("初回と明示操作で同じ期間の重複Requestを送らない", async () => {
    const response = pending();
    mocks.getReport.mockReturnValue(response.promise);
    const state = setup();
    mocks.mounted.forEach((callback) => callback());
    await state.load();
    expect(mocks.getReport).toHaveBeenCalledOnce();
    response.resolve(payload);
    await nextTick();
    await nextTick();
    expect(state.report.value).toEqual(payload);
  });
  it("参照権限なしと不正な期間ではAPIを呼ばない", async () => {
    const state = setup();
    mocks.user.readable = false;
    await state.load();
    expect(mocks.getReport).not.toHaveBeenCalled();
    mocks.user.readable = true;
    await nextTick();
    mocks.getReport.mockClear();
    state.dateFrom.value = "2026-01-01";
    state.dateTo.value = "2026-12-12";
    await state.load();
    expect(mocks.getReport).not.toHaveBeenCalled();
    expect(state.errorMessages.value.length).toBe(1);
  });
  it("期間変更後の遅い応答を破棄し入力後の明示取得だけを反映する", async () => {
    const response = pending();
    mocks.getReport.mockReturnValueOnce(response.promise);
    const state = setup();
    const old = state.load();
    state.dateFrom.value = "2026-12-10";
    state.dateTo.value = "2026-12-12";
    expect(mocks.getReport).toHaveBeenCalledOnce();
    await state.load();
    response.resolve({ products: [{ productName: "古い表示" }] });
    await old;
    expect(state.report.value).toEqual(payload);
    expect(mocks.getReport).toHaveBeenLastCalledWith("2026-12-10", "2026-12-12");
  });
  it("別利用者への切替前の応答で旧データを復元しない", async () => {
    const response = pending();
    mocks.getReport.mockReturnValueOnce(response.promise);
    const state = setup();
    const old = state.load();
    mocks.user.accountId = 2;
    await nextTick();
    response.resolve({ products: [{ productName: "他人" }] });
    await old;
    expect(state.report.value).toEqual(payload);
  });
  it("破棄後の遅い応答とfocus操作を採用しない", async () => {
    const response = pending();
    mocks.getReport.mockReturnValue(response.promise);
    const state = setup();
    mocks.mounted.forEach((callback) => callback());
    scope.stop();
    response.resolve(payload);
    await nextTick();
    await nextTick();
    window.dispatchEvent(new Event("focus"));
    expect(state.report.value).toBeNull();
    expect(mocks.getReport).toHaveBeenCalledOnce();
  });
  it("401で入力済み表示と本人Sessionを破棄する", async () => {
    mocks.getReport.mockRejectedValue(new AgentWorkApiError(401, null));
    const state = setup();
    await state.load();
    expect(mocks.expireSession).toHaveBeenCalledOnce();
    expect(state.report.value).toBeNull();
  });
  it.each([403, 404])("%sでは旧表示を保持せず参照不可を案内する", async (status) => {
    const state = setup();
    await state.load();
    mocks.getReport.mockRejectedValue(new AgentWorkApiError(status, null));
    await state.load();
    expect(state.report.value).toBeNull();
    expect(state.errorMessages.value.length).toBe(1);
  });
  it("同じ期間の通信失敗は直前の報告を維持する", async () => {
    const state = setup();
    await state.load();
    mocks.getReport.mockRejectedValue(new Error("network"));
    await state.load();
    expect(state.report.value).toEqual(payload);
    expect(state.errorMessages.value.length).toBe(1);
  });
});
