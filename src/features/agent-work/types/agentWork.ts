/** AI作業区間の状態。FINISHEDはTask完了とは独立する。 */
export type AgentWorkStatus = "RUNNING" | "FINISHED" | "INTERRUPTED";

/** 一覧へ適用する製品の表示。nullのcodeは製品を申告していない区間を表す。 */
export interface AgentWorkProductSelection {
  productKey: string | null;
  productName: string;
}

/** Backendの一覧と件数へ実際に適用された製品条件。 */
export interface AgentWorkProductFilter {
  productKey?: string | null;
  unclassified: boolean;
}

/** 本人が切り替えたAI区間の目的。人実績やprovider稼働時間を表す分類ではない。 */
export type AgentWorkActivityCode =
  "IMPLEMENTATION" | "INVESTIGATION" | "VERIFICATION" | "DOCUMENTATION";
/** 変更した動作と検証根拠を明示した記録の種類。 */
export type AgentWorkChangeType = "FEATURE" | "BUG_FIX" | "REFACTOR";
/** 開始時の申告製品・方針と、切替時刻から求めた経過時間。旧記録は省略される。 */
export interface AgentWorkProfile {
  productKey: string;
  productName: string;
  workGuidance: string;
  activityCode: AgentWorkActivityCode;
  activityMillis: Record<AgentWorkActivityCode, number>;
}

/** 所有tokenを含まないBackendの本人AI作業snapshot。時刻はUTCのISO形式。 */
export interface AgentWorkSession {
  sessionId: string;
  workProfile?: AgentWorkProfile | null;
  projectId: number;
  taskId: number;
  workspacePath: string;
  agentName: string;
  threadLabel: string;
  gitHead: string | null;
  statusCode: AgentWorkStatus;
  startedAt: string;
  lastHeartbeatAt: string;
  endedAt: string | null;
  /** Backend基準で15分以上応答がないRUNNING。失敗・終了ではない。 */
  stale: boolean;
  /** AI区間の延べ経過秒。人の実績工数へ加算しない。 */
  elapsedSeconds: number;
  /** このAI作業のversion。Task versionとは独立する。 */
  version: number;
}

/** 本人かつ現在参照できるProjectのAI作業ページ。 */
export interface AgentWorkSessionPage {
  /** 条件指定がある場合の適用確認。旧接続では欠落する。 */
  productFilter?: AgentWorkProductFilter | null;
  sessions: AgentWorkSession[];
  totalElements: number;
  serverTime: string;
}

/** 実施した検証の範囲。成功や製品全体の完了を意味しない。 */
export type AgentWorkVerificationScopeCode =
  | "UNIT"
  | "COMPONENT_SCENE"
  | "APPLICATION_ROUTE"
  | "MOCK_API"
  | "LOCAL_API"
  | "LOCAL_DATABASE"
  | "PRODUCTION_ARTIFACT"
  | "STATIC_REVIEW";

/** 保存時点で明示した検証条件。過去の記録から推測して補完しない。 */
export interface AgentWorkVerificationContext {
  /** 実施した範囲。Backendで重複と未定義codeを拒否する。 */
  scopeCodes: AgentWorkVerificationScopeCode[];
  /** ブラウザ・viewport・theme等の実施条件。未記録はnull。 */
  conditions: string | null;
  /** 未検証の範囲や制限。未記録はnull。 */
  limitations: string | null;
}

/** 変更不能なAI作業の成果。本文と参照先は実行命令として扱わない。 */
export interface AgentWorkRecord {
  recordId: number;
  changeType?: AgentWorkChangeType | null;
  changeSummary?: string | null;
  sessionId: string;
  kind: "CHECKPOINT" | "BUG_FIX" | "VERIFICATION" | "NOTE";
  summary: string;
  verification: string;
  /** 任意の検証条件。旧記録は欠落またはnull。 */
  verificationContext?: AgentWorkVerificationContext | null;
  artifacts: string;
  gitHead: string | null;
  recordedAt: string;
}

/** 指定セッションの成果ID降順ページ。 */
export interface AgentWorkRecordPage {
  records: AgentWorkRecord[];
  totalElements: number;
}
