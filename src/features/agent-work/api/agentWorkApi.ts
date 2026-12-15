import type {
  AgentWorkRecordPage,
  AgentWorkSession,
  AgentWorkSessionPage,
  AgentWorkStatus,
} from "@/features/agent-work/types/agentWork";
import type { AgentWorkSessionTarget } from "@/features/agent-work/utils/agentWorkLink";
import type { AgentWorkReport } from "@/features/agent-work/types/agentWorkReport";
import { DISPLAY_MESSAGES } from "@/shared/constants/displayMessages";
import HttpClient from "@/shared/api/httpClient";
import type { ErrorResponse } from "@/shared/types/error";
import { ApiError, ensureApiSuccess } from "@/shared/utils/apiError";
import { normalizeProgressScoreBreakdown } from "@/shared/utils/progressScore";
import { normalizeImportDiagnostics } from "@/shared/utils/importDiagnostics";

/** AI作業参照APIのstatusと安全に解析したエラー本文。 */
export class AgentWorkApiError extends ApiError {
  constructor(status: number, response: ErrorResponse | null) {
    super("AgentWorkApiError", "AI作業API", status, response);
  }
}

/** 接続先が製品条件を受理した根拠のない応答を、絞り込み結果として公開しない。 */
export class AgentWorkProductFilterUnsupportedError extends Error {
  constructor() {
    super(DISPLAY_MESSAGES.agentWork.productFilterUnsupported);
    this.name = "AgentWorkProductFilterUnsupportedError";
  }
}

/** HTTP失敗をfeature例外へ変換する。成功本文は消費しない。 */
const ensureSuccess = (response: Response): Promise<void> =>
  ensureApiSuccess(response, (status, body) => new AgentWorkApiError(status, body));

/**
 * 本人の参照可能な作業ページを取得する。所有token・更新権限を取得するAPIではない。
 * @param status 状態filter。undefinedは全状態
 * @param limit ページ件数。1〜100
 * @param offset 読み飛ばす件数。0〜100000
 * @param productKey undefinedは全製品、nullは未分類、文字列は保存されたcodeの完全一致
 * @returns 開始時刻・UUID降順の作業とBackend基準時刻
 * @throws AgentWorkApiError 認証・参照範囲・入力・通信先のHTTPエラー
 * @throws AgentWorkProductFilterUnsupportedError 接続先の適用条件が指定条件と一致しない場合
 */
export const getAgentWorkSessions = async (
  status: AgentWorkStatus | undefined,
  limit: number,
  offset: number,
  productKey?: string | null
): Promise<AgentWorkSessionPage> => {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) query.set("statusCode", status);
  if (productKey === null) query.set("unclassified", "true");
  else if (productKey !== undefined) query.set("productKey", productKey);
  const response = await HttpClient.getRequest(`/api/v1/agent-sessions?${query}`);
  await ensureSuccess(response);
  const payload = (await response.json()) as AgentWorkSessionPage;
  if (productKey !== undefined) {
    const applied = payload.productFilter;
    if (
      !applied ||
      typeof applied !== "object" ||
      applied.unclassified !== (productKey === null) ||
      (productKey === null ? applied.productKey != null : applied.productKey !== productKey)
    ) {
      throw new AgentWorkProductFilterUnsupportedError();
    }
  }
  return { ...payload, sessions: payload.sessions ?? [] };
};

/**
 * 公開識別子から本人の単一区間を取得する。一覧の状態・製品・ページ条件には依存しない。
 * @param target URLから検証済みのProject・Task・区間UUID
 * @returns 現在の閲覧権限で取得した区間。所有情報は取得しない
 * @throws AgentWorkApiError 認証・参照範囲・対象なし等のHTTP失敗
 * @throws Error 応答の識別子が指定した対象と一致しない場合
 */
export const getAgentWorkSession = async (
  target: AgentWorkSessionTarget
): Promise<AgentWorkSession> => {
  const response = await HttpClient.getRequest(
    `/api/v1/projects/${target.projectId}/tasks/${target.taskId}/agent-sessions/${encodeURIComponent(target.sessionId)}`
  );
  await ensureSuccess(response);
  const payload = (await response.json()) as AgentWorkSession | null;
  if (
    !payload ||
    payload.projectId !== target.projectId ||
    payload.taskId !== target.taskId ||
    payload.sessionId !== target.sessionId
  ) {
    throw new Error(DISPLAY_MESSAGES.agentWork.linkUnavailable);
  }
  return payload;
};

/**
 * 本人作業の成果ページを取得する。本文やartifactsの参照先を自動実行・取得しない。
 * @param session 一覧で取得したProject・Task・作業UUID
 * @param limit ページ件数。1〜100
 * @param offset 読み飛ばす件数。0〜100000
 * @returns 成果ID降順の変更不能な記録
 * @throws AgentWorkApiError 未認証・権限不足・対象なし・入力不正
 */
export const getAgentWorkRecords = async (
  session: AgentWorkSession,
  limit: number,
  offset: number
): Promise<AgentWorkRecordPage> => {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const response = await HttpClient.getRequest(
    `/api/v1/projects/${session.projectId}/tasks/${session.taskId}/agent-sessions/${encodeURIComponent(session.sessionId)}/records?${query}`
  );
  await ensureSuccess(response);
  const payload = (await response.json()) as AgentWorkRecordPage;
  return { ...payload, records: payload.records ?? [] };
};

/**
 * 開始日の範囲で本人の製品別変更・申告分類・正式計測を取得する。所有情報を取得・変更しない。
 * @param dateFrom 日本時間の開始日下限。yyyy-MM-dd
 * @param dateTo 開始日上限。両端を含み最大31日
 * @returns 選択した各区間全体と対象Taskの最新計測を分けた報告。旧接続の未対応を0件へ補完しない
 * @throws AgentWorkApiError 期間・認可・通信先のHTTP失敗
 */
export const getAgentWorkReport = async (
  dateFrom: string,
  dateTo: string
): Promise<AgentWorkReport> => {
  const query = new URLSearchParams({ dateFrom, dateTo });
  const response = await HttpClient.getRequest(`/api/v1/agent-work-report?${query}`);
  await ensureSuccess(response);
  const payload = (await response.json()) as AgentWorkReport;
  return {
    ...payload,
    products: payload.products ?? [],
    progressMeasurements: (payload.progressMeasurements ?? []).map(normalizeReportMeasurement),
    ...(payload.latestTaskMeasurements === undefined
      ? {}
      : {
          latestTaskMeasurements: normalizeLatestTaskMeasurements(payload.latestTaskMeasurements),
        }),
  };
};

/** 保存時の値を維持し、任意の根拠だけを検証する。正式率を採点から再計算しない。 */
const normalizeReportMeasurement = (
  measurement: AgentWorkReport["progressMeasurements"][number]
) => ({
  ...measurement,
  scoreBreakdown: normalizeProgressScoreBreakdown(measurement.scoreBreakdown),
  ...(measurement.importDiagnostics === undefined
    ? {}
    : { importDiagnostics: normalizeImportDiagnostics(measurement.importDiagnostics) }),
});

/** Backendの対象区間上限と同じ。対象Task数は区間数を超えない。 */
const MAXIMUM_LATEST_MEASUREMENTS = 200;
/** JSON numberとして正確に扱える識別子だけを使い、文字列を暗黙変換しない。 */
const isPositiveIdentifier = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
/** 保存済みの0点を保持し、欠落・非有限値・範囲外を補正しない。 */
const isFormalProgress = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

/** 欠落・不正・同Taskの重複を0件へ補完せず、収集済みの空listだけを保持する。 */
const normalizeLatestTaskMeasurements = (
  value: unknown
): AgentWorkReport["latestTaskMeasurements"] => {
  if (!Array.isArray(value) || value.length > MAXIMUM_LATEST_MEASUREMENTS) return null;
  const tasks = new Set<string>();
  const result: AgentWorkReport["progressMeasurements"] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
    const measurement = candidate as Partial<AgentWorkReport["progressMeasurements"][number]>;
    if (
      !isPositiveIdentifier(measurement.measurementId) ||
      !isPositiveIdentifier(measurement.projectId) ||
      !isPositiveIdentifier(measurement.taskId) ||
      !isFormalProgress(measurement.progressPercent) ||
      !isFormalProgress(measurement.previousProgressPercent) ||
      typeof measurement.schemaId !== "string" ||
      !measurement.schemaId.length ||
      typeof measurement.recordedAt !== "string" ||
      !Number.isFinite(Date.parse(measurement.recordedAt))
    )
      return null;
    const task = `${measurement.projectId}:${measurement.taskId}`;
    if (tasks.has(task)) return null;
    tasks.add(task);
    result.push(
      normalizeReportMeasurement(measurement as AgentWorkReport["progressMeasurements"][number])
    );
  }
  return result;
};
