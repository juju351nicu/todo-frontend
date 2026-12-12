import { describe, expect, it } from "vitest";
import {
  normalizeProgressScoreBreakdown,
  progressCriterionLabel,
  formatProgressPoints,
} from "@/shared/utils/progressScore";
import { savedProgressScoreFixture } from "../../../fixtures/progressScore";

describe("保存済み採点の表示用境界", () => {
  it("保存点と精度を変えず新しいlistへ正規化する", () => {
    const saved = savedProgressScoreFixture();
    saved.parts[0].earnedPoints = 19.999999999999;
    saved.parts[0].remainingPoints = 0.000000000001;
    const before = structuredClone(saved);
    const result = normalizeProgressScoreBreakdown(saved);
    expect(result).toEqual(saved);
    expect(result.parts).not.toBe(saved.parts);
    expect(saved).toEqual(before);
    expect(formatProgressPoints(0.000000000001)).toBe("0.000000000001");
  });
  it("0点・100点を欠落と区別する", () => {
    for (const full of [false, true]) {
      const saved = savedProgressScoreFixture();
      saved.earnedPoints = full ? 100 : 0;
      saved.remainingPoints = full ? 0 : 100;
      for (const part of saved.parts) {
        part.earnedPoints = full ? part.availablePoints : 0;
        part.remainingPoints = full ? 0 : part.availablePoints;
      }
      expect(normalizeProgressScoreBreakdown(saved)).toEqual(saved);
    }
  });
  it.each([undefined, null, {}, [], { earnedPoints: 0 }])(
    "欠落や旧Responseを0点で埋めない: %j",
    (value) => {
      expect(normalizeProgressScoreBreakdown(value)).toBeNull();
    }
  );
  it.each([
    [
      "null区分",
      (s) => {
        s.parts[0] = null;
      },
    ],
    [
      "欠落点",
      (s) => {
        delete s.parts[0].earnedPoints;
      },
    ],
    [
      "文字列点",
      (s) => {
        s.earnedPoints = "70";
      },
    ],
    [
      "無限大",
      (s) => {
        s.parts[0].earnedPoints = Infinity;
      },
    ],
    [
      "NaN",
      (s) => {
        s.earnedPoints = NaN;
      },
    ],
    [
      "負の点",
      (s) => {
        s.parts[0].earnedPoints = -1;
      },
    ],
    [
      "配点超過",
      (s) => {
        s.parts[0].earnedPoints = 21;
      },
    ],
    [
      "空区分",
      (s) => {
        s.parts = [];
      },
    ],
    [
      "重複区分",
      (s) => {
        s.parts[1].criterionCode = s.parts[0].criterionCode;
      },
    ],
    [
      "空識別子",
      (s) => {
        s.parts[0].criterionCode = " ";
      },
    ],
    [
      "合計不足",
      (s) => {
        s.parts.pop();
      },
    ],
    [
      "合計点不整合",
      (s) => {
        s.earnedPoints = 71;
        s.remainingPoints = 29;
      },
    ],
    [
      "残点不整合",
      (s) => {
        s.parts[0].remainingPoints = 1;
      },
    ],
  ])("不完全な採点を表示しない: %s", (_, mutate) => {
    const saved = savedProgressScoreFixture();
    mutate(saved);
    expect(normalizeProgressScoreBreakdown(saved)).toBeNull();
  });
  it("未知区分やprototype名を意味づけせずそのまま表示する", () => {
    expect(progressCriterionLabel("legacyCssAndLayout")).toBe("旧CSS・配置整理");
    expect(progressCriterionLabel("constructor")).toBe("constructor");
    const saved = savedProgressScoreFixture();
    saved.parts[0].criterionCode = "__proto__";
    expect(normalizeProgressScoreBreakdown(saved).parts[0].criterionCode).toBe("__proto__");
  });
});
