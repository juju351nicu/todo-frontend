// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import AgentWorkVerificationDetails from "@/features/agent-work/components/AgentWorkVerificationDetails.vue";
import { mountWithUi } from "../../../support/mountWithUi";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});
describe("保存された検証条件の表示", () => {
  it("旧記録を検証済み範囲へ推測せず未記録と表示する", () => {
    wrapper = mountWithUi(AgentWorkVerificationDetails);
    expect(wrapper.text()).toBe("検証条件は未記録です。");
  });
  it("範囲と条件と制限を表示しHTMLや外部参照を実行しない", () => {
    const literal = "<img src=x onerror=alert(1)>";
    wrapper = mountWithUi(AgentWorkVerificationDetails, {
      props: {
        context: {
          scopeCodes: ["COMPONENT_SCENE", "MOCK_API"],
          conditions: "320px",
          limitations: literal,
        },
      },
    });
    expect(wrapper.text()).toContain("部品・親子scene");
    expect(wrapper.text()).toContain("合成API");
    expect(wrapper.text()).toContain("320px");
    expect(wrapper.text()).toContain(literal);
    expect(wrapper.find("img").exists()).toBe(false);
  });
});
