import type { RouteLocationRaw, RouteLocationResolved } from "vue-router";
import { LOGIN_REQUIRED_QUERY } from "@/app/router/authorization";
import { ROUTE_NAMES } from "@/app/router/routeNames";

/** Login URLで保持する、同一アプリ内の保護画面への復帰先。本文や認証情報を持たない。 */
export const LOGIN_RETURN_QUERY_KEY = "returnTo";
/** 復帰URLの上限。過大なqueryをログインの遷移先へ持ち込まない。 */
const MAXIMUM_RETURN_PATH_LENGTH = 4096;

/** control文字・空白・backslashによるbrowserのURL解釈変更を防ぐ。 */
const hasUnsafePathCharacters = (value: string): boolean =>
  Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 32 || code === 127 || character === "\\";
  });

/** browserが外部URLや別pathとして解釈する指定を、Routerへ渡す前に拒否する。 */
const isInternalPath = (value: unknown): value is string => {
  if (
    typeof value !== "string" ||
    value.length > MAXIMUM_RETURN_PATH_LENGTH ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    hasUnsafePathCharacters(value)
  )
    return false;
  try {
    const path = decodeURIComponent(value.split(/[?#]/, 1)[0]);
    return path.startsWith("/") && !path.startsWith("//") && !hasUnsafePathCharacters(path);
  } catch {
    return false;
  }
};

/**
 * queryの単一文字列を既知の保護routeへ解決する。認証後のpermission判定は通常のguardへ委ねる。
 * @param value Login queryの現在値。配列・欠落・外部URLは採用しない。
 * @param resolve 現在のRouterと同じroute定義による解決。未知・公開route・Loginは復帰先にしない。
 * @returns 正規化したアプリ内fullPath。不正・対象外ではundefined。
 */
export const readLoginReturnPath = (
  value: unknown,
  resolve: (path: string) => Pick<RouteLocationResolved, "name" | "fullPath" | "meta">
): string | undefined => {
  if (!isInternalPath(value)) return undefined;
  try {
    const target = resolve(value);
    if (
      target.name === ROUTE_NAMES.login ||
      !(target.meta.requiresAuth || target.meta.requiredAnyPermissions?.length) ||
      !isInternalPath(target.fullPath)
    )
      return undefined;
    return target.fullPath;
  } catch {
    return undefined;
  }
};

/** Router自身が保持する保護画面のfullPathだけをLoginへ渡し、Sessionや入力本文を追加しない。 */
export const buildLoginRequiredLocation = (returnPath?: string): RouteLocationRaw => ({
  name: ROUTE_NAMES.login,
  query: {
    ...LOGIN_REQUIRED_QUERY,
    ...(isInternalPath(returnPath) ? { [LOGIN_RETURN_QUERY_KEY]: returnPath } : {}),
  },
});
