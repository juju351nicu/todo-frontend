// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import ImprovementEvidenceForm from "@/features/improvement/components/ImprovementEvidenceForm.vue";
import { mountWithUi } from "../../../support/mountWithUi";
const issue = { projectId: 1, improvementId: 10, version: 3, evidence: "初期根拠" };
const wrappers = [];
const render = (overrides = {}) => {
  const wrapper = mountWithUi(ImprovementEvidenceForm, {
    props: {
      improvement: { ...issue },
      editorKey: 8,
      canWrite: true,
      isBusy: false,
      needsRefresh: false,
      errorMessages: [],
      previousDraft: null,
      ...overrides,
    },
  });
  wrappers.push(wrapper);
  return wrapper;
};
const button = (wrapper, text) =>
  wrapper.findAll("button").find((entry) => entry.text().includes(text));
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));
describe("現在の根拠へ追加分だけを渡すform", () => {
  it("初期本文を変えず追加分と現在の識別子を通知する", async () => {
    const wrapper = render();
    expect(wrapper.get("textarea").element.value).toBe("");
    expect(wrapper.get("textarea").attributes("maxlength")).toBe("3994");
    await wrapper.get("textarea").setValue("検証結果を追加");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [{ projectId: 1, improvementId: 10, version: 3, editorKey: 8, evidence: "検証結果を追加" }],
    ]);
    expect(wrapper.props("improvement").evidence).toBe("初期根拠");
  });
  it.each([{ canWrite: false }, { isBusy: true }, { needsRefresh: true }])(
    "保存不可条件%sではnative submitも拒否する",
    async (condition) => {
      const wrapper = render(condition);
      await wrapper.get("textarea").setValue("追加");
      await wrapper.get("form").trigger("submit");
      expect(wrapper.emitted("save")).toBeUndefined();
      expect(button(wrapper, "根拠を追加").attributes("disabled")).toBeDefined();
    }
  );
  it("空欄・結合後の上限超過と上限到達を拒否する", async () => {
    const wrapper = render({ improvement: { ...issue, evidence: "a".repeat(3996) } });
    await wrapper.get("form").trigger("submit");
    await wrapper.get("textarea").setValue("123");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    await wrapper.setProps({ improvement: { ...issue, version: 4, evidence: "a".repeat(4000) } });
    expect(wrapper.get("textarea").attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("文字数上限");
  });
  it("競合前の追加分だけを復元し古いversionを持ち込まない", async () => {
    const wrapper = render({
      previousDraft: {
        evidence: "保存前の追加分",
        version: 0,
        improvementId: 999,
        projectId: 999,
        editorKey: 0,
      },
    });
    await button(wrapper, "保存していた入力を復元").trigger("click");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toEqual({
      projectId: 1,
      improvementId: 10,
      version: 3,
      editorKey: 8,
      evidence: "保存前の追加分",
    });
  });
  it("最新本文で残量が減っても復元した追加分を切らず保存を止める", async () => {
    const wrapper = render({
      improvement: { ...issue, version: 4, evidence: "a".repeat(3997) },
      previousDraft: { evidence: "保持する入力" },
    });
    await button(wrapper, "保存していた入力を復元").trigger("click");
    expect(wrapper.get("textarea").element.value).toBe("保持する入力");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(button(wrapper, "根拠を追加").attributes("disabled")).toBeDefined();
    await wrapper.get("textarea").setValue("追");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toMatchObject({ version: 4, evidence: "追" });
  });
});
