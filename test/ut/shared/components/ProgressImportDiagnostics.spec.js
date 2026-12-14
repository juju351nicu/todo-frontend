// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import ProgressImportDiagnostics from "@/shared/components/ProgressImportDiagnostics.vue";
import { savedImportDiagnosticsFixture } from "../../../fixtures/importDiagnostics";
import { mountWithUi } from "../../support/mountWithUi";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});
describe("保存時のimport宣言診断", () => {
  it.each(["OPTIMUS_NUXT_UI_V2", "OPTIMUS_NUXT_UI_V3"])(
    "%sの出所・分類・明示0件を表示しprop更新で古い診断を残さない",
    async (schemaId) => {
      wrapper = mountWithUi(ProgressImportDiagnostics, {
        props: {
          measurementId: 313,
          schemaId,
          diagnostics: savedImportDiagnosticsFixture(),
        },
      });
      await wrapper.get("button").trigger("click");
      expect(wrapper.text()).toContain("採点や実行時の使用状況には変換しません");
      expect(wrapper.text()).toContain("HEAD " + "a".repeat(40));
      expect(wrapper.text()).toContain("明示type指定の宣言先 1件");
      expect(wrapper.text()).toContain("vuetify/lib/composables/form.js");
      expect(wrapper.text()).toContain("値形式の宣言先 0件");
      expect(wrapper.text()).not.toContain("未記録");
      await wrapper.setProps({ diagnostics: null });
      expect(wrapper.text()).toContain("未記録");
      expect(wrapper.text()).not.toContain("vuetify/lib/composables/form.js");
      expect(wrapper.text()).not.toContain("値形式の宣言先 0件");
    }
  );
  it("未対応のschemaを診断済みとして表示しない", () => {
    wrapper = mountWithUi(ProgressImportDiagnostics, {
      props: {
        measurementId: 1,
        schemaId: "OTHER",
        diagnostics: savedImportDiagnosticsFixture(),
      },
    });
    expect(wrapper.text()).not.toContain("transform");
  });
});
