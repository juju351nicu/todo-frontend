// @vitest-environment happy-dom
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useTaskDraftStore } from "@/features/task/stores/taskDraft";
import { useImprovementPage } from "@/features/improvement/composables/useImprovementPage";
import {
  ImprovementApiError,
  ImprovementKeywordFilterError,
} from "@/features/improvement/api/improvementApi";

const mocks = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getImprovements: vi.fn(),
  push: vi.fn(),
  expireSession: vi.fn(),
  mounted: [],
}));
vi.mock("vue", async () => ({
  ...(await vi.importActual("vue")),
  onMounted: (callback) => mocks.mounted.push(callback),
}));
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
}));
vi.mock("@/features/auth/composables/useSessionExpiry", () => ({
  useSessionExpiry: () => ({ expireSession: mocks.expireSession }),
}));
const project = {
  projectId: 1,
  projectKey: "OPT",
  name: "Optimus",
  status: "ACTIVE",
  projectRole: "MEMBER",
};
const destination = { ...project, projectId: 3, projectKey: "WM", name: "Work Management" };
const issue = {
  improvementId: 10,
  projectId: 1,
  improvementKey: "WMQ-20261212-009",
  title: "一覧が必要",
  detail: "現象",
  evidence: "MCPで確認",
  resolution: "",
  kind: "FEATURE",
  statusCode: "OPEN",
  version: 1,
};
const firstPage = { improvements: [issue], nextBeforeId: 10 };
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
};
let scope, user;
const setup = () => {
  scope = effectScope();
  return scope.run(useImprovementPage);
};
const ready = async () => {
  const state = setup();
  await state.loadProjects();
  state.projectId.value = 1;
  await flushPromises();
  return state;
};
beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  mocks.mounted = [];
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "TASK_CREATE", "PROJECT_READ"],
  });
  mocks.getProjects.mockResolvedValue([project, destination]);
  mocks.getImprovements.mockResolvedValue(firstPage);
  mocks.push.mockResolvedValue(undefined);
  mocks.expireSession.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope?.stop());

describe("保存した改善課題の閲覧・Task下書き", () => {
  it("検索語は明示検索で確定し、ページング中の下書きを送らない", async () => {
    const state = await ready();
    state.keywordFilter.value = " 非同期検証 ";
    expect(mocks.getImprovements).toHaveBeenCalledTimes(1);
    await state.search();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined,
      "非同期検証"
    );
    state.keywordFilter.value = "未確定の入力";
    await state.nextPage();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      10,
      20,
      undefined,
      "非同期検証"
    );
    await state.previousPage();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined,
      "非同期検証"
    );
    state.keywordFilter.value = "";
    await state.search();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined
    );
    expect(state.canPrevious.value).toBe(false);
  });
  it("200 UTF-16文字を受け付け、超過語では検索せず現在の結果を保持する", async () => {
    const state = await ready();
    state.keywordFilter.value = "😀".repeat(100);
    await state.search();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined,
      "😀".repeat(100)
    );
    const calls = mocks.getImprovements.mock.calls.length;
    state.keywordFilter.value += "a";
    await state.search();
    expect(mocks.getImprovements).toHaveBeenCalledTimes(calls);
    expect(state.errorMessages.value.join()).toContain("200文字");
    expect(state.page.value).toEqual(firstPage);
  });
  it("検索語を切り替えた後の旧応答と旧失敗を表示しない", async () => {
    const state = await ready();
    const old = deferred();
    state.keywordFilter.value = "first:語";
    mocks.getImprovements.mockReturnValueOnce(old.promise);
    const pending = state.search();
    state.keywordFilter.value = "second:語";
    const newest = { ...firstPage, keywordFilter: "second:語" };
    mocks.getImprovements.mockResolvedValueOnce(newest);
    await state.search();
    old.reject(new ImprovementKeywordFilterError());
    await pending;
    expect(state.page.value).toEqual(newest);
    expect(state.errorMessages.value).toEqual([]);
  });
  it("接続先が検索語の適用を確認できなければ一覧を除去して固定案内を出す", async () => {
    const state = await ready();
    state.keywordFilter.value = "必要な語";
    mocks.getImprovements.mockRejectedValueOnce(new ImprovementKeywordFilterError());
    await state.search();
    expect(state.page.value).toBeNull();
    expect(state.isLoading.value).toBe(false);
    expect(state.errorMessages.value.join()).toContain("検索の適用を確認できません");
    expect(mocks.expireSession).not.toHaveBeenCalled();
  });
  it("Projectなしの正常な空一覧を未読込と区別する", async () => {
    mocks.getProjects.mockResolvedValue([]);
    const state = setup();
    expect(state.hasLoadedProjects.value).toBe(false);
    await state.loadProjects();
    expect(state.hasLoadedProjects.value).toBe(true);
    expect(state.projectOptions.value).toEqual([]);
    expect(state.errorMessages.value).toEqual([]);
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("初期表示はProject候補だけを読み、登録先と参照先を自動決定しない", async () => {
    const state = setup();
    await mocks.mounted[0]();
    await flushPromises();
    expect(mocks.getProjects).toHaveBeenCalledOnce();
    expect(state.projectId.value).toBeUndefined();
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("参照Projectを選ぶと全状態の先頭20件を取得する", async () => {
    const state = await ready();
    expect(mocks.getImprovements).toHaveBeenCalledExactlyOnceWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined
    );
    expect(state.page.value).toEqual(firstPage);
    expect(state.canNext.value).toBe(true);
    expect(state.canPrevious.value).toBe(false);
  });
  it("状態とtrim済み完全一致キーで先頭から検索する", async () => {
    const state = await ready();
    state.statusFilter.value = "IN_PROGRESS";
    await flushPromises();
    state.keyFilter.value = " WMQ-20261212-009 ";
    await state.search();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      "IN_PROGRESS",
      "WMQ-20261212-009",
      undefined,
      20,
      undefined
    );
    expect(state.canPrevious.value).toBe(false);
  });
  it.each(["invalid", "A/B", "A".repeat(65)])("不正キー%sではAPIを呼ばない", async (key) => {
    const state = await ready();
    mocks.getImprovements.mockClear();
    state.keyFilter.value = key;
    await state.search();
    expect(mocks.getImprovements).not.toHaveBeenCalled();
    expect(state.errorMessages.value.join()).toContain("64文字");
  });
  it("cursorを進めて戻り、空の末尾でも戻り先を保持する", async () => {
    const state = await ready();
    mocks.getImprovements.mockResolvedValueOnce({ improvements: [], nextBeforeId: null });
    await state.nextPage();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      10,
      20,
      undefined
    );
    expect(state.canPrevious.value).toBe(true);
    expect(state.canNext.value).toBe(false);
    await state.previousPage();
    expect(mocks.getImprovements).toHaveBeenLastCalledWith(
      1,
      undefined,
      undefined,
      undefined,
      20,
      undefined
    );
    expect(state.canPrevious.value).toBe(false);
  });
  it("次ページの失敗は現在ページとcursorを変更せず、連打もまとめる", async () => {
    const state = await ready();
    const pending = deferred();
    mocks.getImprovements.mockReturnValueOnce(pending.promise);
    const next = state.nextPage();
    await state.nextPage();
    expect(mocks.getImprovements).toHaveBeenCalledTimes(2);
    pending.reject(new Error("private"));
    await next;
    expect(state.page.value).toEqual(firstPage);
    expect(state.canPrevious.value).toBe(false);
    expect(state.canNext.value).toBe(true);
    expect(state.errorMessages.value.join()).not.toContain("private");
  });
  it("Projectの往復で遅い旧応答が現在の結果やcursorを復元しない", async () => {
    const state = await ready();
    const pending = deferred();
    mocks.getImprovements.mockReturnValueOnce(pending.promise);
    const old = state.nextPage();
    state.projectId.value = 3;
    state.projectId.value = 1;
    await flushPromises();
    pending.resolve({ improvements: [{ ...issue, title: "古い結果" }], nextBeforeId: 8 });
    await old;
    expect(state.page.value).toEqual(firstPage);
    expect(state.canPrevious.value).toBe(false);
  });
  it("状態変更直後は詳細と古い結果を除去し、旧401で現在利用者を失効させない", async () => {
    const state = await ready();
    state.openDetail(issue);
    const pending = deferred();
    mocks.getImprovements.mockReturnValueOnce(pending.promise);
    const old = state.search();
    state.statusFilter.value = "RESOLVED";
    expect(state.page.value).toBeNull();
    expect(state.selectedImprovement.value).toBeNull();
    await flushPromises();
    pending.reject(new ImprovementApiError(401, null));
    await old;
    expect(mocks.expireSession).not.toHaveBeenCalled();
    expect(state.page.value).toEqual(firstPage);
  });
  it.each([403, 404])("%sでは表示と選択を破棄する", async (status) => {
    const state = await ready();
    state.openDetail(issue);
    mocks.getImprovements.mockRejectedValueOnce(new ImprovementApiError(status, null));
    await state.search();
    expect(state.page.value).toBeNull();
    expect(state.selectedImprovement.value).toBeNull();
    expect(state.errorMessages.value.join()).toContain("参照できません");
    expect(mocks.expireSession).not.toHaveBeenCalled();
  });
  it("現在の401は共通Session破棄でProject候補も消す", async () => {
    const state = await ready();
    mocks.getImprovements.mockRejectedValueOnce(new ImprovementApiError(401, null));
    await state.search();
    expect(mocks.expireSession).toHaveBeenCalledOnce();
    expect(user.accountId).toBeNull();
    expect(state.page.value).toBeNull();
    expect(state.projectOptions.value).toEqual([]);
  });
  it("他利用者へ切替後に旧Project一覧を採用しない", async () => {
    const state = setup();
    const pending = deferred();
    mocks.getProjects.mockReturnValueOnce(pending.promise);
    const old = state.loadProjects();
    user.accountId = 2;
    await flushPromises();
    pending.resolve([{ ...project, name: "旧利用者限定" }]);
    await old;
    expect(state.projectOptions.value.some((item) => item.label.includes("旧利用者限定"))).toBe(
      false
    );
    expect(state.projectId.value).toBeUndefined();
  });
  it.each(["TASK_READ", "PROJECT_READ"])("%sが無ければ閲覧APIを呼ばない", async (permission) => {
    user.permissionCodes = user.permissionCodes.filter((code) => code !== permission);
    const state = setup();
    await state.loadProjects();
    state.projectId.value = 1;
    await state.search();
    expect(mocks.getProjects).not.toHaveBeenCalled();
    expect(mocks.getImprovements).not.toHaveBeenCalled();
  });
  it("作成権限なしでは閲覧でき、下書きのProject取得・転送は行わない", async () => {
    user.permissionCodes = ["TASK_READ", "PROJECT_READ"];
    const state = await ready();
    state.openDetail(issue);
    await state.prepareTask();
    expect(state.taskDraft.canPrepare.value).toBe(false);
    expect(mocks.getProjects).toHaveBeenCalledOnce();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("選択した課題から出所付き下書きを作り、登録先を明示選択して転送する", async () => {
    const state = await ready();
    state.openDetail(issue);
    await state.prepareTask();
    expect(state.taskDraft.projectId.value).toBeUndefined();
    expect(mocks.push).not.toHaveBeenCalled();
    state.taskDraft.projectId.value = 3;
    await state.taskDraft.continueToTask();
    const route = mocks.push.mock.calls[0][0];
    expect(route).toMatchObject({ name: "TaskBoard", params: { projectId: 3 } });
    expect(JSON.stringify(route)).not.toContain("一覧が必要");
    const draft = useTaskDraftStore().takeDraft(route.query.taskDraft, 3);
    expect(draft.detail).toContain("WMQ-20261212-009（#10）\n元のProject: #1");
    expect(useTaskDraftStore().takeDraft(route.query.taskDraft, 3)).toBeNull();
  });
  it("詳細を閉じるとProject取得待ちの下書きも閉じ、遅い結果を採用しない", async () => {
    const state = await ready();
    state.openDetail(issue);
    const pending = deferred();
    mocks.getProjects.mockReturnValueOnce(pending.promise);
    const open = state.prepareTask();
    state.selectedImprovement.value = null;
    pending.resolve([destination]);
    await open;
    expect(state.taskDraft.isOpen.value).toBe(false);
    expect(state.taskDraft.projectOptions.value).toEqual([]);
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("現在ページにない古い課題を開かない", async () => {
    const state = await ready();
    state.openDetail({ ...issue, improvementId: 9 });
    expect(state.selectedImprovement.value).toBeNull();
    await state.prepareTask();
    expect(mocks.getProjects).toHaveBeenCalledOnce();
  });
  it("画面終了後の応答と新しい操作で表示・APIを復活させない", async () => {
    const state = await ready();
    const pending = deferred();
    mocks.getImprovements.mockReturnValueOnce(pending.promise);
    const old = state.search();
    scope.stop();
    pending.resolve(firstPage);
    await old;
    const calls = mocks.getImprovements.mock.calls.length;
    await state.loadProjects();
    await state.search();
    state.openDetail(issue);
    await state.prepareTask();
    expect(state.page.value).toBeNull();
    expect(mocks.getImprovements).toHaveBeenCalledTimes(calls);
    expect(state.taskDraft.isOpen.value).toBe(false);
  });
});
