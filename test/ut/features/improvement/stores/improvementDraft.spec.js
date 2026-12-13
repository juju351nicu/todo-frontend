import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useImprovementDraftStore } from "@/features/improvement/stores/improvementDraft";
const content = {
  title: "改善",
  detail: "出所と現象",
  evidence: "非公開の根拠",
  wasTruncated: false,
};
let user, drafts;
beforeEach(() => {
  setActivePinia(createPinia());
  user = useUserStore();
  user.setSessionUser({
    accountId: 1,
    username: "test",
    displayName: "利用者",
    roleCodes: [],
    permissionCodes: ["TASK_READ", "TASK_CREATE", "PROJECT_READ"],
  });
  drafts = useImprovementDraftStore();
});
describe("本人の改善課題下書き", () => {
  it("識別子へ本文を含めず、入力と返却値を独立copyにする", () => {
    const original = { ...content };
    const key = drafts.createDraft(original);
    original.evidence = "変更";
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(key).not.toContain(content.evidence);
    const loaded = drafts.peekDraft(key);
    expect(loaded).toEqual(content);
    loaded.title = "別の編集";
    expect(drafts.peekDraft(key)).toEqual(content);
    drafts.discardDraft(key);
    expect(drafts.peekDraft(key)).toBeNull();
  });
  it.each([undefined, null, [], {}, "wrong"])("別のquery値%jでは取得も破棄もしない", (key) => {
    const actual = drafts.createDraft(content);
    expect(drafts.peekDraft(key)).toBeNull();
    drafts.discardDraft(key);
    expect(drafts.peekDraft(actual)).toEqual(content);
  });
  it.each(["TASK_READ", "TASK_CREATE", "PROJECT_READ", "account"])(
    "%sの変更では保持入力を破棄し、回復しても戻さない",
    (changed) => {
      const key = drafts.createDraft(content);
      if (changed === "account") user.accountId = 2;
      else
        user.permissionCodes = user.permissionCodes.filter((permission) => permission !== changed);
      expect(drafts.peekDraft(key)).toBeNull();
      user.accountId = 1;
      user.permissionCodes = ["TASK_READ", "TASK_CREATE", "PROJECT_READ"];
      expect(drafts.peekDraft(key)).toBeNull();
    }
  );
  it("失敗した遷移の旧key破棄で新しい下書きを消さない", () => {
    const old = drafts.createDraft(content);
    const key = drafts.createDraft({ ...content, title: "新しい入力" });
    drafts.discardDraft(old);
    expect(drafts.peekDraft(key).title).toBe("新しい入力");
  });
  it("参照・登録権限がない状態では本文を保持しない", () => {
    user.permissionCodes = ["TASK_READ", "PROJECT_READ"];
    expect(drafts.createDraft(content)).toBeNull();
  });
  it("登録先・製品・分類を引継ぎ内容へ含めない", () => {
    const key = drafts.createDraft({
      ...content,
      productKey: "OPTIMUS_MAIN",
      projectId: 1,
      kind: "BUG",
    });
    expect(drafts.peekDraft(key)).toEqual(content);
  });
});
