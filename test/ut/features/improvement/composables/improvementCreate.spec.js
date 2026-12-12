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
  record: vi.fn(),
  expireSession: vi.fn(),
}));
vi.mock("vue", async () => ({ ...(await vi.importActual("vue")), onMounted: () => undefined }));
vi.mock("@/features/project/api/projectApi", () => ({
  default: { getProjects: mocks.getProjects },
}));
vi.mock("@/features/improvement/api/improvementApi", async () => ({
  ...(await vi.importActual("@/features/improvement/api/improvementApi")),
  getImprovements: mocks.getImprovements,
  recordImprovement: mocks.record,
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));
vi.mock("@/features/task/composables/useTaskDraftPreparation", () => ({
  useTaskDraftPreparation: () => ({ clear: vi.fn() }),
}));
const project = {
  projectId: 1,
  projectKey: "SOURCE",
  name: "Source",
  status: "ACTIVE",
  projectRole: "MEMBER",
};
const issue = {
  improvementId: 40,
  projectId: 1,
  improvementKey: "UI-ONE",
  kind: "BUG",
  title: "課題",
  detail: "現象",
  evidence: "根拠",
  statusCode: "OPEN",
  resolution: "",
  version: 0,
};
const currentPage = (improvements = []) => ({
  improvements,
  nextBeforeId: null,
  statusUpdatableImprovementIds: [40],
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
const setupPage = async () => {
  scope = effectScope();
  const state = scope.run(useImprovementPage);
  await state.loadProjects();
  state.projectId.value = 1;
  await flushPromises();
  return state;
};
const submission = (state, overrides = {}) => ({
  projectId: 1,
  editorKey: state.creation.key.value,
  improvementKey: "UI-ONE",
  kind: "BUG",
  title: "課題",
  detail: "現象",
  evidence: "根拠",
  ...overrides,
});
beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetAllMocks();
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "user",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
  });
  mocks.getProjects.mockResolvedValue([{ ...project }, { ...project, projectId: 2 }]);
  mocks.getImprovements.mockResolvedValue(currentPage());
  mocks.record.mockResolvedValue(issue);
  mocks.expireSession.mockImplementation(async (clear) => clear());
});
afterEach(() => scope?.stop());

describe("改善課題の画面からの新規記録", () => {
  it("受理履歴を現在状態とせず、全状態・全製品の完全一致GETで開く", async () => {
    const state = await setupPage();
    state.statusFilter.value = "RESOLVED";
    await flushPromises();
    state.creation.open();
    mocks.record.mockResolvedValue({ ...issue, statusCode: "OPEN", version: 0 });
    mocks.getImprovements.mockResolvedValue(
      currentPage([{ ...issue, statusCode: "IN_PROGRESS", version: 7 }])
    );
    await state.creation.save(submission(state));
    expect(mocks.record).toHaveBeenCalledTimes(1);
    expect(mocks.record.mock.calls[0]).toEqual([
      1,
      {
        improvementKey: "UI-ONE",
        kind: "BUG",
        title: "課題",
        detail: "現象",
        evidence: "根拠",
        commandKey: expect.any(String),
      },
    ]);
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      "UI-ONE",
      undefined,
      20,
      undefined
    );
    expect(state.selectedImprovement.value.version).toBe(7);
    expect(state.page.value.statusUpdatableImprovementIds).toEqual([40]);
    expect(state.creation.isOpen.value).toBe(false);
    expect(state.noticeMessage.value).toContain("記録しました");
  });
  it.each([
    { status: "ARCHIVED", projectRole: "MEMBER" },
    { status: "ACTIVE", projectRole: null },
  ])("操作できないProject %jでは登録画面もPOSTも開かない", async (override) => {
    mocks.getProjects.mockResolvedValue([{ ...project, ...override }]);
    const state = await setupPage();
    state.creation.open();
    await state.creation.save(submission(state));
    expect(state.creation.canOpen.value).toBe(false);
    expect(state.creation.isOpen.value).toBe(false);
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it("SYSTEM_ADMINの参照可能なACTIVE Projectは未参加でも登録候補にする", async () => {
    mocks.getProjects.mockResolvedValue([{ ...project, projectRole: null }]);
    user.roleCodes = ["SYSTEM_ADMIN"];
    const state = await setupPage();
    state.creation.open();
    expect(state.creation.isOpen.value).toBe(true);
  });
  it("TASK_CREATE喪失で入力期間を失効させ、回復後の旧通知を採用しない", async () => {
    const state = await setupPage();
    state.creation.open();
    const old = submission(state);
    user.permissionCodes = ["TASK_READ", "PROJECT_READ"];
    expect(state.creation.isOpen.value).toBe(false);
    user.permissionCodes.push("TASK_CREATE");
    state.creation.open();
    await state.creation.save(old);
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it.each([
    { title: "　 " },
    { improvementKey: "invalid" },
    { evidence: "長".repeat(4001) },
    { kind: "constructor" },
  ])("不正な通知(%#)ではPOSTしない", async (invalid) => {
    const state = await setupPage();
    state.creation.open();
    await state.creation.save(submission(state, invalid));
    expect(mocks.record).not.toHaveBeenCalled();
    expect(state.creation.errorMessages.value.join()).toContain("必須項目");
  });
  it("処理中の再送と取消を抑止する", async () => {
    const state = await setupPage();
    state.creation.open();
    const pending = deferred();
    mocks.record.mockReturnValue(pending.promise);
    const saving = state.creation.save(submission(state));
    await state.creation.save(submission(state));
    state.creation.cancel();
    expect(mocks.record).toHaveBeenCalledTimes(1);
    expect(state.creation.isBusy.value).toBe(true);
    expect(state.creation.isOpen.value).toBe(true);
    mocks.getImprovements.mockResolvedValue(currentPage([issue]));
    pending.resolve(issue);
    await saving;
    expect(state.creation.isBusy.value).toBe(false);
  });
  it("通信失敗の同一本文は同一commandで再試行し、変更本文には新しいcommandを使う", async () => {
    const state = await setupPage();
    state.creation.open();
    mocks.record.mockRejectedValue(new TypeError("network"));
    await state.creation.save(submission(state));
    await state.creation.save(submission(state));
    expect(mocks.record.mock.calls[1]).toEqual(mocks.record.mock.calls[0]);
    await state.creation.save(submission(state, { evidence: "根拠の追加" }));
    expect(mocks.record.mock.calls[2][1].commandKey).not.toBe(
      mocks.record.mock.calls[0][1].commandKey
    );
  });
  it("登録後の取得失敗は部分成功を保ち、再読込ではPOSTを増やさない", async () => {
    const state = await setupPage();
    state.creation.open();
    mocks.getImprovements.mockRejectedValue(new ImprovementApiError(500, null));
    await state.creation.save(submission(state));
    expect(state.creation.accepted.value).toEqual({
      projectId: 1,
      improvementId: 40,
      improvementKey: "UI-ONE",
    });
    expect(state.creation.errorMessages.value.join()).toContain("登録は受け付けました");
    expect(state.selectedImprovement.value).toBeNull();
    await state.creation.save(submission(state));
    mocks.getImprovements.mockResolvedValue(currentPage([{ ...issue, version: 5 }]));
    await state.creation.reload();
    expect(mocks.record).toHaveBeenCalledTimes(1);
    expect(state.selectedImprovement.value.version).toBe(5);
  });
  it.each([
    { rows: [] },
    { rows: [{ ...issue, improvementId: 99 }] },
    { rows: [{ ...issue, projectId: 2 }] },
  ])("再取得で別対象や対象なしを詳細へ採用しない", async ({ rows }) => {
    const state = await setupPage();
    state.creation.open();
    mocks.getImprovements.mockResolvedValue(currentPage(rows));
    await state.creation.save(submission(state));
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.creation.accepted.value).not.toBeNull();
  });
  it.each([401, 403, 404, 409])("登録のHTTP %sを固定案内へ変換する", async (status) => {
    const state = await setupPage();
    state.creation.open();
    mocks.record.mockRejectedValue(
      new ImprovementApiError(status, { message: "<script>untrusted</script>" })
    );
    await state.creation.save(submission(state));
    expect(state.creation.isBusy.value).toBe(false);
    expect(JSON.stringify(state.creation.errorMessages.value)).not.toContain("untrusted");
    if (status === 401) expect(mocks.expireSession).toHaveBeenCalledTimes(1);
    if (status === 403 || status === 404) expect(state.creation.isOpen.value).toBe(false);
    if (status === 409) {
      expect(state.creation.isOpen.value).toBe(true);
      expect(state.creation.errorMessages.value.join()).toContain("同じ課題キー");
    }
  });
  it("Projectの往復後に届いた旧失敗とfinallyが、新しい保存を解除しない", async () => {
    const state = await setupPage();
    state.creation.open();
    const old = deferred(),
      current = deferred();
    mocks.record.mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
    const oldSaving = state.creation.save(submission(state));
    state.projectId.value = 2;
    state.projectId.value = 1;
    await flushPromises();
    state.creation.open();
    const currentSaving = state.creation.save(submission(state, { improvementKey: "UI-TWO" }));
    old.reject(new ImprovementApiError(401, null));
    await oldSaving;
    expect(mocks.expireSession).not.toHaveBeenCalled();
    expect(state.creation.isBusy.value).toBe(true);
    const nextIssue = { ...issue, improvementId: 41, improvementKey: "UI-TWO" };
    mocks.getImprovements.mockResolvedValue(currentPage([nextIssue]));
    current.resolve(nextIssue);
    await currentSaving;
    expect(state.selectedImprovement.value.improvementId).toBe(41);
  });
  it.each(["account", "dispose"])("%s変更後の旧受理で再取得・詳細を復元しない", async (change) => {
    const state = await setupPage();
    state.creation.open();
    const pending = deferred();
    mocks.record.mockReturnValue(pending.promise);
    const saving = state.creation.save(submission(state));
    const reads = mocks.getImprovements.mock.calls.length;
    if (change === "account") user.accountId = 2;
    else scope.stop();
    pending.resolve(issue);
    await saving;
    expect(mocks.getImprovements).toHaveBeenCalledTimes(reads);
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.creation.isOpen.value).toBe(false);
    expect(state.creation.accepted.value).toBeNull();
  });
});
