import type { ProgressScoreBreakdown } from "../../src/shared/types/progressScore";

/** 現在のsourceや配点定数へ依存しない、保存済み採点の合成fixture。 */
export const savedProgressScoreFixture = (): ProgressScoreBreakdown => ({
  earnedPoints: 70,
  availablePoints: 100,
  remainingPoints: 30,
  parts: [
    {
      criterionCode: "baseButtonCallSites",
      earnedPoints: 20,
      availablePoints: 20,
      remainingPoints: 0,
    },
    {
      criterionCode: "vuetifyTemplateTags",
      earnedPoints: 35,
      availablePoints: 45,
      remainingPoints: 10,
    },
    {
      criterionCode: "directVuetifyImports",
      earnedPoints: 5,
      availablePoints: 10,
      remainingPoints: 5,
    },
    { criterionCode: "foundation", earnedPoints: 10, availablePoints: 10, remainingPoints: 0 },
    {
      criterionCode: "legacyCssAndLayout",
      earnedPoints: 0,
      availablePoints: 5,
      remainingPoints: 5,
    },
    {
      criterionCode: "pluginAndDependencies",
      earnedPoints: 0,
      availablePoints: 5,
      remainingPoints: 5,
    },
    { criterionCode: "finalRegression", earnedPoints: 0, availablePoints: 5, remainingPoints: 5 },
  ],
});
