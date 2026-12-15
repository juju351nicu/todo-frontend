import { describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { routes } from "@/app/router/routes";
import { buildLoginRequiredLocation, readLoginReturnPath } from "@/app/router/loginReturn";

const router = createRouter({ history: createMemoryHistory(), routes });
const resolve = (path) => router.resolve(path);
const target = "/agent-work?projectId=1&taskId=1150&sessionId=11111111-1111-4111-8111-111111111111";

describe("ローカルログイン後のアプリ内復帰先", () => {
  it.each([
    target,
    "/improvements?projectId=1&improvementKey=WM-ONE",
    "/projects/1/board?taskId=15#detail",
  ])("既知の保護画面%sを識別子・anchor付きで保持する", (path) => {
    expect(readLoginReturnPath(path, resolve)).toBe(path);
    expect(buildLoginRequiredLocation(path)).toEqual({
      name: "Login",
      query: { reason: "login_required", returnTo: path },
    });
  });
  it.each([
    undefined,
    null,
    15,
    [target],
    [target, target],
    "",
    "https://example.invalid/agent-work",
    "//example.invalid/agent-work",
    "javascript:alert(1)",
    "/\\example.invalid",
    "/%5cexample.invalid",
    "/%2f%2fexample.invalid",
    "/%GG",
    " /agent-work",
    "/agent-work\n",
    "/login",
    "/inquiry",
    "/unknown-screen",
    "/agent-work?padding=" + "a".repeat(4096),
  ])("不正・重複・外部・公開・未知の指定を採用しない case %#", (value) => {
    expect(readLoginReturnPath(value, resolve)).toBeUndefined();
  });
  it("4096文字の保護URLを受け取り、上限超過とcontrol文字は解決前に拒否する", () => {
    const prefix = "/agent-work?padding=";
    const boundary = prefix + "a".repeat(4096 - prefix.length);
    expect(readLoginReturnPath(boundary, resolve)).toBe(boundary);
    const spy = vi.fn(resolve);
    expect(readLoginReturnPath(boundary + "a", spy)).toBeUndefined();
    expect(readLoginReturnPath("/agent-work\u0000", spy)).toBeUndefined();
    expect(spy).not.toHaveBeenCalled();
  });
  it("解決失敗や外部へ変わった応答を復帰先にしない", () => {
    expect(
      readLoginReturnPath(target, () => {
        throw new Error("route unavailable");
      })
    ).toBeUndefined();
    expect(
      readLoginReturnPath(target, () => ({
        name: "AgentWork",
        meta: { requiresAuth: true },
        fullPath: "https://example.invalid",
      }))
    ).toBeUndefined();
  });
});
