import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  guard: null,
  restoreSession: vi.fn(),
  permissions: ["TASK_READ"],
}));
vi.mock("vue-router", () => ({
  createWebHistory: () => ({}),
  createRouter: () => ({
    beforeEach: (guard) => {
      mocks.guard = guard;
    },
  }),
}));
vi.mock("@/features/auth/stores/user", () => ({
  useUserStore: () => ({
    restoreSession: mocks.restoreSession,
    permissionCodes: mocks.permissions,
  }),
}));
import "@/app/router/index";

describe("未認証の保護画面からの復帰URL", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.restoreSession.mockResolvedValue(false);
    mocks.permissions = ["TASK_READ"];
  });
  it("元の区間識別子を保ったLogin遷移を返す", async () => {
    const fullPath =
      "/agent-work?projectId=1&taskId=1150&sessionId=11111111-1111-4111-8111-111111111111";
    expect(
      await mocks.guard({
        fullPath,
        meta: { requiresAuth: true, requiredAnyPermissions: ["TASK_READ"] },
      })
    ).toEqual({ name: "Login", query: { reason: "login_required", returnTo: fullPath } });
  });
  it("復帰先も現在のpermissionで拒否し、公開画面ではSessionを取得しない", async () => {
    mocks.restoreSession.mockResolvedValue(true);
    mocks.permissions = [];
    expect(
      await mocks.guard({
        fullPath: "/agent-work",
        meta: { requiresAuth: true, requiredAnyPermissions: ["TASK_READ"] },
      })
    ).toEqual({ name: "AccessDenied" });
    mocks.restoreSession.mockClear();
    expect(await mocks.guard({ fullPath: "/login", meta: {} })).toBe(true);
    expect(mocks.restoreSession).not.toHaveBeenCalled();
  });
});
