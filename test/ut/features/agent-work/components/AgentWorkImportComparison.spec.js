// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import AgentWorkImportComparison from "@/features/agent-work/components/AgentWorkImportComparison.vue";
import { mountWithUi } from "../../../support/mountWithUi";
import { savedImportDiagnosticsFixture } from "../../../../fixtures/importDiagnostics";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});
const measurement = (measurementId, overrides = {}) => ({
  measurementId,
  projectId: 1,
  taskId: 1125,
  schemaId: "OPTIMUS_NUXT_UI_V2",
  previousProgressPercent: 82.07,
  progressPercent: 82.07,
  recordedAt: "2026-12-13T14:00:00Z",
  importDiagnostics: savedImportDiagnosticsFixture(),
  ...overrides,
});
describe("レポートのimport差分表示", () => {
  it("取得済みの二計測を表示し、応答差替えと最新欠落で古い出所を残さない", async () => {
    wrapper = mountWithUi(AgentWorkImportComparison, {
      props: { measurements: [measurement(313)], latestMeasurements: [measurement(321)] },
    });
    expect(wrapper.text()).toContain("表示中の計測 #313 → #321");
    expect(wrapper.text()).toContain("値形式の宣言先 0件 → 0件");
    await wrapper.setProps({
      measurements: [measurement(400, { taskId: 1150 })],
      latestMeasurements: null,
    });
    expect(wrapper.text()).not.toContain("#313");
    expect(wrapper.text()).not.toContain("#321");
    expect(wrapper.text()).not.toContain("HEAD");
    expect(wrapper.text()).toContain("二計測が必要");
    await wrapper.setProps({
      latestMeasurements: [measurement(410, { taskId: 1150, importDiagnostics: null })],
    });
    expect(wrapper.text()).toContain("未記録");
    expect(wrapper.text()).not.toContain("0件 → 0件");
  });
  it("空の応答で0件の差分を捏造しない", () => {
    wrapper = mountWithUi(AgentWorkImportComparison, { props: { measurements: [] } });
    expect(wrapper.findAll('[role="combobox"]')).toHaveLength(0);
    expect(wrapper.text()).toContain("二計測が必要");
    expect(wrapper.text()).not.toContain("0件 → 0件");
  });
});
