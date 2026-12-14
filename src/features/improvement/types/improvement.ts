import type { ProductCatalog } from "@/features/product/types/product";

/** 改善課題の対応状態。通常Taskの完了状態とは独立する。 */
export type ImprovementStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";

/** 登録時に選択する、不具合・機能要望・運用改善の分類。 */
export type ImprovementKind = "BUG" | "FEATURE" | "PROCESS";

/** 本文の引継ぎだけを持つ課題下書き。登録先・分類・製品・DB識別子は利用者が決める。 */
export interface PreparedImprovementDraft {
  title: string;
  detail: string;
  evidence: string;
  /** いずれかの入力を文字数上限で省略した場合に確認画面で知らせる。 */
  wasTruncated: boolean;
}

/** 担当・日程の決定前に記録する課題。本文は非実行の文字列として扱う。 */
export interface ImprovementRecordInput {
  improvementKey: string;
  kind: ImprovementKind;
  title: string;
  detail: string;
  evidence: string;
  /** 新規課題と同時に保存する有効製品。省略は製品指定なし。 */
  productKey?: ImprovementProductKey;
}

/** 同じ内容の再試行で変更しないcommandを持つ、既存の登録API契約。 */
export interface ImprovementRecordRequest extends ImprovementRecordInput {
  commandKey: string;
}

/** 現在の登録先と入力期間へ結び付けた新規登録通知。 */
export interface ImprovementRecordSubmission extends ImprovementRecordInput {
  projectId: number;
  editorKey: number;
}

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
  /** Backendが適用した正規化済み検索語。旧接続や検索語なしでは省略する。 */
  keywordFilter?: string;
  /** 現在の利用者が状態変更できる、このページ内のID。古いBackendでは空へ正規化する。 */
  statusUpdatableImprovementIds: number[];
  /** 現在ページの製品分類。旧Backendの未記録では存在しない。 */
  productKeysByImprovementId?: Record<number, string>;
  /** 現在の製品変更可否。未対応Backendでは編集を許可しない。 */
  productUpdatableImprovementIds?: number[];
  /** 現在のDB製品マスター。旧Backendでは未取得として扱う。 */
  productCatalog?: ProductCatalog;
}

/** 状態編集の入力値。通常Taskの状態・計画とは独立する。 */
export interface ImprovementStatusInput {
  statusCode: ImprovementStatus;
  resolution: string;
}

/** 開いている編集画面と対象versionに属する入力。別の編集画面へ持ち越さない。 */
export interface ImprovementEditorIdentity {
  projectId: number;
  improvementId: number;
  version: number;
  /** 同じ課題を開き直した場合も、古い保存通知を区別する。 */
  editorKey: number;
}

/** 現在の編集期間へ結び付けた対応状態の保存通知。 */
export interface ImprovementStatusSubmission
  extends ImprovementStatusInput, ImprovementEditorIdentity {}

/** 同じcommandKeyと本文だけを再送できる、Backendの状態変更Request。 */
export interface ImprovementStatusRequest extends ImprovementStatusInput {
  commandKey: string;
  version: number;
}

/** 改善の実装対象。UNASSIGNEDは明示的な未分類であり、未記録と区別する。 */
export type ImprovementProductKey = string;

/** 対象製品だけを変更する入力。Taskや対応状態を含めない。 */
export interface ImprovementProductInput {
  productKey: ImprovementProductKey;
}

/** 現在versionと同じcommandを使う対象製品の変更Request。 */
export interface ImprovementProductRequest extends ImprovementProductInput {
  commandKey: string;
  version: number;
}

/** 対象製品の受理時点の結果。現在の分類は一覧から再取得する。 */
export interface ImprovementProductResponse {
  improvementId: number;
  projectId: number;
  productKey: string;
  version: number;
  updatedAt: string;
}

/** 現在の編集期間へ結び付けた対象製品の保存通知。 */
export interface ImprovementProductSubmission
  extends ImprovementProductInput, ImprovementEditorIdentity {}

/** 既存根拠の末尾へ加える今回の入力。 */
export interface ImprovementEvidenceInput {
  evidence: string;
}
/** 現在versionと同じ再送commandを持つ根拠の追記。 */
export interface ImprovementEvidenceRequest extends ImprovementEvidenceInput {
  commandKey: string;
  version: number;
}
/** 現在の編集期間へ結び付いた根拠の追記通知。 */
export interface ImprovementEvidenceSubmission
  extends ImprovementEvidenceInput, ImprovementEditorIdentity {}
