/** 元計測に保存した区分点。作業量・Task状態や人の実績工数には変換しない。 */
export interface ProgressScorePart {
  criterionCode: string;
  earnedPoints: number;
  availablePoints: number;
  remainingPoints: number;
}

/** 保存済みraw合計と配点の参照投影。正式進捗率とは丸めが異なる。 */
export interface ProgressScoreBreakdown {
  earnedPoints: number;
  availablePoints: number;
  remainingPoints: number;
  parts: ProgressScorePart[];
}
