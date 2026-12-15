import { useRouter } from "vue-router";

import {
  buildLoginRequiredLocation,
  LOGIN_RETURN_QUERY_KEY,
  readLoginReturnPath,
} from "@/app/router/loginReturn";
import { ROUTE_NAMES } from "@/app/router/routeNames";
import { useUserStore } from "@/features/auth/stores/user";

/**
 * Sessionが切れた（Backendが401を返した）ときに、ログイン画面へ戻す手順を1か所にまとめるcomposable。
 *
 * 手順は「画面の状態の片付け（任意）→ 画面に残したSession情報の破棄 → ログイン画面へ遷移」の順に固定する。
 * 片付けを先に行うのは、遷移の途中でDialogや他人のデータが一瞬でも残って見えないようにするため。
 * 401かどうかの判定（`isUnauthorizedApiError`）と、401以外のエラーの表示は呼出側が行う。
 *
 * 並行した要求が続けて401になったときに遷移を1回にまとめる仕組みは持たない。Login上の有効な復帰先は保持する。
 * 画面の外（ヘッダーの通知等）でも使い、ログインし直した後の401でも必ず戻すため。
 * 1回にまとめる必要がある画面（WBS）は、呼出側で記録してから呼ぶ。
 *
 * `setup`（composableの呼出し）の中で呼ぶ。Pinia storeのactionからは`useRouter`を使えないため使わない。
 *
 * @returns Sessionを破棄してログイン画面へ戻す`expireSession`
 */
export const useSessionExpiry = () => {
  const router = useRouter();
  const userStore = useUserStore();

  /**
   * 画面の状態を片付け、Session情報を破棄してログイン画面へ遷移する。
   *
   * @param cleanup 遷移の前に画面の状態（開いているDialog・取得済みのデータ等）を捨てる処理。なければ省略する
   */
  const expireSession = async (cleanup?: () => void): Promise<void> => {
    const currentRoute = router.currentRoute?.value;
    // 片付けでURLが変わる場合も、401を受けた保護画面への復帰先を先に確定する。
    const protectedPath =
      currentRoute &&
      (currentRoute.meta.requiresAuth || currentRoute.meta.requiredAnyPermissions?.length)
        ? currentRoute.fullPath
        : undefined;
    const returnPath =
      protectedPath ??
      (currentRoute?.name === ROUTE_NAMES.login
        ? readLoginReturnPath(currentRoute.query[LOGIN_RETURN_QUERY_KEY], (path) =>
            router.resolve(path)
          )
        : undefined);
    const destination = returnPath
      ? buildLoginRequiredLocation(returnPath)
      : { name: ROUTE_NAMES.login };
    cleanup?.();
    userStore.clearSession();
    await router.push(destination);
  };

  return { expireSession };
};
