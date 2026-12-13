// @vitest-environment happy-dom
import { productCatalog } from "../../product/fixtures";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import { flushPromises } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementDraftStore } from "@/features/improvement/stores/improvementDraft";
import { UNASSIGNED_PRODUCT } from "@/features/product/utils/product";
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
const setupPage = async (readDraftKey, clearDraftLink) => {
  scope = effectScope();
  const state = scope.run(() => useImprovementPage(undefined, readDraftKey, clearDraftLink));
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

const catalogPage = (rows = []) => ({
  ...currentPage(rows),
  productCatalog: productCatalog(),
  productKeysByImprovementId: {},
});
describe("課題登録と現在の製品の同時保存", () => {
  it("有効な製品だけを本文に含め、入力期間の識別子をAPIへ渡さない", async () => {
    mocks.getImprovements.mockResolvedValue(catalogPage());
    const state = await setupPage();
    state.creation.open();
    mocks.getImprovements.mockResolvedValue({
      ...catalogPage([issue]),
      productKeysByImprovementId: { 40: "OPTIMUS_EDI" },
    });
    await state.creation.save(submission(state, { productKey: "OPTIMUS_EDI" }));
    expect(mocks.record).toHaveBeenCalledExactlyOnceWith(1, {
      improvementKey: "UI-ONE",
      kind: "BUG",
      title: "課題",
      detail: "現象",
      evidence: "根拠",
      productKey: "OPTIMUS_EDI",
      commandKey: expect.any(String),
    });
    expect(state.getProductLabel(state.selectedImprovement.value.improvementId)).toBe(
      "Optimus EDI"
    );
  });
  it("現在の有効製品フィルターだけを登録時の初期選択にする", async () => {
    mocks.getImprovements.mockResolvedValue(catalogPage());
    const state = await setupPage();
    state.productFilter.value = "OPTIMUS_EDI";
    await flushPromises();
    expect(state.creation.initialProductKey.value).toBe("OPTIMUS_EDI");
    state.page.value.productCatalog.products.find(
      (product) => product.productKey === "OPTIMUS_EDI"
    ).active = false;
    expect(state.creation.initialProductKey.value).toBe("UNASSIGNED");
  });
  it.each(["UNKNOWN", "OPTIMUS_EDI"])(
    "未取得の製品(%s)を指定した通知を保存しない",
    async (productKey) => {
      const state = await setupPage();
      state.creation.open();
      await state.creation.save(submission(state, { productKey }));
      expect(mocks.record).not.toHaveBeenCalled();
      expect(state.creation.errorMessages.value.join()).toContain("対象製品");
    }
  );
  it("一覧の更新中は保存せず、更新後に無効となった製品も拒否する", async () => {
    mocks.getImprovements.mockResolvedValue(catalogPage());
    const state = await setupPage();
    state.creation.open();
    const pending = deferred();
    mocks.getImprovements.mockReturnValueOnce(pending.promise);
    const refreshing = state.reloadProducts();
    await state.creation.save(submission(state, { productKey: "OPTIMUS_EDI" }));
    expect(mocks.record).not.toHaveBeenCalled();
    const loaded = catalogPage();
    loaded.productCatalog.products.find((product) => product.productKey === "OPTIMUS_EDI").active =
      false;
    pending.resolve(loaded);
    await refreshing;
    expect(state.creation.isOpen.value).toBe(true);
    await state.creation.save(submission(state, { productKey: "OPTIMUS_EDI" }));
    expect(mocks.record).not.toHaveBeenCalled();
  });
  it("同一製品の再送は同じcommandで、製品の変更時だけ新commandへ切り替える", async () => {
    mocks.getImprovements.mockResolvedValue(catalogPage());
    const state = await setupPage();
    state.creation.open();
    mocks.record.mockRejectedValue(new TypeError("network"));
    await state.creation.save(submission(state, { productKey: "OPTIMUS_EDI" }));
    await state.creation.save(submission(state, { productKey: "OPTIMUS_EDI" }));
    expect(mocks.record.mock.calls[1]).toEqual(mocks.record.mock.calls[0]);
    await state.creation.save(submission(state, { productKey: "OPTIMUS_MAIN" }));
    expect(mocks.record.mock.calls[2][1].commandKey).not.toBe(
      mocks.record.mock.calls[0][1].commandKey
    );
    expect(mocks.record.mock.calls[2][1].productKey).toBe("OPTIMUS_MAIN");
  });
  it("製品指定なしでは既存の登録本文を保ち、400では再取得の操作を案内する", async () => {
    const state = await setupPage();
    state.creation.open();
    mocks.record.mockRejectedValue(new ImprovementApiError(400, null));
    await state.creation.save(submission(state, { productKey: "UNASSIGNED" }));
    expect(mocks.record.mock.calls[0][1]).not.toHaveProperty("productKey");
    expect(state.creation.errorMessages.value.join()).toContain("製品一覧を更新");
    expect(state.creation.isOpen.value).toBe(true);
  });
});

const sourceDraft = {
  title: "AI記録の改善",
  detail: "元の作業製品: Optimus Main",
  evidence: "保存された根拠",
  wasTruncated: false,
};
describe("本人のAI記録を改善課題へ引き継ぐ", () => {
  it("取得だけでは開閉・POSTせず、明示操作後は元製品を登録先製品にしない", async () => {
    const store = useImprovementDraftStore();
    const key = store.createDraft(sourceDraft);
    mocks.getImprovements.mockResolvedValue({
      ...currentPage(),
      productCatalog: productCatalog(),
      productKeysByImprovementId: {},
    });
    const state = await setupPage(() => key);
    expect(state.creation.isOpen.value).toBe(false);
    expect(mocks.record).not.toHaveBeenCalled();
    expect(state.creation.sourceDraft.value).toEqual(sourceDraft);
    state.productFilter.value = "OPTIMUS_MAIN";
    await flushPromises();
    expect(state.productFilter.value).toBe("OPTIMUS_MAIN");
    state.creation.open();
    expect(state.creation.initialDraft.value).toEqual(sourceDraft);
    expect(state.creation.initialProductKey.value).toBe(UNASSIGNED_PRODUCT);
  });
  it("Project変更では元入力を再確認でき、明示取消では破棄する", async () => {
    const store = useImprovementDraftStore();
    const key = store.createDraft(sourceDraft);
    const state = await setupPage(() => key);
    state.creation.open();
    state.projectId.value = 2;
    await flushPromises();
    expect(state.creation.isOpen.value).toBe(false);
    expect(store.peekDraft(key)).toEqual(sourceDraft);
    state.creation.open();
    expect(state.creation.initialDraft.value).toEqual(sourceDraft);
    state.creation.cancel();
    expect(store.peekDraft(key)).toBeNull();
    expect(state.creation.draftUnavailable.value).toBe(false);
  });
  it("通信失敗では保持して同じcommandで再送し、受理後は再利用しない", async () => {
    const store = useImprovementDraftStore();
    const key = store.createDraft(sourceDraft);
    const state = await setupPage(() => key);
    state.creation.open();
    mocks.record.mockRejectedValueOnce(new Error("offline"));
    await state.creation.save(submission(state));
    expect(store.peekDraft(key)).toEqual(sourceDraft);
    mocks.getImprovements.mockResolvedValue(currentPage([issue]));
    await state.creation.save(submission(state));
    expect(mocks.record.mock.calls[0]).toEqual(mocks.record.mock.calls[1]);
    expect(store.peekDraft(key)).toBeNull();
    expect(state.creation.draftUnavailable.value).toBe(false);
  });
  it("query切替で前の入力期間を失効させ、新しい下書きを保持する", async () => {
    const store = useImprovementDraftStore();
    const key = ref(store.createDraft(sourceDraft));
    const state = await setupPage(() => key.value);
    state.creation.open();
    const old = submission(state);
    key.value = store.createDraft({ ...sourceDraft, title: "次の記録" });
    expect(state.creation.isOpen.value).toBe(false);
    await state.creation.save(old);
    expect(mocks.record).not.toHaveBeenCalled();
    state.creation.open();
    expect(state.creation.initialDraft.value.title).toBe("次の記録");
  });
  it("他のkeyや再読み込みで本文がなければ欠落を案内し、自動POSTしない", async () => {
    const state = await setupPage(() => "unknown");
    expect(state.creation.sourceDraft.value).toBeNull();
    expect(state.creation.draftUnavailable.value).toBe(true);
    state.creation.open();
    expect(state.creation.initialDraft.value).toBeNull();
    expect(mocks.record).not.toHaveBeenCalled();
  });
});

it("確認済みの下書き識別子を除いても、保存結果の詳細と通知を閉じない", async () => {
  const store = useImprovementDraftStore();
  const key = ref(store.createDraft(sourceDraft));
  const clearLink = vi.fn((expected) => {
    expect(key.value).toBe(expected);
    key.value = undefined;
  });
  const state = await setupPage(() => key.value, clearLink);
  state.creation.open();
  mocks.getImprovements.mockResolvedValue(currentPage([issue]));
  await state.creation.save(submission(state));
  expect(clearLink).toHaveBeenCalledTimes(1);
  expect(state.selectedImprovement.value.improvementId).toBe(issue.improvementId);
  expect(state.noticeMessage.value).toContain("記録しました");
  expect(state.creation.draftUnavailable.value).toBe(false);
});

it("取消は本人のURL識別子を除き、新しい手入力へ出所を残さない", async () => {
  const store = useImprovementDraftStore();
  const key = ref(store.createDraft(sourceDraft));
  const clearLink = vi.fn(() => {
    key.value = undefined;
  });
  const state = await setupPage(() => key.value, clearLink);
  state.creation.open();
  state.creation.cancel();
  expect(clearLink).toHaveBeenCalledTimes(1);
  expect(state.creation.draftUnavailable.value).toBe(false);
  state.creation.open();
  expect(state.creation.initialDraft.value).toBeNull();
  expect(mocks.record).not.toHaveBeenCalled();
});
