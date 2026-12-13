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
  appendEvidence: vi.fn(),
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
  appendImprovementEvidence: mocks.appendEvidence,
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
  state.evidenceEditor.open();
  return state;
};
const submission = (state, values = {}) => ({
  projectId: state.selectedImprovement.value.projectId,
  improvementId: 10,
  version: state.selectedImprovement.value.version,
  editorKey: state.evidenceEditor.key.value,
  evidence: "追加の検証結果",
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
  mocks.appendEvidence.mockResolvedValue(issue);
  mocks.expireSession.mockImplementation(async (cleanup) => {
    cleanup();
    user.clearSession();
  });
});
afterEach(() => scope?.stop());

describe("改善課題へ追加分だけを渡す根拠追記", () => {
  it("現在の権限候補がない場合は追記を開かず送信しない", async () => {
    mocks.getImprovements.mockResolvedValue({ improvements: [issue], nextBeforeId: null });
    const state = await openEditor();
    expect(state.evidenceEditor.canOpen.value).toBe(false);
    await state.evidenceEditor.save(submission(state));
    expect(mocks.appendEvidence).not.toHaveBeenCalled();
  });
  it("追加分と現在versionだけを送り、受理履歴ではなく最新一覧を確認する", async () => {
    const state = await openEditor();
    mocks.appendEvidence.mockResolvedValue({ ...issue, evidence: "受理時の本文", version: 2 });
    mocks.getImprovements.mockResolvedValue(
      projectPage(1, { evidence: "他の最新追記", version: 9 })
    );
    await state.evidenceEditor.save(submission(state));
    const [projectId, improvementId, request] = mocks.appendEvidence.mock.calls[0];
    expect([projectId, improvementId]).toEqual([1, 10]);
    expect(request).toEqual({
      commandKey: expect.any(String),
      version: 1,
      evidence: "追加の検証結果",
    });
    expect(request.commandKey).toMatch(/^[a-f0-9-]{36}$/);
    expect(state.page.value.improvements[0]).toMatchObject({
      evidence: "他の最新追記",
      version: 9,
      statusCode: "OPEN",
      resolution: "元の対応結果",
    });
    expect(state.selectedImprovement.value).toBeNull();
  });
  it.each(["  ", "長".repeat(3997)])("空欄と結合後の上限超過を送信しない", async (evidence) => {
    const state = await openEditor();
    await state.evidenceEditor.save(submission(state, { evidence }));
    expect(mocks.appendEvidence).not.toHaveBeenCalled();
  });
  it("通信失敗時は同じ入力の明示再送に同じcommandを使う", async () => {
    const state = await openEditor(),
      input = submission(state);
    mocks.appendEvidence.mockRejectedValueOnce(new TypeError("network"));
    await state.evidenceEditor.save(input);
    expect(mocks.appendEvidence).toHaveBeenCalledTimes(1);
    await state.evidenceEditor.save(input);
    expect(mocks.appendEvidence.mock.calls[0]).toEqual(mocks.appendEvidence.mock.calls[1]);
  });
  it("409後は追加分を保持し最新の根拠とversionを取得してから別commandで保存する", async () => {
    const state = await openEditor();
    mocks.appendEvidence.mockRejectedValueOnce(new ImprovementApiError(409, null));
    await state.evidenceEditor.save(submission(state));
    expect(state.evidenceEditor.needsRefresh.value).toBe(true);
    expect(state.evidenceEditor.previousDraft.value).toEqual({ evidence: "追加の検証結果" });
    mocks.getImprovements.mockResolvedValue(
      projectPage(1, { version: 2, evidence: "根拠\n\n他の追記" })
    );
    await state.evidenceEditor.refreshLatest();
    expect(state.selectedImprovement.value.evidence).toBe("根拠\n\n他の追記");
    expect(state.evidenceEditor.needsRefresh.value).toBe(false);
    await state.evidenceEditor.save(submission(state));
    expect(mocks.appendEvidence.mock.calls.map((call) => call[2].version)).toEqual([1, 2]);
    expect(mocks.appendEvidence.mock.calls[0][2].commandKey).not.toBe(
      mocks.appendEvidence.mock.calls[1][2].commandKey
    );
  });
  it("根拠と状態の編集を同時に開かない", async () => {
    const state = await openEditor();
    state.statusEditor.open();
    expect(state.statusEditor.isOpen.value).toBe(false);
    state.evidenceEditor.cancel();
    state.statusEditor.open();
    state.evidenceEditor.open();
    expect(state.statusEditor.isOpen.value).toBe(true);
    expect(state.evidenceEditor.isOpen.value).toBe(false);
  });
  it("Project切替後の遅い完了は新しい追記のbusyと対象を変更しない", async () => {
    const state = await openEditor(),
      first = deferred(),
      second = deferred();
    mocks.appendEvidence.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const oldSave = state.evidenceEditor.save(submission(state));
    state.projectId.value = 3;
    await flushPromises();
    state.openDetail(state.page.value.improvements[0]);
    state.evidenceEditor.open();
    const newSave = state.evidenceEditor.save(submission(state));
    first.resolve(issue);
    await oldSave;
    expect(state.evidenceEditor.isBusy.value).toBe(true);
    expect(state.selectedImprovement.value.projectId).toBe(3);
    second.resolve(issue);
    await newSave;
    expect(state.evidenceEditor.isBusy.value).toBe(false);
  });
});
