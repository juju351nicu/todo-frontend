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
  /** 現在の利用者が状態変更できる、このページ内のID。古いBackendでは空へ正規化する。 */
  statusUpdatableImprovementIds: number[];
}

/** 状態編集の入力値。通常Taskの状態・計画とは独立する。 */
export interface ImprovementStatusInput {
  statusCode: ImprovementStatus;
  resolution: string;
}

/** 開いている編集画面と対象versionに属する入力。別の編集画面へ持ち越さない。 */
export interface ImprovementStatusSubmission extends ImprovementStatusInput {
  projectId: number;
  improvementId: number;
  version: number;
  /** 同じ課題を開き直した場合も、古い保存通知を区別する。 */
  editorKey: number;
}

/** 同じcommandKeyと本文だけを再送できる、Backendの状態変更Request。 */
export interface ImprovementStatusRequest extends ImprovementStatusInput {
  commandKey: string;
  version: number;
}
