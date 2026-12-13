import type {
  AgentWorkActivityCode,
  AgentWorkSession,
  AgentWorkRecord,
} from "@/features/agent-work/types/agentWork";
import type { ProgressScoreBreakdown } from "@/shared/types/progressScore";
import type { ProgressImportDiagnostics } from "@/shared/types/importDiagnostics";
/** 元Taskと出所を持つ、根拠付き変更の記録。 */
export interface AgentWorkChange {
  projectId: number;
  taskId: number;
  record: AgentWorkRecord;
}
/** 申告製品ごとの記録と分類別経過。製品未申告はproductKey=null。 */
export interface AgentWorkProductReport {
  productKey: string | null;
  productName: string;
  recordCount: number;
  changeRecordCount: number;
  sessions: AgentWorkSession[];
  changes: AgentWorkChange[];
  activityMillis: Record<AgentWorkActivityCode, number>;
  unclassifiedMillis: number;
}
/** 保存済み正式計測の参照。区間内と対象Taskの最新は所属collectionで区別する。 */
export interface AgentWorkProgressReference {
  measurementId: number;
  projectId: number;
  taskId: number;
  schemaId: string;
  previousProgressPercent: number;
  progressPercent: number;
  recordedAt: string;
  /** 保存時の採点。旧Responseや復元不能な本文は欠落またはnull。 */
  scoreBreakdown?: ProgressScoreBreakdown | null;
  /** 同じ計測に保存した採点対象外の静的宣言。未収集は欠落またはnull。 */
  importDiagnostics?: ProgressImportDiagnostics[] | null;
}
/** 日本時間の開始日で選んだ本人作業の報告。各区間全体と対象Taskの最新計測を分けて扱う。 */
export interface AgentWorkReport {
  dateFrom: string;
  dateTo: string;
  serverTime: string;
  products: AgentWorkProductReport[];
  progressMeasurements: AgentWorkProgressReference[];
  /** 対象Taskごとの取得時点の最新正式計測。区間内の成果へ帰属させない。旧接続・不整合は欠落またはnull。 */
  latestTaskMeasurements?: AgentWorkProgressReference[] | null;
  recordCount: number;
  unclassifiedRecordCount: number;
  changesTruncated: boolean;
  progressTruncated: boolean;
}
