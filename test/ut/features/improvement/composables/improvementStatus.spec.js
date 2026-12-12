// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";
import { ImprovementApiError } from "@/features/improvement/api/improvementApi";

const mocks = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getImprovements: vi.fn(),
  updateStatus: vi.fn(),
  push: vi.fn(),
  expireSession: vi.fn(),
}));
vi.mock("vue", async () => ({ ...(await vi.importActual("vue")), onMounted: () => undefined }));
vi.mock("vue-router", async () => ({
  ...(await vi.importActual("vue-router")),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("@/features/project/api/projectApi", async () => ({
  ...(await vi.importActual("@/features/project/api/projectApi")),
  default: { getProjects: mocks.getProjects },
}));
vi.mock("@/features/improvement/api/improvementApi", async () => ({
  ...(await vi.importActual("@/features/improvement/api/improvementApi")),
  getImprovements: mocks.getImprovements,
  updateImprovementStatus: mocks.updateStatus,
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));

const issue = {
  improvementId: 10,
  projectId: 1,
  improvementKey: "WMQ-ONE",
  title: "課題",
  detail: "現象",
  evidence: "根拠",
  statusCode: "OPEN",
  resolution: "元の対応結果",
  kind: "FEATURE",
  version: 1,
};
const project = {
  projectId: 1,
  name: "Source",
  projectKey: "SOURCE",
  status: "ACTIVE",
  projectRole: "MEMBER",
};
const projectPage = (projectId = 1, values = {}) => ({
  improvements: [{ ...issue, projectId, ...values }],
  nextBeforeId: null,
  statusUpdatableImprovementIds: [10],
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
const openEditor = async () => {
  scope = effectScope();
  const state = scope.run(useImprovementPage);
  await state.loadProjects();
  state.projectId.value = 1;
  await flushPromises();
  state.openDetail(state.page.value.improvements[0]);
  state.statusEditor.open();
  return state;
};
const submission = (state, values = {}) => ({
  projectId: state.selectedImprovement.value.projectId,
  improvementId: 10,
  version: state.selectedImprovement.value.version,
  editorKey: state.statusEditor.key.value,
  statusCode: "RESOLVED",
  resolution: "回帰検証成功",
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
  mocks.getProjects.mockResolvedValue([{ ...project }, { ...project, projectId: 3 }]);
  mocks.getImprovements.mockImplementation(async (projectId) => projectPage(projectId));
  mocks.updateStatus.mockResolvedValue(issue);
  mocks.expireSession.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope?.stop());

describe("改善課題の現在対象に属する状態更新", () => {
  it("更新範囲を持たない古いBackendや別の課題IDでは操作を開かない", async () => {
    mocks.getImprovements.mockResolvedValue({ improvements: [issue], nextBeforeId: null });
    const state = await openEditor();
    expect(state.statusEditor.canOpen.value).toBe(false);
    expect(state.statusEditor.isOpen.value).toBe(false);
    await state.statusEditor.save(submission(state));
    expect(mocks.updateStatus).not.toHaveBeenCalled();
  });
  it("Task更新permissionやACTIVE Projectを失った場合も保存しない", async () => {
    const state = await openEditor();
    state.projects.value[0].status = "ARCHIVED";
    await state.statusEditor.save(submission(state));
    expect(mocks.updateStatus).not.toHaveBeenCalled();
    expect(state.statusEditor.canOpen.value).toBe(false);
  });
  it("保存の受理履歴を最新状態とみなさず一覧を再取得する", async () => {
    const state = await openEditor();
    mocks.updateStatus.mockResolvedValue({ ...issue, statusCode: "RESOLVED", version: 2 });
    mocks.getImprovements.mockResolvedValue(
      projectPage(1, { statusCode: "IN_PROGRESS", version: 9 })
    );
    await state.statusEditor.save(submission(state));
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
    const [projectId, improvementId, request] = mocks.updateStatus.mock.calls[0];
    expect([projectId, improvementId]).toEqual([1, 10]);
    expect(request).toMatchObject({
      version: 1,
      statusCode: "RESOLVED",
      resolution: "回帰検証成功",
    });
    expect(request.commandKey).toMatch(/^[a-f0-9-]{36}$/);
    expect(state.page.value.improvements[0]).toMatchObject({
      statusCode: "IN_PROGRESS",
      version: 9,
    });
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.noticeMessage.value).toContain("受け付けました");
    expect(mocks.getImprovements).toHaveBeenCalledTimes(2);
  });
  it.each([
    { statusCode: "RESOLVED", resolution: "　 \n" },
    { statusCode: "__proto__", resolution: "検証" },
    { resolution: "長".repeat(4001) },
  ])("不正な状態・空の解決結果・本文上限超過%sを送らない", async (invalid) => {
    const state = await openEditor();
    await state.statusEditor.save(submission(state, invalid));
    expect(mocks.updateStatus).not.toHaveBeenCalled();
    expect(state.statusEditor.errorMessages.value).not.toEqual([]);
  });
  it("保存中は重複送信・取消・detailのcloseを受け付けない", async () => {
    const state = await openEditor(),
      pending = deferred();
    mocks.updateStatus.mockReturnValue(pending.promise);
    const input = submission(state),
      first = state.statusEditor.save(input);
    await state.statusEditor.save(input);
    state.statusEditor.cancel();
    state.closeDetail();
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
    expect(state.statusEditor.isBusy.value).toBe(true);
    expect(state.selectedImprovement.value).not.toBeNull();
    pending.resolve(issue);
    await first;
    expect(state.statusEditor.isBusy.value).toBe(false);
  });
  it("取消後に同じ課題を開き直しても古いformの保存を受け付けない", async () => {
    const state = await openEditor(),
      stale = submission(state);
    state.statusEditor.cancel();
    state.statusEditor.open();
    await state.statusEditor.save(stale);
    expect(mocks.updateStatus).not.toHaveBeenCalled();
    expect(state.statusEditor.key.value).not.toBe(stale.editorKey);
  });
  it("古い対象versionの保存も送らない", async () => {
    const state = await openEditor();
    await state.statusEditor.save(submission(state, { version: 0 }));
    expect(mocks.updateStatus).not.toHaveBeenCalled();
  });
  it("通信失敗後は自動再送せず同じ内容の明示再試行で同じcommandと本文を使う", async () => {
    const state = await openEditor(),
      input = submission(state);
    mocks.updateStatus.mockRejectedValueOnce(new TypeError("network"));
    await state.statusEditor.save(input);
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
    expect(state.statusEditor.isOpen.value).toBe(true);
    expect(state.statusEditor.errorMessages.value).not.toEqual([]);
    await state.statusEditor.save(input);
    expect(mocks.updateStatus).toHaveBeenCalledTimes(2);
    expect(mocks.updateStatus.mock.calls[0]).toEqual(mocks.updateStatus.mock.calls[1]);
  });
  it("通信失敗後に内容を変えた場合は別のcommandを発行する", async () => {
    const state = await openEditor();
    mocks.updateStatus.mockRejectedValueOnce(new TypeError("network"));
    await state.statusEditor.save(submission(state));
    await state.statusEditor.save(submission(state, { resolution: "検証結果を追記" }));
    const first = mocks.updateStatus.mock.calls[0][2],
      second = mocks.updateStatus.mock.calls[1][2];
    expect(second.commandKey).not.toBe(first.commandKey);
    expect(second.resolution).toBe("検証結果を追記");
  });
  it("409後は入力を保持し最新状態を確認するまで再送せず、新versionと編集期間で再保存する", async () => {
    const state = await openEditor(),
      original = submission(state);
    mocks.updateStatus.mockRejectedValueOnce(new ImprovementApiError(409, null));
    await state.statusEditor.save(original);
    expect(state.statusEditor.needsRefresh.value).toBe(true);
    expect(state.statusEditor.previousDraft.value).toEqual({
      statusCode: "RESOLVED",
      resolution: "回帰検証成功",
    });
    await state.statusEditor.save(original);
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
    mocks.getImprovements.mockResolvedValue(
      projectPage(1, { version: 2, resolution: "他の利用者の結果" })
    );
    await state.statusEditor.refreshLatest();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(1, undefined, "WMQ-ONE", undefined, 1);
    expect(state.selectedImprovement.value.version).toBe(2);
    expect(state.statusEditor.key.value).not.toBe(original.editorKey);
    await state.statusEditor.save(original);
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
    await state.statusEditor.save(submission(state));
    expect(mocks.updateStatus.mock.calls[1][2].version).toBe(2);
    expect(mocks.updateStatus.mock.calls[1][2].commandKey).not.toBe(
      mocks.updateStatus.mock.calls[0][2].commandKey
    );
  });
  it("競合後に更新範囲から外れた場合は入力を残して保存を拒否する", async () => {
    const state = await openEditor();
    mocks.updateStatus.mockRejectedValue(new ImprovementApiError(409, null));
    await state.statusEditor.save(submission(state));
    mocks.getImprovements.mockResolvedValue({
      ...projectPage(),
      statusUpdatableImprovementIds: [],
    });
    await state.statusEditor.refreshLatest();
    expect(state.statusEditor.canOpen.value).toBe(false);
    expect(state.statusEditor.previousDraft.value).not.toBeNull();
    await state.statusEditor.save(submission(state));
    expect(mocks.updateStatus).toHaveBeenCalledOnce();
  });
  it("競合後の取得失敗では最新確認の要求と入力を保持する", async () => {
    const state = await openEditor();
    mocks.updateStatus.mockRejectedValue(new ImprovementApiError(409, null));
    await state.statusEditor.save(submission(state));
    mocks.getImprovements.mockRejectedValue(new Error("read"));
    await state.statusEditor.refreshLatest();
    expect(state.statusEditor.needsRefresh.value).toBe(true);
    expect(state.statusEditor.previousDraft.value.resolution).toBe("回帰検証成功");
    expect(state.statusEditor.errorMessages.value).not.toEqual([]);
  });
  it.each([401, 403, 404])("保存の%sでは旧対象を除去し401だけSessionを破棄する", async (status) => {
    const state = await openEditor();
    mocks.updateStatus.mockRejectedValue(new ImprovementApiError(status, null));
    await state.statusEditor.save(submission(state));
    expect(state.page.value).toBeNull();
    expect(state.selectedImprovement.value).toBeNull();
    expect(mocks.expireSession).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  });
  it("失敗処理の待機中に参照先が変わった場合は旧エラーを新しい画面へ出さない", async () => {
    const state = await openEditor();
    mocks.updateStatus.mockRejectedValue(new Error("old"));
    const pending = state.statusEditor.save(submission(state));
    queueMicrotask(() => {
      state.projectId.value = 3;
    });
    await pending;
    await flushPromises();
    expect(state.statusEditor.errorMessages.value).toEqual([]);
    expect(state.page.value.improvements[0].projectId).toBe(3);
  });
  it("Projectの往復後に届く旧保存の完了で新しい保存のbusyを解除しない", async () => {
    const state = await openEditor(),
      old = deferred(),
      current = deferred();
    mocks.updateStatus.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const first = state.statusEditor.save(submission(state));
    state.projectId.value = 3;
    await flushPromises();
    state.projectId.value = 1;
    await flushPromises();
    state.openDetail(state.page.value.improvements[0]);
    state.statusEditor.open();
    const second = state.statusEditor.save(submission(state));
    old.resolve(issue);
    await first;
    expect(state.statusEditor.isBusy.value).toBe(true);
    expect(state.statusEditor.isOpen.value).toBe(true);
    current.resolve(issue);
    await second;
    expect(state.statusEditor.isBusy.value).toBe(false);
  });
  it("更新permissionを往復しても古い編集通知を再利用しない", async () => {
    const state = await openEditor(),
      stale = submission(state);
    user.permissionCodes = ["TASK_READ", "PROJECT_READ"];
    await flushPromises();
    user.permissionCodes.push("TASK_UPDATE");
    await flushPromises();
    state.openDetail(state.page.value.improvements[0]);
    state.statusEditor.open();
    await state.statusEditor.save(stale);
    expect(mocks.updateStatus).not.toHaveBeenCalled();
  });
  it("画面破棄後の保存失敗でSessionや表示を変更しない", async () => {
    const state = await openEditor(),
      request = deferred();
    mocks.updateStatus.mockReturnValue(request.promise);
    const pending = state.statusEditor.save(submission(state));
    scope.stop();
    request.reject(new ImprovementApiError(401, null));
    await pending;
    expect(mocks.expireSession).not.toHaveBeenCalled();
    expect(state.page.value).toBeNull();
  });
});
