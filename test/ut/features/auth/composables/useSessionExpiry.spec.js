import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSessionExpiry } from "@/features/auth/composables/useSessionExpiry";
import { useUserStore } from "@/features/auth/stores/user";

const mocks = vi.hoisted(() => ({
  router: {
    push: vi.fn(),
    currentRoute: { value: undefined },
    resolve: vi.fn(),
  },
}));

vi.mock("vue-router", () => ({
  useRouter: () => mocks.router,
}));

describe("useSessionExpiry", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    mocks.router.push.mockResolvedValue(undefined);
    mocks.router.currentRoute.value = undefined;
    mocks.router.resolve.mockImplementation((path) => ({
      name: "AgentWork",
      fullPath: path,
      meta: { requiresAuth: true },
    }));
    useUserStore().setSessionUser({
      accountId: 7,
      username: "user07",
      displayName: "利用者",
      roleCodes: [],
      permissionCodes: [],
    });
  });

  it("画面の片付け → Session破棄 → Login遷移の順に行う", async () => {
    const userStore = useUserStore();
    const order = [];
    const cleanup = vi.fn(() => order.push(`cleanup:${userStore.accountId}`));
    mocks.router.push.mockImplementation(async () => {
      order.push(`push:${userStore.accountId}`);
    });
    const { expireSession } = useSessionExpiry();

    await expireSession(cleanup);

    // 片付けはSession情報が残っているうちに呼ばれ、遷移の時点では破棄済みになる。
    expect(order).toEqual(["cleanup:7", "push:null"]);
    expect(mocks.router.push).toHaveBeenCalledWith({ name: "Login" });
  });

  it("401では片付け前の保護画面URLをLoginへ渡し、Sessionを残さない", async () => {
    const returnTo =
      "/agent-work?projectId=1&taskId=1150&sessionId=11111111-1111-4111-8111-111111111111";
    mocks.router.currentRoute.value = {
      name: "AgentWork",
      fullPath: returnTo,
      meta: { requiresAuth: true },
    };
    const { expireSession } = useSessionExpiry();
    await expireSession(() => {
      mocks.router.currentRoute.value = undefined;
    });
    expect(mocks.router.push).toHaveBeenCalledWith({
      name: "Login",
      query: { reason: "login_required", returnTo },
    });
    expect(useUserStore().accountId).toBeNull();
  });
  it("Login遷移後に届いた並行401でも元の保護画面を失わない", async () => {
    const returnTo = "/agent-work?projectId=1&taskId=1150";
    mocks.router.currentRoute.value = {
      name: "Login",
      fullPath: "/login",
      meta: {},
      query: { returnTo },
    };
    const { expireSession } = useSessionExpiry();
    await expireSession();
    expect(mocks.router.push).toHaveBeenCalledWith({
      name: "Login",
      query: { reason: "login_required", returnTo },
    });
  });
  it("片付けを省略しても、Sessionを破棄してLoginへ戻す", async () => {
    const { expireSession } = useSessionExpiry();

    await expireSession();

    expect(useUserStore().accountId).toBeNull();
    expect(mocks.router.push).toHaveBeenCalledTimes(1);
  });

  it("続けて呼ばれても毎回Loginへ戻す（ログインし直した後の401でも戻すため）", async () => {
    const { expireSession } = useSessionExpiry();

    await expireSession();
    await expireSession();

    expect(mocks.router.push).toHaveBeenCalledTimes(2);
  });
});
