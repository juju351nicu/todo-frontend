import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";

import { AUTHENTICATED_HOME_ROUTE_NAME, LOGIN_REQUIRED_QUERY } from "@/app/router/authorization";
import { LOGIN_RETURN_QUERY_KEY, readLoginReturnPath } from "@/app/router/loginReturn";
import AuthApi, { AuthApiError } from "@/features/auth/api/authApi";
import { useUserStore } from "@/features/auth/stores/user";
import type { LoginRequest } from "@/features/auth/types/auth";
import { DISPLAY_MESSAGES } from "@/shared/constants/displayMessages";
import { resolveApiErrorMessages } from "@/shared/utils/apiError";

const LOGIN_INPUT_ERROR_CODES: ReadonlySet<string> = new Set(["INVALID_REQUEST_BODY"]);

const OAUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  email_required: DISPLAY_MESSAGES.auth.oauth.emailRequired,
  account_unavailable: DISPLAY_MESSAGES.auth.oauth.accountUnavailable,
  unsupported_provider: DISPLAY_MESSAGES.auth.oauth.unsupportedProvider,
  login_failed: DISPLAY_MESSAGES.auth.oauth.loginFailed,
};

/**
 * 画面遷移元が付けたqueryの値を1件だけ取り出す。同じkeyが複数ある場合は先頭を使う。
 *
 * @param value `route.query`の値
 * @returns 文字列でない（未指定・null）場合はundefined
 */
const readQueryValue = (value: unknown): string | undefined => {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : undefined;
};

/**
 * ログイン画面の入力、Session復元、OAuth2開始および認証後遷移を提供する。
 * 認証後は検証済みの保護画面へ戻り、指定がなければDashboardへ進む。現在permissionはRouter guardで再確認する。
 *
 * `loginNotice`は、Router guardが未ログインの保護画面アクセスをLoginへ戻したとき（`LOGIN_REQUIRED_QUERY`）の
 * 案内文。エラーではないため`errorMessages`とは分け、ログイン操作を始めても消さない。
 */
export const useLoginPage = () => {
  const route = useRoute();
  const router = useRouter();
  const userStore = useUserStore();

  const errorMessages = ref<string[]>([]);
  const loginNotice = ref<string>("");
  const isLoading = ref(false);
  const isShowModal = ref(false);
  const loginForm = ref<LoginRequest>({
    loginId: "",
    password: "",
  });
  const showPassword = ref(false);

  /** エラー一覧を設定し、ログイン画面の通知Modalを表示する。 */
  const showErrors = (messages: string[]): void => {
    errorMessages.value = messages;
    isShowModal.value = true;
  };

  /** queryは外部入力として検証し、既存のroute定義と認可guardを通る復帰先だけを使う。 */
  const readReturnPath = (): string | undefined =>
    readLoginReturnPath(route.query[LOGIN_RETURN_QUERY_KEY], (path) => router.resolve(path));

  /** 復帰先を現在のqueryから読み、入力待ち中に変更された古いリンクへ戻さない。 */
  const resolveLoginDestination = () => readReturnPath() ?? { name: AUTHENTICATED_HOME_ROUTE_NAME };

  /**
   * ログイン画面を初期化する。既存Sessionがあれば復帰先へ移動し、なければ要ログインの案内とOAuth2エラーを
   * queryから表示する。表示した案内はURLから除き、検証済みの復帰先はログイン前の再読込に備えて保持する。
   */
  const initialize = async (): Promise<void> => {
    if (await userStore.restoreSession(true)) {
      await router.push(resolveLoginDestination());
      return;
    }

    const isLoginRequired = readQueryValue(route.query.reason) === LOGIN_REQUIRED_QUERY.reason;
    const oauthError = readQueryValue(route.query.oauthError);
    const returnPath = readReturnPath();
    const hasInvalidReturnPath =
      route.query[LOGIN_RETURN_QUERY_KEY] !== undefined && returnPath === undefined;
    if (!isLoginRequired && oauthError === undefined && !hasInvalidReturnPath) {
      return;
    }

    if (isLoginRequired) {
      loginNotice.value = DISPLAY_MESSAGES.auth.loginRequired;
    }
    if (oauthError !== undefined) {
      showErrors([OAUTH_ERROR_MESSAGES[oauthError] ?? OAUTH_ERROR_MESSAGES.login_failed]);
    }
    await router.replace({
      path: route.path,
      query: returnPath ? { [LOGIN_RETURN_QUERY_KEY]: returnPath } : {},
    });
  };

  /** ログインIDとパスワードでログインする。 */
  const submitForm = async (): Promise<void> => {
    if (isLoading.value) {
      return;
    }
    isLoading.value = true;
    isShowModal.value = false;
    errorMessages.value = [];
    try {
      if (!(await userStore.authLogin({ ...loginForm.value }))) {
        showErrors([DISPLAY_MESSAGES.auth.sessionRestoreFailed]);
        return;
      }
      await router.push(resolveLoginDestination());
    } catch (error: unknown) {
      if (error instanceof AuthApiError) {
        if (error.status === 401) {
          showErrors([DISPLAY_MESSAGES.auth.credentialsRejected]);
          return;
        }
        if (error.status === 400) {
          showErrors(
            resolveApiErrorMessages(
              error.errorResponse,
              LOGIN_INPUT_ERROR_CODES,
              DISPLAY_MESSAGES.auth.invalidInput
            )
          );
          return;
        }
        if (error.status === 403) {
          showErrors([DISPLAY_MESSAGES.auth.requestForbidden]);
          return;
        }
        showErrors([DISPLAY_MESSAGES.auth.loginFailed]);
        return;
      }
      showErrors([DISPLAY_MESSAGES.common.connectionFailed]);
    } finally {
      isLoading.value = false;
    }
  };

  /** GitHub OAuth2ログインを開始する。 */
  const submitGithub = (): void => {
    window.location.assign(AuthApi.getGitHubAuthorizationUrl());
  };

  return {
    errorMessages,
    initialize,
    isLoading,
    isShowModal,
    loginForm,
    loginNotice,
    showPassword,
    submitForm,
    submitGithub,
  };
};
