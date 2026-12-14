// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import ProgressMeasurementScore from "@/shared/components/ProgressMeasurementScore.vue";
import { mountWithUi } from "../../support/mountWithUi";
import { savedProgressScoreFixture } from "../../../fixtures/progressScore";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});
const mountScore = (score, schemaId = "OPTIMUS_NUXT_UI_V2") =>
  mountWithUi(ProgressMeasurementScore, {
    props: { measurementId: 302, schemaId, score },
  });
describe("保存済み採点の展開表示", () => {
  it("V3の保存済み採点を同じ内訳として表示する", () => {
    wrapper = mountScore(savedProgressScoreFixture(), "OPTIMUS_NUXT_UI_V3");
    expect(wrapper.find("details").exists()).toBe(true);
    expect(wrapper.text()).toContain("獲得 70 / 100点");
  });
  it.each([undefined, null])("旧記録や欠落を0点と表示しない", (score) => {
    wrapper = mountScore(score);
    expect(wrapper.text()).toContain("0点ではありません");
    expect(wrapper.find("details").exists()).toBe(false);
    expect(wrapper.find('[role="progressbar"]').exists()).toBe(false);
  });
  it("未知schemaは現在の意味づけをせず未対応と表示する", () => {
    wrapper = mountScore(savedProgressScoreFixture(), "FUTURE");
    expect(wrapper.find("details").exists()).toBe(false);
  });
  it("合計・部分点・0点の配点を表示し展開だけでは更新を通知しない", async () => {
    const saved = savedProgressScoreFixture();
    wrapper = mountScore(saved);
    expect(wrapper.get("summary").text()).toBe("計測#302の採点内訳");
    expect(wrapper.text()).toContain("獲得 70 / 100点・未獲得 30点");
    expect(wrapper.text()).toContain("35 / 45点・未獲得 10点");
    expect(wrapper.text()).toContain("旧CSS・配置整理");
    const bars = wrapper.findAll('[role="progressbar"]');
    expect(bars).toHaveLength(7);
    expect(bars[1].attributes("aria-valuenow")).toBe("35");
    expect(bars[1].attributes("aria-valuemax")).toBe("45");
    expect(bars[4].attributes("aria-valuenow")).toBe("0");
    await wrapper.get("summary").trigger("click");
    expect(wrapper.emitted("update:score")).toBeUndefined();
    expect(saved).toEqual(savedProgressScoreFixture());
    expect(wrapper.text()).toContain("Main・EDIを合わせた");
    expect(wrapper.text()).toContain("Work Managementの改善件数");
  });
  it("未知の区分に含まれるHTMLを実行しない", () => {
    const saved = savedProgressScoreFixture();
    saved.parts[0].criterionCode = "<img src=x onerror=alert(1)>";
    wrapper = mountScore(saved);
    expect(wrapper.text()).toContain(saved.parts[0].criterionCode);
    expect(wrapper.find("img").exists()).toBe(false);
  });
});
