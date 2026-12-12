// @vitest-environment happy-dom
import { productCatalog } from "../../product/fixtures";
import { afterEach, describe, expect, it } from "vitest";
import ImprovementProductForm from "@/features/improvement/components/ImprovementProductForm.vue";
import { mountWithUi } from "../../../support/mountWithUi";
const wrappers = [];
const improvement = { projectId: 1, improvementId: 10, version: 3 };
const mountForm = (overrides = {}) => {
  const wrapper = mountWithUi(ImprovementProductForm, {
    props: {
      improvement: { ...improvement },
      products: productCatalog().products,
      productKey: "UNASSIGNED",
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
  wrapper.findAll("button").find((candidate) => candidate.text().includes(text));
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()));
describe("現在対象の製品form", () => {
  it("work-toolsを選択肢に表示し現在versionと一緒に保存通知へ渡す", async () => {
    const wrapper = mountForm();
    const select = wrapper.getComponent({ name: "Select" });
    expect(select.props("items")).toContainEqual({ value: "WORK_TOOLS", label: "work-tools" });
    select.vm.$emit("update:modelValue", "WORK_TOOLS");
    await wrapper.vm.$nextTick();
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [{ ...improvement, editorKey: 8, productKey: "WORK_TOOLS" }],
    ]);
  });
  it("選択した製品を現在の識別子・version・編集期間と一緒に通知する", async () => {
    const wrapper = mountForm();
    wrapper.getComponent({ name: "Select" }).vm.$emit("update:modelValue", "OPTIMUS_MAIN");
    await wrapper.vm.$nextTick();
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [{ ...improvement, editorKey: 8, productKey: "OPTIMUS_MAIN" }],
    ]);
    expect(wrapper.props("productKey")).toBe("UNASSIGNED");
  });
  it.each([{ canWrite: false }, { isBusy: true }, { needsRefresh: true }])(
    "保存禁止条件%sでは通知しない",
    async (condition) => {
      const wrapper = mountForm(condition);
      expect(button(wrapper, "対象製品を保存").attributes("disabled")).toBeDefined();
      await wrapper.get("form").trigger("submit");
      expect(wrapper.emitted("save")).toBeUndefined();
    }
  );
  it("競合前の選択を復元しても古い識別子やversionは戻さない", async () => {
    const wrapper = mountForm({
      previousDraft: {
        projectId: 999,
        improvementId: 999,
        version: 0,
        editorKey: 0,
        productKey: "OPTIMUS_EDI",
      },
    });
    await button(wrapper, "保存していた入力を復元").trigger("click");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [{ ...improvement, editorKey: 8, productKey: "OPTIMUS_EDI" }],
    ]);
    expect(wrapper.emitted("restore")).toEqual([[]]);
  });
  it("最新の製品・versionへ変わると確定値から入力を作り直す", async () => {
    const wrapper = mountForm();
    await wrapper.setProps({
      improvement: { ...improvement, version: 4 },
      productKey: "WORK_MANAGEMENT",
      editorKey: 9,
    });
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toMatchObject({
      version: 4,
      editorKey: 9,
      productKey: "WORK_MANAGEMENT",
    });
  });
  it("未知製品は保存せず最新状態の確認は非submitで親へ通知する", async () => {
    const wrapper = mountForm({ productKey: "UNKNOWN", needsRefresh: true });
    await button(wrapper, "最新状態を確認").trigger("click");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("refresh")).toEqual([[]]);
    expect(wrapper.emitted("save")).toBeUndefined();
  });
});
