import type { ProgressScoreBreakdown, ProgressScorePart } from "@/shared/types/progressScore";

const labels = new Map([
  ["baseButtonCallSites", "操作ボタン移行"],
  ["vuetifyTemplateTags", "画面部品移行"],
  ["directVuetifyImports", "旧UI直接参照撤去"],
  ["foundation", "共通基盤確認"],
  ["legacyCssAndLayout", "旧CSS・配置整理"],
  ["pluginAndDependencies", "旧plugin・依存撤去"],
  ["finalRegression", "最終回帰確認"],
]);
const pointFormatter = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 12 });

/** 未知の区分も保存した識別子として表示し、完了状態を推測しない。 */
export const progressCriterionLabel = (code: string): string => labels.get(code) ?? code;

/** 保存済み区分点の精度を表示し、正式進捗率をここから作り直さない。 */
export const formatProgressPoints = (value: number): string => pointFormatter.format(value);

/** APIの任意項目が不完全な場合は未記録とし、欠落数値を0点へ変換しない。 */
export const normalizeProgressScoreBreakdown = (value: unknown): ProgressScoreBreakdown | null => {
  const object = (candidate: unknown): candidate is Record<string, unknown> =>
    typeof candidate === "object" && candidate !== null && !Array.isArray(candidate);
  const points = (candidate: unknown): candidate is number =>
    typeof candidate === "number" &&
    Number.isFinite(candidate) &&
    candidate >= 0 &&
    candidate <= 100;
  const consistent = (earned: number, available: number, remaining: number): boolean =>
    available > 0 && earned <= available && Math.abs(available - earned - remaining) <= 0.0000001;
  if (
    !object(value) ||
    !points(value.earnedPoints) ||
    !points(value.availablePoints) ||
    !points(value.remainingPoints) ||
    value.availablePoints !== 100 ||
    !consistent(value.earnedPoints, value.availablePoints, value.remainingPoints) ||
    !Array.isArray(value.parts) ||
    value.parts.length === 0 ||
    value.parts.length > 32
  )
    return null;
  const parts: ProgressScorePart[] = [];
  const codes = new Set<string>();
  for (const part of value.parts) {
    if (
      !object(part) ||
      typeof part.criterionCode !== "string" ||
      !part.criterionCode.trim() ||
      codes.has(part.criterionCode) ||
      !points(part.earnedPoints) ||
      !points(part.availablePoints) ||
      !points(part.remainingPoints) ||
      !consistent(part.earnedPoints, part.availablePoints, part.remainingPoints)
    )
      return null;
    codes.add(part.criterionCode);
    parts.push({
      criterionCode: part.criterionCode,
      earnedPoints: part.earnedPoints,
      availablePoints: part.availablePoints,
      remainingPoints: part.remainingPoints,
    });
  }
  if (
    Math.abs(parts.reduce((sum, part) => sum + part.availablePoints, 0) - value.availablePoints) >
      0.0000001 ||
    Math.abs(parts.reduce((sum, part) => sum + part.earnedPoints, 0) - value.earnedPoints) >
      0.0000001
  )
    return null;
  return {
    earnedPoints: value.earnedPoints,
    availablePoints: value.availablePoints,
    remainingPoints: value.remainingPoints,
    parts,
  };
};
