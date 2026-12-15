import { describe, expect, it } from "vitest";
import {
  buildAgentWorkSessionLink,
  readAgentWorkLink,
} from "@/features/agent-work/utils/agentWorkLink";

const sessionId = "11111111-ABCD-4111-8111-111111111111";
const query = { projectId: "1", taskId: "15", sessionId };

describe("AI区間の公開識別子リンク", () => {
  it("単一UUIDと正の整数だけを読み、大文字を正規化する", () => {
    expect(readAgentWorkLink(query)).toEqual({
      kind: "target",
      projectId: 1,
      taskId: 15,
      sessionId: sessionId.toLowerCase(),
    });
    expect(
      readAgentWorkLink({
        ...query,
        projectId: String(Number.MAX_SAFE_INTEGER),
        taskId: "2147483647",
      }).kind
    ).toBe("target");
    expect(readAgentWorkLink({ unrelated: "keep" })).toEqual({ kind: "none" });
  });
  it.each([
    null,
    [],
    "",
    { projectId: "1" },
    { taskId: "15" },
    { sessionId },
    { ...query, projectId: ["1", "1"] },
    { ...query, taskId: ["15"] },
    { ...query, sessionId: [sessionId] },
    { ...query, projectId: "0" },
    { ...query, projectId: "01" },
    { ...query, projectId: "1.0" },
    { ...query, projectId: " 1" },
    { ...query, projectId: "9007199254740992" },
    { ...query, taskId: "2147483648" },
    { ...query, taskId: "-1" },
    { ...query, sessionId: "../records" },
    { ...query, sessionId: `${sessionId} ` },
    { ...query, sessionId: null },
    { ...query, taskId: 15 },
  ])("不正・部分指定・重複をAPI対象へ変換しない case %#", (value) => {
    expect(readAgentWorkLink(value)).toEqual({ kind: "invalid" });
  });
  it("URLへ区間の本文・作業場所・所有情報を含めない", () => {
    const link = buildAgentWorkSessionLink({
      projectId: 1,
      taskId: 15,
      sessionId,
      ownerToken: "secret",
      threadLabel: "private",
      workspacePath: "/private",
    });
    expect(link).toEqual({ name: "AgentWork", query });
  });
});
