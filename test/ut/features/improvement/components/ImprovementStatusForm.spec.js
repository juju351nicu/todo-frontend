// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import ImprovementStatusForm from "@/features/improvement/components/ImprovementStatusForm.vue";
import { mountWithUi } from "../../../support/mountWithUi";

const improvement = {
  projectId: 1,
  improvementId: 10,
  statusCode: "OPEN",
  resolution: "現在の対応結果",
  version: 3,
};
const wrappers = [];
const mountForm = (overrides = {}) => {
  const wrapper = mountWithUi(ImprovementStatusForm, {
    props: {
      improvement: { ...improvement },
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

describe("改善課題の現在対象に結び付く対応状況form", () => {
  it("入力を現在の課題ID・version・編集期間と一緒に通知する", async () => {
    const wrapper = mountForm();
    wrapper.getComponent({ name: "Select" }).vm.$emit("update:modelValue", "RESOLVED");
    await wrapper.vm.$nextTick();
    await wrapper.get("textarea").setValue("検証結果を記録");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [
        {
          projectId: 1,
          improvementId: 10,
          version: 3,
          editorKey: 8,
          statusCode: "RESOLVED",
          resolution: "検証結果を記録",
        },
      ],
    ]);
    expect(wrapper.props("improvement").resolution).toBe("現在の対応結果");
  });
  it("解決の空白本文と上限超過はnative submit通知でも拒否する", async () => {
    const wrapper = mountForm({
      improvement: { ...improvement, statusCode: "RESOLVED", resolution: "　 " },
    });
    expect(button(wrapper, "対応状況を保存").attributes("disabled")).toBeDefined();
    await wrapper.get("form").trigger("submit");
    await wrapper.get("textarea").setValue("長".repeat(4001));
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.get("textarea").attributes("maxlength")).toBe("4000");
  });
  it.each([{ canWrite: false }, { isBusy: true }, { needsRefresh: true }])(
    "権限・処理中・最新確認の条件%sでは保存しない",
    async (condition) => {
      const wrapper = mountForm(condition);
      expect(button(wrapper, "対応状況を保存").attributes("disabled")).toBeDefined();
      expect(wrapper.get("textarea").attributes("disabled")).toBeDefined();
      await wrapper.get("form").trigger("submit");
      expect(wrapper.emitted("save")).toBeUndefined();
    }
  );
  it("競合前の入力を復元しても古い識別子・version・編集期間を持ち込まない", async () => {
    const wrapper = mountForm({
      previousDraft: {
        statusCode: "RESOLVED",
        resolution: "保存しようとした結果",
        projectId: 999,
        improvementId: 999,
        version: 0,
        editorKey: 0,
      },
    });
    await button(wrapper, "保存していた入力を復元").trigger("click");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("restore")).toEqual([[]]);
    expect(wrapper.emitted("save")[0][0]).toEqual({
      projectId: 1,
      improvementId: 10,
      version: 3,
      editorKey: 8,
      statusCode: "RESOLVED",
      resolution: "保存しようとした結果",
    });
  });
  it("最新状態の確認buttonは非submitで、取得だけを親へ通知する", async () => {
    const wrapper = mountForm({ needsRefresh: true });
    const refresh = button(wrapper, "最新状態を確認");
    expect(refresh.attributes("type")).toBe("button");
    await refresh.trigger("click");
    expect(wrapper.emitted("refresh")).toEqual([[]]);
    expect(wrapper.emitted("save")).toBeUndefined();
  });
  it("親が最新versionと編集期間へ変えた場合は新しい確定値からformを作る", async () => {
    const wrapper = mountForm();
    await wrapper.get("textarea").setValue("入力途中");
    await wrapper.setProps({
      improvement: { ...improvement, version: 4, resolution: "最新の結果" },
      editorKey: 9,
    });
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toMatchObject({
      version: 4,
      editorKey: 9,
      resolution: "最新の結果",
    });
  });
});
