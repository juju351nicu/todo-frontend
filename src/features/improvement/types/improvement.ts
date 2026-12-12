/** 改善課題の対応状態。通常Taskの完了状態とは独立する。 */
export type ImprovementStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";

/** Backendが保存した改善課題。本文・根拠・対応結果を通常の文字列として扱う。 */
export interface Improvement {
  improvementId: number;
  projectId: number;
  /** Project内で一意な課題キー。 */
  improvementKey: string;
  /** BUG/FEATURE/PROCESS。未知の将来コードは表示時に判別する。 */
  kind: string;
  title: string;
  detail: string;
  evidence: string;
  /** OPEN/IN_PROGRESS/RESOLVED。Taskの状態へ変換しない。 */
  statusCode: string;
  resolution: string;
  /** ISO 8601の登録・最終更新時刻。 */
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** ID降順ページ。nextBeforeIdは次ページの排他的cursor、末尾はnull。 */
export interface ImprovementPage {
  improvements: Improvement[];
  nextBeforeId: number | null;
}
