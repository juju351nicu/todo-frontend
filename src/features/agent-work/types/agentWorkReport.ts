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
/** 対象Task・区間内で受理された正式計測。記録件数から作らずschemaも合算しない。 */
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
/** 日本時間の開始日で選んだ本人作業の報告。各区間の全期間を扱う。 */
export interface AgentWorkReport {
  dateFrom: string;
  dateTo: string;
  serverTime: string;
  products: AgentWorkProductReport[];
  progressMeasurements: AgentWorkProgressReference[];
  recordCount: number;
  unclassifiedRecordCount: number;
  changesTruncated: boolean;
  progressTruncated: boolean;
}
