import type { AgentWorkActivityCode } from "@/features/agent-work/types/agentWork";
import type { AgentWorkProductReport } from "@/features/agent-work/types/agentWorkReport";
/** 分類コードと表示名。率は申告分類内の延べ経過時間から求める。 */
export const AGENT_WORK_ACTIVITIES: ReadonlyArray<{ code: AgentWorkActivityCode; label: string }> =
  [
    { code: "IMPLEMENTATION", label: "実装" },
    { code: "INVESTIGATION", label: "調査" },
    { code: "VERIFICATION", label: "検証" },
    { code: "DOCUMENTATION", label: "資料" },
  ];
/** 最大31日の実在するISO開始日範囲かを判定し、端末timezoneに依存しない。 */
export const isValidAgentWorkReportRange = (dateFrom: string, dateTo: string): boolean => {
  const isoDate = (value: string): number | null => {
    if (value.startsWith("0000") || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const parsed = Date.parse(`${value}T00:00:00Z`);
    return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
      ? parsed
      : null;
  };
  const from = isoDate(dateFrom);
  const to = isoDate(dateTo);
  return from !== null && to !== null && to >= from && (to - from) / 86400000 < 31;
};
/** 0秒・未分類でもNaNを出さず、分類別の時間と割合を表示用に変換する。 */
export const buildAgentWorkActivityRows = (
  product: Pick<AgentWorkProductReport, "activityMillis">
) => {
  const values = AGENT_WORK_ACTIVITIES.map(({ code, label }) => {
    const millis = product.activityMillis[code] ?? 0;
    return { code, label, millis: Number.isFinite(millis) && millis > 0 ? millis : 0 };
  });
  const total = values.reduce((sum, entry) => sum + entry.millis, 0);
  return values.map((entry) => ({
    ...entry,
    percent: total > 0 ? Math.round((1000 * entry.millis) / total) / 10 : 0,
  }));
};
