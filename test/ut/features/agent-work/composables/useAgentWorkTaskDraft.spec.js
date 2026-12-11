import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useTaskDraftStore } from "@/features/task/stores/taskDraft";
import { useAgentWorkTaskDraft } from "@/features/agent-work/composables/useAgentWorkTaskDraft";
import { ProjectApiError } from "@/features/project/api/projectApi";
const mocks = vi.hoisted(() => ({ getProjects: vi.fn(), push: vi.fn(), expireSession: vi.fn() }));
vi.mock("@/features/project/api/projectApi", async () => ({
  ...(await vi.importActual("@/features/project/api/projectApi")),
  default: { getProjects: mocks.getProjects },
}));
vi.mock("vue-router", async () => ({
  ...(await vi.importActual("vue-router")),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));
const record = {
  recordId: 47,
  sessionId: "source",
  summary: "改善の登録先を選べない",
  verification: "確認済み",
  artifacts: "記録",
};
const source = { sessionId: "source", projectId: 1, taskId: 1125 };
const project = {
  projectId: 3,
  projectKey: "WM",
  name: "Work Management",
  status: "ACTIVE",
  projectRole: "MEMBER",
};
const pending = () => {
  let resolve;
  const promise = new Promise((accept) => {
    resolve = accept;
  });
  return { resolve, promise };
};
let scope, user, selected;
const setup = () => {
  scope = effectScope();
  selected = ref(source);
  return scope.run(() => useAgentWorkTaskDraft(selected));
};
beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "TASK_CREATE", "PROJECT_READ"],
  });
  mocks.getProjects.mockResolvedValue([project]);
  mocks.push.mockResolvedValue(undefined);
  mocks.expireSession.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope?.stop());
describe("AI作業から改善Taskへ進める", () => {
  it("登録先は自動決定せず、参照できるACTIVE参加Projectだけを候補にする", async () => {
    mocks.getProjects.mockResolvedValue([
      project,
      { ...project, projectId: 4, status: "ARCHIVED" },
      { ...project, projectId: 5, projectRole: null },
    ]);
    const state = setup();
    await state.open(record);
    expect(state.projectId.value).toBeUndefined();
    expect(state.projectOptions.value).toEqual([{ value: 3, label: "Work Management (WM)" }]);
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("登録先未選択では遷移せず、選択後は本文を含まないURLで既存Boardへ進む", async () => {
    const state = setup();
    await state.open(record);
    await state.continueToTask();
    expect(mocks.push).not.toHaveBeenCalled();
    state.projectId.value = 3;
    await state.continueToTask();
    const route = mocks.push.mock.calls[0][0];
    expect(route).toMatchObject({ name: "TaskBoard", params: { projectId: 3 } });
    expect(Object.keys(route.query)).toEqual(["taskDraft"]);
    expect(JSON.stringify(route)).not.toContain(record.summary);
    expect(useTaskDraftStore().takeDraft(route.query.taskDraft, 3)?.detail).toContain(
      "AI作業の記録: #47"
    );
  });
  it("TASK_CREATEが無い利用者や別セッションの記録ではAPIも遷移も行わない", async () => {
    const state = setup();
    await state.open({ ...record, sessionId: "other" });
    user.permissionCodes = ["TASK_READ", "PROJECT_READ"];
    await state.open(record);
    expect(mocks.getProjects).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("close後の遅いProject応答でmodalや選択肢を復元しない", async () => {
    const response = pending();
    mocks.getProjects.mockReturnValue(response.promise);
    const state = setup();
    const running = state.open(record);
    state.close();
    response.resolve([project]);
    await running;
    expect(state.isOpen.value).toBe(false);
    expect(state.projectOptions.value).toEqual([]);
  });
  it("別の作業を選んだ後の遅い応答を捨てる", async () => {
    const response = pending();
    mocks.getProjects.mockReturnValue(response.promise);
    const state = setup();
    const running = state.open(record);
    selected.value = { ...source, sessionId: "next" };
    response.resolve([project]);
    await running;
    expect(state.isOpen.value).toBe(false);
    expect(state.title.value).toBe("");
  });
  it("401は入力と認証状態を破棄する", async () => {
    mocks.getProjects.mockRejectedValue(new ProjectApiError(401, null));
    const state = setup();
    await state.open(record);
    expect(mocks.expireSession).toHaveBeenCalledOnce();
    expect(state.isOpen.value).toBe(false);
    expect(user.accountId).toBeNull();
  });
  it("破棄後のProject応答を採用しない", async () => {
    const response = pending();
    mocks.getProjects.mockReturnValue(response.promise);
    const state = setup();
    const running = state.open(record);
    scope.stop();
    response.resolve([project]);
    await running;
    expect(state.projectOptions.value).toEqual([]);
  });
  it("遷移待機の二重操作は下書きと遷移を増やさない", async () => {
    const response = pending();
    const state = setup();
    await state.open(record);
    state.projectId.value = 3;
    mocks.push.mockReturnValue(response.promise);
    const running = state.continueToTask();
    await state.continueToTask();
    expect(mocks.push).toHaveBeenCalledOnce();
    response.resolve(undefined);
    await running;
  });
  it("遷移失敗では下書きを取り消し再操作を案内する", async () => {
    const state = setup();
    await state.open(record);
    state.projectId.value = 3;
    mocks.push.mockRejectedValue(new Error("blocked"));
    await state.continueToTask();
    const key = mocks.push.mock.calls[0][0].query.taskDraft;
    expect(useTaskDraftStore().takeDraft(key, 3)).toBeNull();
    expect(state.errorMessages.value).toEqual([
      "Taskの入力画面を開けませんでした。もう一度操作してください。",
    ]);
  });
  it("長さ制限を超える編集内容は次の画面へ渡さず案内する", async () => {
    const state = setup();
    await state.open(record);
    state.projectId.value = 3;
    state.title.value = "長".repeat(46);
    await state.continueToTask();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(state.errorMessages.value.length).toBe(1);
  });
});
