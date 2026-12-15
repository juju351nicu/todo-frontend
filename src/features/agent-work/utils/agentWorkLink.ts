import type { RouteLocationRaw } from "vue-router";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import type { AgentWorkSession } from "@/features/agent-work/types/agentWork";

/** 単一区間の参照に必要な公開識別子。所有tokenや本文を持たない。 */
export type AgentWorkSessionTarget = Pick<AgentWorkSession, "projectId" | "taskId" | "sessionId">;

/** URLの指定なしと不正な指定を区別し、不正値をAPIへ渡さない。 */
export type AgentWorkLinkRequest =
  { kind: "none" } | { kind: "invalid" } | ({ kind: "target" } & AgentWorkSessionTarget);

/** JavaのTask識別子と同じ上限。Projectは安全なJSON整数まで扱う。 */
const MAXIMUM_TASK_ID = 2147483647;
/** 署名や所有権を表さない公開UUIDの書式。大文字入力も同じ区間へ正規化する。 */
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Project・Task・区間の単一文字列だけを受け取り、重複queryや部分指定を拒否する。 */
export const readAgentWorkLink = (query: unknown): AgentWorkLinkRequest => {
  if (typeof query !== "object" || query === null || Array.isArray(query))
    return { kind: "invalid" };
  const { projectId, taskId, sessionId } = query as Record<string, unknown>;
  if (projectId === undefined && taskId === undefined && sessionId === undefined)
    return { kind: "none" };
  const isIdentifier = (value: unknown): value is string =>
    typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
  if (
    !isIdentifier(projectId) ||
    !isIdentifier(taskId) ||
    Number(taskId) > MAXIMUM_TASK_ID ||
    typeof sessionId !== "string" ||
    !SESSION_ID_PATTERN.test(sessionId)
  )
    return { kind: "invalid" };
  return {
    kind: "target",
    projectId: Number(projectId),
    taskId: Number(taskId),
    sessionId: sessionId.toLowerCase(),
  };
};

/** 閲覧中の区間へ戻る識別子だけを名前付きrouteへ渡す。 */
export const buildAgentWorkSessionLink = (session: AgentWorkSessionTarget): RouteLocationRaw => ({
  name: ROUTE_NAMES.agentWork,
  query: {
    projectId: String(session.projectId),
    taskId: String(session.taskId),
    sessionId: session.sessionId,
  },
});
