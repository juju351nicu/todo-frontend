import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementDraftStore } from "@/features/improvement/stores/improvementDraft";
import { useAgentWorkImprovementDraft } from "@/features/agent-work/composables/useAgentWorkImprovementDraft";
const mocks = vi.hoisted(() => ({ push: vi.fn(), failure: vi.fn() }));
vi.mock("vue-router", async () => ({
  ...(await vi.importActual("vue-router")),
  useRouter: () => ({ push: mocks.push }),
  isNavigationFailure: mocks.failure,
}));
const source = { sessionId: "source", projectId: 1, taskId: 1125 };
const record = {
  sessionId: "source",
  recordId: 936,
  summary: "記録",
  verification: "根拠",
  artifacts: "資料",
};
const pending = () => {
  let resolve, reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
};
let scope, user, selected;
const setup = () => {
  scope = effectScope();
  selected = ref(source);
  return scope.run(() => useAgentWorkImprovementDraft(selected));
};
beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetAllMocks();
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "TASK_CREATE", "PROJECT_READ"],
  });
  mocks.push.mockResolvedValue(undefined);
  mocks.failure.mockReturnValue(false);
});
afterEach(() => scope?.stop());
describe("AI作業から改善課題へ入力を渡す", () => {
  it("URLは識別子だけで、出所本文を登録先未設定の下書きへ保持する", async () => {
    const state = setup();
    await state.open(record);
    const route = mocks.push.mock.calls[0][0];
    expect(route.name).toBe("Improvements");
    expect(Object.keys(route.query)).toEqual(["improvementDraft"]);
    expect(route).not.toHaveProperty("params");
    expect(JSON.stringify(route)).not.toContain(record.summary);
    expect(useImprovementDraftStore().peekDraft(route.query.improvementDraft).detail).toContain(
      "AI作業の記録: #936"
    );
  });
  it("別記録・出所なしでは遷移しない", async () => {
    const state = setup();
    await state.open({ ...record, sessionId: "other" });
    selected.value = null;
    await state.open(record);
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it.each(["TASK_READ", "TASK_CREATE", "PROJECT_READ"])(
    "%sがなければ引き継がない",
    async (permission) => {
      user.permissionCodes = user.permissionCodes.filter((value) => value !== permission);
      const state = setup();
      await state.open(record);
      expect(state.canPrepare.value).toBe(false);
      expect(mocks.push).not.toHaveBeenCalled();
    }
  );
  it.each([false, true])("遷移の拒否/中断で本人の下書きを破棄する: %s", async (cancelled) => {
    if (cancelled) {
      mocks.push.mockResolvedValue({ type: 4 });
      mocks.failure.mockReturnValue(true);
    } else mocks.push.mockRejectedValue(new Error("offline"));
    const state = setup();
    await state.open(record);
    expect(
      useImprovementDraftStore().peekDraft(mocks.push.mock.calls[0][0].query.improvementDraft)
    ).toBeNull();
    expect(state.errorMessages.value).toHaveLength(1);
    expect(state.isNavigating.value).toBe(false);
  });
  it("同じ操作の待機中は二重遷移しない", async () => {
    const navigation = pending();
    mocks.push.mockReturnValue(navigation.promise);
    const state = setup();
    const first = state.open(record);
    await state.open(record);
    expect(mocks.push).toHaveBeenCalledTimes(1);
    navigation.resolve();
    await first;
  });
  it("source切替後の古い失敗は新しい引継ぎと表示を消さない", async () => {
    const navigation = pending();
    mocks.push.mockReturnValueOnce(navigation.promise);
    const state = setup();
    const first = state.open(record);
    selected.value = { ...source, sessionId: "next" };
    await state.open({ ...record, sessionId: "next" });
    const key = mocks.push.mock.calls[1][0].query.improvementDraft;
    navigation.reject(new Error("old"));
    await first;
    expect(useImprovementDraftStore().peekDraft(key)).not.toBeNull();
    expect(state.errorMessages.value).toEqual([]);
  });
  it("遷移成立で出所画面を破棄しても、受取前の下書きを消さない", async () => {
    const navigation = pending();
    mocks.push.mockReturnValue(navigation.promise);
    const state = setup();
    const opening = state.open(record);
    const key = mocks.push.mock.calls[0][0].query.improvementDraft;
    scope.stop();
    navigation.resolve();
    await opening;
    expect(useImprovementDraftStore().peekDraft(key)).not.toBeNull();
    await state.open(record);
    expect(mocks.push).toHaveBeenCalledTimes(1);
  });
  it("本人変更後の失敗で旧本文やエラーを残さない", async () => {
    const navigation = pending();
    mocks.push.mockReturnValue(navigation.promise);
    const state = setup();
    const opening = state.open(record);
    const key = mocks.push.mock.calls[0][0].query.improvementDraft;
    user.accountId = 2;
    navigation.reject(new Error("old"));
    await opening;
    expect(useImprovementDraftStore().peekDraft(key)).toBeNull();
    expect(state.errorMessages.value).toEqual([]);
  });
});
