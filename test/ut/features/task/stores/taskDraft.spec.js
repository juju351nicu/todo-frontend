import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useUserStore } from "@/features/auth/stores/user";
import { useTaskDraftStore } from "@/features/task/stores/taskDraft";
const session = (accountId = 1) => ({
  accountId,
  username: "test",
  displayName: "利用者",
  roleCodes: [],
  permissionCodes: ["TASK_READ", "TASK_CREATE"],
});
let user;
let drafts;
beforeEach(() => {
  setActivePinia(createPinia());
  user = useUserStore();
  user.setSessionUser(session());
  drafts = useTaskDraftStore();
});
describe("画面間の改善Task下書き", () => {
  it("本文をURL識別子に含めず、copyした入力を一度だけ返す", () => {
    const content = { title: "改善", detail: "非公開の根拠" };
    const key = drafts.createDraft(3, content);
    content.detail = "変更";
    expect(key).not.toContain("根拠");
    expect(drafts.takeDraft(key, 3)).toEqual({ title: "改善", detail: "非公開の根拠" });
    expect(drafts.takeDraft(key, 3)).toBeNull();
  });
  it("別keyや別Projectでは取得も消費もしない", () => {
    const key = drafts.createDraft(3, { title: "A", detail: "B" });
    expect(drafts.takeDraft("other", 3)).toBeNull();
    expect(drafts.takeDraft(key, 4)).toBeNull();
    expect(drafts.takeDraft(key, 3)).toEqual({ title: "A", detail: "B" });
  });
  it("account変更で以前の利用者の下書きを消す", () => {
    const key = drafts.createDraft(3, { title: "A", detail: "B" });
    user.setSessionUser(session(2));
    expect(drafts.takeDraft(key, 3)).toBeNull();
  });
  it("同じaccountへ再ログインしても古い下書きを復元しない", () => {
    const key = drafts.createDraft(3, { title: "A", detail: "B" });
    user.clearSession();
    user.setSessionUser(session());
    expect(drafts.takeDraft(key, 3)).toBeNull();
  });
  it.each(["TASK_READ", "TASK_CREATE"])(
    "%s喪失後に権限を戻しても下書きを復元しない",
    (permission) => {
      const key = drafts.createDraft(3, { title: "A", detail: "B" });
      user.permissionCodes = user.permissionCodes.filter((code) => code !== permission);
      user.permissionCodes = ["TASK_READ", "TASK_CREATE"];
      expect(drafts.takeDraft(key, 3)).toBeNull();
    }
  );
  it("遷移失敗した旧keyの破棄は新しい下書きを消さない", () => {
    const old = drafts.createDraft(3, { title: "old", detail: "old" });
    const key = drafts.createDraft(3, { title: "new", detail: "new" });
    drafts.discardDraft(old);
    expect(drafts.takeDraft(key, 3)?.title).toBe("new");
  });
  it("権限なしと不正Projectでは下書きを作らない", () => {
    expect(drafts.createDraft(0, { title: "A", detail: "B" })).toBeNull();
    expect(drafts.createDraft(1.5, { title: "A", detail: "B" })).toBeNull();
    user.permissionCodes = [];
    expect(drafts.createDraft(3, { title: "A", detail: "B" })).toBeNull();
  });
});
