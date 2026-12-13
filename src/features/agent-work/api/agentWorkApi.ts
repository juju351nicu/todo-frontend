import type {
  AgentWorkRecordPage,
  AgentWorkSession,
  AgentWorkSessionPage,
  AgentWorkStatus,
} from "@/features/agent-work/types/agentWork";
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
 * @returns 選択した各区間全体の報告。旧分類を推測して補完しない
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
    progressMeasurements: (payload.progressMeasurements ?? []).map((measurement) => ({
      ...measurement,
      scoreBreakdown: normalizeProgressScoreBreakdown(measurement.scoreBreakdown),
      ...(measurement.importDiagnostics === undefined
        ? {}
        : { importDiagnostics: normalizeImportDiagnostics(measurement.importDiagnostics) }),
    })),
  };
};
