// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import AgentWorkEvidenceText from "@/features/agent-work/components/AgentWorkEvidenceText.vue";
import { mountWithUi } from "../../../support/mountWithUi";

let wrapper;
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = "";
});

describe("成果資料の標準Link表示", () => {
  it("原文と改行を保ち、HTMLを描画せず明示URLを別タブのLinkへ渡す", () => {
    const text =
      "変更先:\nhttps://github.com/example/repo/commit/abc。\n<img src=x onerror=alert(1)>\nlocal/report.txt";
    wrapper = mountWithUi(AgentWorkEvidenceText, { props: { text } });
    expect(wrapper.element.textContent).toBe(text);
    expect(wrapper.find("img").exists()).toBe(false);
    const link = wrapper.get("a");
    expect(link.text()).toBe("https://github.com/example/repo/commit/abc");
    expect(link.attributes("href")).toBe("https://github.com/example/repo/commit/abc");
    expect(link.attributes("target")).toBe("_blank");
    expect(link.attributes("rel")).toBe("noopener noreferrer");
  });

  it("危険なschemeと資格情報はLinkにせず、本文更新後の古い参照を残さない", async () => {
    wrapper = mountWithUi(AgentWorkEvidenceText, {
      props: { text: "https://example.test/proof" },
    });
    expect(wrapper.findAll("a")).toHaveLength(1);
    const text = "javascript:alert(1)\nhttps://user:password@example.test/private";
    await wrapper.setProps({ text });
    expect(wrapper.element.textContent).toBe(text);
    expect(wrapper.findAll("a")).toHaveLength(0);
  });
});
