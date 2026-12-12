import type { RouteLocationRaw } from "vue-router";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import type { Improvement } from "@/features/improvement/types/improvement";
import { isValidImprovementKeyFilter } from "@/features/improvement/utils/improvement";

/** URLから要求された課題。欠落と不正な指定を区別し、不正値をAPIへ渡さない。 */
export type ImprovementLinkRequest =
  | { kind: "none" }
  | { kind: "invalid" }
  | { kind: "target"; projectId: number; improvementKey: string };

/** Projectと完全一致の課題キーだけをURLから取り込む。本文や権限はURLへ含めない。 */
export const readImprovementLink = (query: unknown): ImprovementLinkRequest => {
  if (typeof query !== "object" || query === null || Array.isArray(query))
    return { kind: "invalid" };
  const { projectId, improvementKey } = query as Record<string, unknown>;
  if (projectId === undefined && improvementKey === undefined) return { kind: "none" };
  if (
    typeof projectId !== "string" ||
    !/^[1-9]\d*$/.test(projectId) ||
    !Number.isSafeInteger(Number(projectId)) ||
    typeof improvementKey !== "string" ||
    improvementKey === "" ||
    improvementKey !== improvementKey.trim() ||
    !isValidImprovementKeyFilter(improvementKey)
  )
    return { kind: "invalid" };
  return { kind: "target", projectId: Number(projectId), improvementKey };
};

/** 閲覧中の課題へ戻るための識別子だけを、名前付きrouteへ渡す。 */
export const buildImprovementLink = (
  improvement: Pick<Improvement, "projectId" | "improvementKey">
): RouteLocationRaw => ({
  name: ROUTE_NAMES.improvements,
  query: {
    projectId: String(improvement.projectId),
    improvementKey: improvement.improvementKey,
  },
});
