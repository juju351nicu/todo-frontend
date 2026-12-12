// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import ImprovementCreateForm from "@/features/improvement/components/ImprovementCreateForm.vue";
import { mountWithUi } from "../../../support/mountWithUi";
const wrappers = [];
const mountForm = (overrides = {}) => {
  const wrapper = mountWithUi(ImprovementCreateForm, {
    props: {
      projectId: 1,
      editorKey: 8,
      canWrite: true,
      isBusy: false,
      errorMessages: [],
      ...overrides,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
};
const fill = async (wrapper) => {
  await wrapper.findAll('input[type="text"]')[0].setValue("不便な操作");
  await wrapper.findAll("textarea")[0].setValue("期待する動作");
  await wrapper.findAll("textarea")[1].setValue("再現する手順");
};
const save = (wrapper) =>
  wrapper.findAll("button").find((button) => button.text().includes("改善課題を保存"));
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));
describe("改善課題の新規登録入力", () => {
  it("自動キーと現在の登録先・入力期間を渡し、親propsを変更しない", async () => {
    const wrapper = mountForm();
    await fill(wrapper);
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toEqual({
      projectId: 1,
      editorKey: 8,
      improvementKey: expect.stringMatching(/^ISSUE-[A-F0-9-]{36}$/),
      kind: "BUG",
      title: "不便な操作",
      detail: "期待する動作",
      evidence: "再現する手順",
    });
    expect(wrapper.props("projectId")).toBe(1);
  });
  it("未記入・空白・上限超過と不正キーではsubmit通知を送らない", async () => {
    const wrapper = mountForm();
    await wrapper.get("form").trigger("submit");
    await fill(wrapper);
    await wrapper.findAll("textarea")[1].setValue("　 ");
    await wrapper.get("form").trigger("submit");
    await fill(wrapper);
    await wrapper.findAll("textarea")[0].setValue("長".repeat(4001));
    await wrapper.get("form").trigger("submit");
    await fill(wrapper);
    await wrapper.findAll('input[type="text"]')[1].setValue("invalid");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(save(wrapper).attributes("disabled")).toBeDefined();
    expect(wrapper.findAll('input[type="text"]')[0].attributes("maxlength")).toBe("120");
    expect(wrapper.get("textarea").attributes("maxlength")).toBe("4000");
  });
  it.each([{ isBusy: true }, { canWrite: false }])(
    "処理中/権限なし(%#)では保存しない",
    async (condition) => {
      const wrapper = mountForm();
      await fill(wrapper);
      await wrapper.setProps(condition);
      await wrapper.get("form").trigger("submit");
      expect(save(wrapper).attributes("disabled")).toBeDefined();
      expect(wrapper.emitted("save")).toBeUndefined();
    }
  );
  it("入力期間を変更すると前の本文を捨て、新しいキーを生成する", async () => {
    const wrapper = mountForm();
    await fill(wrapper);
    const previous = wrapper.findAll('input[type="text"]')[1].element.value;
    await wrapper.setProps({ projectId: 2, editorKey: 9 });
    expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe("");
    expect(wrapper.findAll('input[type="text"]')[1].element.value).not.toBe(previous);
    await fill(wrapper);
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toMatchObject({ projectId: 2, editorKey: 9 });
  });
  it("エラー本文はtextで表示し、busyの取消を無視する", async () => {
    const wrapper = mountForm({ isBusy: true, errorMessages: ["<img src=x onerror=alert(1)>"] });
    const cancel = wrapper
      .findAll("button")
      .find((button) => button.text().includes("登録を取り消す"));
    expect(cancel.attributes("type")).toBe("button");
    await cancel.trigger("click");
    expect(wrapper.emitted("cancel")).toBeUndefined();
    expect(wrapper.find("img").exists()).toBe(false);
    await wrapper.setProps({ isBusy: false });
    await cancel.trigger("click");
    expect(wrapper.emitted("cancel")).toEqual([[]]);
  });
});
