// @vitest-environment happy-dom
import { productCatalog } from "../../product/fixtures";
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

const productSelect = (wrapper) =>
  wrapper
    .findAllComponents({ name: "Select" })
    .find((select) => select.props("items").some((item) => item.value === "UNASSIGNED"));
describe("新規課題の製品選択", () => {
  it("有効なフィルター製品を初期選択し、本文と同じ保存通知へ含める", async () => {
    const products = productCatalog().products;
    products.find((product) => product.productKey === "WORK_TOOLS").active = false;
    const wrapper = mountForm({ products, initialProductKey: "OPTIMUS_EDI" });
    expect(productSelect(wrapper).props("modelValue")).toBe("OPTIMUS_EDI");
    expect(
      productSelect(wrapper)
        .props("items")
        .some((item) => item.value === "WORK_TOOLS")
    ).toBe(false);
    await fill(wrapper);
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0]).toMatchObject({
      productKey: "OPTIMUS_EDI",
      title: "不便な操作",
    });
  });
  it("選択中に無効化されても本文を保ち、製品を選び直すまで保存しない", async () => {
    const products = productCatalog().products;
    const wrapper = mountForm({ products, initialProductKey: "OPTIMUS_EDI" });
    await fill(wrapper);
    await wrapper.setProps({
      products: products.map((product) => ({
        ...product,
        active: product.productKey !== "OPTIMUS_EDI",
      })),
    });
    expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe("不便な操作");
    expect(wrapper.text()).toContain("選択した製品は利用できなくなりました");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    productSelect(wrapper).vm.$emit("update:modelValue", "UNASSIGNED");
    await wrapper.vm.$nextTick();
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("save")[0][0].title).toBe("不便な操作");
    expect(wrapper.emitted("save")[0][0]).not.toHaveProperty("productKey");
  });
  it("無効な初期製品や未取得の一覧を推測せず製品指定なしから始める", async () => {
    const wrapper = mountForm({ initialProductKey: "UNKNOWN" });
    expect(productSelect(wrapper).props("modelValue")).toBe("UNASSIGNED");
    expect(productSelect(wrapper).props("items")).toEqual([
      { value: "UNASSIGNED", label: "未分類" },
    ]);
  });
});

it("出所本文を初期入力へ渡し、省略を案内して登録先・分類・製品を引き継がない", async () => {
  const initialDraft = {
    title: "AI記録",
    detail: "元の作業製品: Optimus Main",
    evidence: "<img src=x onerror=alert(1)>",
    wasTruncated: true,
    projectId: 2,
    productKey: "OPTIMUS_MAIN",
    kind: "FEATURE",
  };
  const wrapper = mountForm({ initialDraft, products: productCatalog().products });
  expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe(initialDraft.title);
  expect(wrapper.findAll("textarea")[0].element.value).toBe(initialDraft.detail);
  expect(wrapper.findAll("textarea")[1].element.value).toBe(initialDraft.evidence);
  expect(wrapper.text()).toContain("長い記録は入力上限に合わせて省略");
  expect(wrapper.find('img[src="x"]').exists()).toBe(false);
  await wrapper.get("form").trigger("submit");
  expect(wrapper.emitted("save")[0][0]).toMatchObject({
    projectId: 1,
    kind: "BUG",
    title: initialDraft.title,
    detail: initialDraft.detail,
    evidence: initialDraft.evidence,
  });
  expect(wrapper.emitted("save")[0][0]).not.toHaveProperty("productKey");
  expect(initialDraft.productKey).toBe("OPTIMUS_MAIN");
});

it("製品の再取得では編集を保持し、新しい入力期間で下書きを入れ替える", async () => {
  const initialDraft = { title: "AI記録", detail: "出所", evidence: "根拠", wasTruncated: false };
  const wrapper = mountForm({ initialDraft, products: productCatalog().products });
  await wrapper.findAll('input[type="text"]')[0].setValue("編集中");
  await wrapper.setProps({ products: productCatalog().products });
  expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe("編集中");
  await wrapper.setProps({ editorKey: 9, initialDraft: null });
  expect(wrapper.findAll('input[type="text"]')[0].element.value).toBe("");
  expect(wrapper.findAll("textarea")[0].element.value).toBe("");
});
