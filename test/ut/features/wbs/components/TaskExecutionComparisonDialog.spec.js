// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import TaskExecutionComparisonDialog from "@/features/wbs/components/TaskExecutionComparisonDialog.vue";
import { mountWithUi } from "../../../support/mountWithUi";
import { savedProgressScoreFixture } from "../../../../fixtures/progressScore";
import { savedImportDiagnosticsFixture } from "../../../../fixtures/importDiagnostics";

const props = () => ({
  open: true,
  task: { taskId: 2, title: "移行" },
  dateFrom: "2026-11-01",
  dateTo: "2026-11-23",
  canRecord: true,
  isLoading: false,
  isSaving: false,
  errorMessages: [],
  successMessage: "",
  comparison: {
    groups: [
      {
        settings: null,
        schemaId: null,
        sessionCount: 1,
        activeDays: 2,
        elapsedSeconds: 120,
        creditedMinutes: 2,
        measurementCount: 0,
        progressDeltaPoints: null,
      },
      {
        settings: { assistanceMode: "NONE" },
        schemaId: "SCHEMA_A",
        sessionCount: 1,
        activeDays: 1,
        elapsedSeconds: 60,
        creditedMinutes: 1,
        measurementCount: 1,
        progressDeltaPoints: 0,
      },
    ],
    days: [
      {
        workDate: "2026-11-23",
        actualEffortMinutes: 1,
        timerCreditedMinutes: 3,
        adjustmentMinutes: -2,
      },
    ],
    sessions: [
      {
        timerSessionId: 12,
        settings: null,
        startedAt: "2026-11-23T01:00:00Z",
        stoppedAt: "2026-11-23T02:00:00.001Z",
      },
    ],
    measurements: [
      {
        measurementId: 8,
        businessDate: "2026-11-23",
        progressPercent: 49.99,
        progressDeltaPoints: -0.01,
        recordedAt: "2026-11-23T02:00:00Z",
        timerSessionId: null,
        schemaId: "SCHEMA_A",
      },
    ],
  },
});

describe("本人の設定別実績Dialog", () => {
  let wrapper;
  afterEach(() => wrapper?.unmount());
  const mountDialog = (overrides = {}) =>
    mountWithUi(TaskExecutionComparisonDialog, {
      props: { ...props(), ...overrides },
      global: {
        stubs: { Modal: { template: "<div><slot name='body'/><slot name='footer'/></div>" } },
      },
    });
  it("Task比較にも保存済みimport診断を渡し、閲覧で保存を行わない", async () => {
    const value = props();
    value.comparison.measurements[0].schemaId = "OPTIMUS_NUXT_UI_V2";
    value.comparison.measurements[0].importDiagnostics = savedImportDiagnosticsFixture();
    wrapper = mountDialog(value);
    await wrapper
      .findAll("button")
      .find((button) => button.text().includes("計測#8のimport宣言診断"))
      .trigger("click");
    expect(wrapper.text()).toContain("HEAD " + "a".repeat(40));
    expect(wrapper.text()).toContain("vuetify/lib/composables/form.js");
    expect(wrapper.text()).toContain("明示type指定の宣言先 1件");
    expect(wrapper.text()).toContain("49.99%");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.emitted("load")).toBeUndefined();
  });
  it("収集値のない計測も採点内訳を開けてTaskや人の工数を保存しない", async () => {
    const value = props();
    value.comparison.measurements[0].schemaId = "OPTIMUS_NUXT_UI_V2";
    value.comparison.measurements[0].scoreBreakdown = savedProgressScoreFixture();
    wrapper = mountDialog(value);
    expect(wrapper.get("summary").text()).toBe("計測#8の採点内訳");
    await wrapper.get("summary").trigger("click");
    expect(wrapper.text()).toContain("未獲得 30点");
    expect(wrapper.text()).toContain("49.99%");
    expect(wrapper.text()).toContain("収集根拠未記録");
    expect(wrapper.emitted("save")).toBeUndefined();
    expect(wrapper.emitted("load")).toBeUndefined();
  });
  it("未記録と支援なし・未計測と0pt・負の実績差と進捗補正を区別する", () => {
    wrapper = mountDialog();
    for (const text of [
      "設定未記録",
      "AI支援なし",
      "未計測 / 0件",
      "0.00 pt / 1件",
      "-2分",
      "-0.01 pt",
      "SCHEMA_A",
    ])
      expect(wrapper.text()).toContain(text);
  });
  it("参照のみでは申告formを出さず、期間更新だけをemitする", async () => {
    wrapper = mountDialog({ canRecord: false });
    expect(wrapper.findAll("form")).toHaveLength(1);
    await wrapper.find("form").trigger("submit");
    expect(wrapper.emitted("load")).toHaveLength(1);
    expect(wrapper.emitted("save")).toBeUndefined();
  });
  it("未選択のままsubmitしても保存せず、保存中のcloseも抑止する", async () => {
    wrapper = mountDialog();
    await wrapper.findAll("form")[1].trigger("submit");
    expect(wrapper.emitted("save")).toBeUndefined();
    await wrapper.setProps({ isSaving: true });
    const closeButton = wrapper.findAll("button").find((button) => button.text() === "閉じる");
    expect(closeButton.attributes("disabled")).toBeDefined();
    expect(wrapper.emitted("close")).toBeUndefined();
  });
  it("停止Timerとmodeを選び、秒の桁が異なる区間内計測も候補にして下書きを送る", async () => {
    wrapper = mountDialog();
    const selects = wrapper.findAllComponents({ name: "Select" });
    expect(selects).toHaveLength(3);
    selects[0].vm.$emit("update:modelValue", 12);
    await wrapper.vm.$nextTick();
    expect(selects[2].props("items").map((item) => item.value)).toEqual([0, 8]);
    selects[1].vm.$emit("update:modelValue", "CODING_AGENT");
    await wrapper.get('input[placeholder="例：Codex"]').setValue("Codex");
    await wrapper.findAll("form")[1].trigger("submit");
    expect(wrapper.emitted("save")).toEqual([
      [
        {
          timerSessionId: 12,
          progressMeasurementId: 0,
          assistanceMode: "CODING_AGENT",
          agentName: "Codex",
          modelIdentifier: "",
          reasoningEffort: "",
          serviceTier: "",
        },
      ],
    ]);
  });
  it("空の履歴も設定や進捗を補完せず案内する", () => {
    wrapper = mountDialog({ comparison: { groups: [], days: [], sessions: [], measurements: [] } });
    expect(wrapper.text()).toContain("停止済みTimer配賦はありません");
    expect(wrapper.text()).toContain("本人の進捗計測はありません");
    expect(wrapper.findAll("form")).toHaveLength(1);
  });
  it("収集根拠を開いてV1の値と実宣言を区別し、診断のない過去分を0件と表示しない", async () => {
    const value = props();
    value.comparison.measurements[0].sourceRepositories = [
      {
        name: "transform",
        head: "a".repeat(40),
        baseButtonCallSites: 191,
        migratedBaseButtonCallSites: 187,
        vuetifyTemplateTags: 426,
        templateDiagnostics: {
          parser: "VUE_TEMPLATE_AST_V1",
          compilerVersion: "3.5.44",
          baseButtonCallSites: 188,
          staticNuxtUiCallSites: 186,
          boundNuxtUiCallSites: 2,
          vuetifyTemplateTags: 374,
        },
      },
      {
        name: "transformEdi",
        head: "b".repeat(40),
        baseButtonCallSites: 89,
        migratedBaseButtonCallSites: 87,
        vuetifyTemplateTags: 168,
      },
    ];
    value.comparison.measurements[0].schemaId = "OPTIMUS_NUXT_UI_V1";
    wrapper = mountDialog(value);
    const open = wrapper
      .findAll("button")
      .find((button) => button.text().includes("計測#8の収集根拠"));
    expect(open).toBeDefined();
    await open.trigger("click");
    for (const text of [
      "V1は固定baseline",
      "字句収集値",
      "コメント",
      "BaseButton 191",
      "BaseButton 188",
      "静的nuxt-ui 186",
      "明示bind 2",
      "真偽は未評価",
      "診断は未収集",
      "進捗計算には使いません",
      "3.5.44",
      "a".repeat(40),
    ]) {
      expect(wrapper.text()).toContain(text);
    }
    expect(wrapper.text()).not.toContain("診断 0件");
  });
  it.each([
    ["OPTIMUS_NUXT_UI_V2", true],
    ["OPTIMUS_NUXT_UI_V3", true],
    ["FUTURE_SCHEMA", false],
  ])(
    "保存済み%sの収集根拠だけを表示し未登録方式へV2の説明を補わない",
    async (schemaId, isVersionTwo) => {
      const value = props();
      value.comparison.measurements[0].schemaId = schemaId;
      value.comparison.measurements[0].sourceRepositories = [
        {
          name: "transform",
          head: "a".repeat(40),
          baseButtonCallSites: 190,
          migratedBaseButtonCallSites: 186,
          vuetifyTemplateTags: 426,
        },
        {
          name: "transformEdi",
          head: "b".repeat(40),
          baseButtonCallSites: 0,
          migratedBaseButtonCallSites: 0,
          vuetifyTemplateTags: 18,
        },
      ];
      wrapper = mountDialog(value);
      await wrapper
        .findAll("button")
        .find((button) => button.text().includes("計測#8の収集根拠"))
        .trigger("click");
      expect(wrapper.text()).toContain("BaseButton 190");
      expect(wrapper.text()).toContain("49.99");
      expect(wrapper.text()).not.toContain("V1は固定baseline");
      if (isVersionTwo) {
        expect(wrapper.text()).toContain("移行済みの呼び出しを整理・追加しても得点は変わりません");
        expect(wrapper.text()).toContain("未移行の呼び出し残数：4");
        expect(wrapper.text()).toContain("未移行の呼び出し残数：0");
      } else {
        expect(wrapper.text()).not.toContain("V2は固定baseline");
        expect(wrapper.text()).not.toContain("未移行の呼び出し残数");
      }
      expect(wrapper.emitted("save")).toBeUndefined();
      expect(wrapper.emitted("load")).toBeUndefined();
    }
  );
});
