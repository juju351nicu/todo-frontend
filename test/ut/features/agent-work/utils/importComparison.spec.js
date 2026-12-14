import { describe, expect, it } from "vitest";
import {
  buildImportComparisonGroups,
  compareImportMeasurements,
} from "@/features/agent-work/utils/importComparison";
import { savedImportDiagnosticsFixture } from "../../../../fixtures/importDiagnostics";

const measurement = (measurementId, overrides = {}) => ({
  measurementId,
  projectId: 1,
  taskId: 1125,
  schemaId: "OPTIMUS_NUXT_UI_V2",
  previousProgressPercent: 81.66,
  progressPercent: 81.66,
  recordedAt: "2026-12-13T10:00:00Z",
  importDiagnostics: savedImportDiagnosticsFixture(),
  ...overrides,
});

describe("取得済み計測の採点外import比較", () => {
  it("同じV3の保存診断を比較でき、V2との比較は混ぜない", () => {
    const before = measurement(1, { schemaId: "OPTIMUS_NUXT_UI_V3" });
    const after = measurement(2, { schemaId: "OPTIMUS_NUXT_UI_V3" });
    expect(compareImportMeasurements(before, after).reason).toBeNull();
    expect(buildImportComparisonGroups([before, after], [])).toHaveLength(1);
    expect(compareImportMeasurements(measurement(0), after).reason).not.toBeNull();
  });
  it("同率のまま分類ごとの追加/削除とHEADを照合し、0件を保持して入力を変更しない", () => {
    const before = measurement(313);
    before.importDiagnostics[0].valueModules.push("vuetify/directives/ripple");
    const after = measurement(321);
    after.importDiagnostics[0].head = "c".repeat(40);
    after.importDiagnostics[0].typeModules = [];
    after.importDiagnostics[0].styleModules.push("vuetify/lib/components/VOverlay/VOverlay.css");
    after.importDiagnostics[1].valueModules.push("vuetify/locale");
    const original = JSON.stringify({ before, after });
    const compared = compareImportMeasurements(before, after);
    expect(compared.reason).toBeNull();
    expect(compared.repositories[0]).toMatchObject({
      beforeHead: "a".repeat(40),
      afterHead: "c".repeat(40),
    });
    expect(compared.repositories[0].modes).toMatchObject([
      { beforeCount: 2, afterCount: 1, removed: ["vuetify/directives/ripple"], added: [] },
      { beforeCount: 1, afterCount: 0, removed: ["vuetify/lib/composables/form.js"], added: [] },
      {
        beforeCount: 1,
        afterCount: 2,
        removed: [],
        added: ["vuetify/lib/components/VOverlay/VOverlay.css"],
      },
    ]);
    expect(compared.repositories[1].modes[0]).toMatchObject({
      beforeCount: 0,
      afterCount: 1,
      added: ["vuetify/locale"],
    });
    expect(compared).not.toHaveProperty("progressPercent");
    expect(JSON.stringify({ before, after })).toBe(original);
  });
  it.each([undefined, null, [], [{ name: "transform" }]])(
    "未記録/不正な診断を0件へ補完しない %j",
    (diagnostic) => {
      const result = compareImportMeasurements(
        measurement(1),
        measurement(2, { importDiagnostics: diagnostic })
      );
      expect(result.reason).toContain("未記録");
      expect(result.repositories).toEqual([]);
    }
  );
  it.each([
    { projectId: 2 },
    { taskId: 9 },
    { schemaId: "OPTIMUS_NUXT_UI_V1" },
    { schemaId: "UNKNOWN" },
  ])("異なる対象/方式を比較しない %j", (overrides) => {
    expect(compareImportMeasurements(measurement(1), measurement(2, overrides)).reason).toContain(
      "同じProject"
    );
  });
  it.each([1, 0])("同ID/逆順の二計測を拒否する %s", (id) => {
    expect(compareImportMeasurements(measurement(1), measurement(id)).reason).toContain("古い順");
  });
  it("解析版が一repositoryでも異なれば一部だけの差を表示しない", () => {
    const after = measurement(2);
    after.importDiagnostics[1].compilerVersion = "3.5.45";
    expect(compareImportMeasurements(measurement(1), after)).toEqual({
      reason: "診断方式または解析バージョンが異なるため比較できません。",
      repositories: [],
    });
  });
  it("未知parserは比較不能とし欠落片を0件にしない", () => {
    const after = measurement(2);
    after.importDiagnostics[0].parser = "FUTURE";
    expect(compareImportMeasurements(measurement(1), after).reason).toContain("未対応");
  });
  it("明示0件の同じ集合を変更なしとして扱う", () => {
    const result = compareImportMeasurements(measurement(1), measurement(2));
    expect(result.reason).toBeNull();
    expect(
      result.repositories[1].modes.every(
        (mode) =>
          mode.beforeCount === 0 &&
          mode.afterCount === 0 &&
          mode.added.length === 0 &&
          mode.removed.length === 0
      )
    ).toBe(true);
  });
  it("区間内と最新の同IDを統合し、参照範囲のID順を保ちTask/schemaを分ける", () => {
    const first = measurement(313),
      latest = measurement(321);
    const input = [
      latest,
      first,
      measurement(300, { taskId: 1150 }),
      measurement(280, { schemaId: "OPTIMUS_NUXT_UI_V1" }),
    ];
    const original = JSON.stringify(input);
    const groups = buildImportComparisonGroups(input, [latest]);
    expect(groups).toHaveLength(3);
    expect(groups[0].measurements.map((row) => row.measurementId)).toEqual([313, 321]);
    expect(JSON.stringify(input)).toBe(original);
  });
  it("宣言とrepositoryの順序だけが異なる重複は同じ保存値として扱う", () => {
    const first = measurement(1);
    first.importDiagnostics[0].valueModules.push("vuetify/locale");
    const copy = structuredClone(first);
    copy.importDiagnostics[0].valueModules.reverse();
    copy.importDiagnostics.reverse();
    expect(buildImportComparisonGroups([first], [copy])[0].measurements).toHaveLength(1);
  });
  it.each([{ taskId: 1150 }, { progressPercent: 99 }, { importDiagnostics: null }])(
    "同IDの矛盾は候補全体から除き先勝ち/後勝ちにしない %j",
    (overrides) => {
      const first = measurement(1);
      expect(buildImportComparisonGroups([first], [measurement(1, overrides)])).toEqual([]);
    }
  );
  it("最新collectionが未対応/空でも区間内を保持し、二計測が無ければ比較不能にする", () => {
    for (const latest of [undefined, null, []]) {
      expect(buildImportComparisonGroups([measurement(1)], latest)[0].measurements).toHaveLength(1);
    }
    expect(compareImportMeasurements(measurement(1)).repositories).toEqual([]);
    expect(buildImportComparisonGroups([measurement(1, { schemaId: "UNKNOWN" })], [])).toEqual([]);
  });
});
