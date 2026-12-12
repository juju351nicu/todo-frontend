import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import configuration from "../../../playwright.config";
import { BROWSER_REGRESSION_FIXTURES } from "../../e2e/support/databaseFixture";

const projects = configuration.projects;
const authSource = readFileSync("test/e2e/auth.setup.ts", "utf8");

describe("実DBが必要なprojectの依存関係", () => {
  it.each([
    ["chromium-improvements"],
    ["chromium-agent-work"],
    ["chromium-public-smoke"],
    ["firefox-public-smoke"],
    ["webkit-public-smoke"],
  ])("%s はDBの認証setupを起動しない", (name) => {
    const project = projects.find((candidate) => candidate.name === name);
    expect(project).toBeDefined();
    expect(project.dependencies ?? []).toEqual([]);
  });

  it.each([
    ["chromium-authenticated-smoke", "dashboard"],
    ["firefox-authenticated-smoke", "dashboard"],
    ["webkit-authenticated-smoke", "dashboard"],
    ["chromium-my-tasks-journey", "my-tasks"],
    ["chromium-board-journey", "board"],
    ["chromium-project-template-journey", "project-template"],
    ["chromium-task-recurrence-journey", "task-recurrence"],
    ["chromium-authorization-journey", "authorization"],
    ["chromium-wbs-journey", "wbs-journey"],
    ["chromium-attendance-month-journey", "attendance-month"],
    ["chromium-billing-journey", "billing"],
  ])("%s は %s だけのsetupに依存する", (name, fixture) => {
    const project = projects.find((candidate) => candidate.name === name);
    expect(project.dependencies).toEqual([`auth-setup-${fixture}`]);
  });

  it.each(BROWSER_REGRESSION_FIXTURES)("%s のsetupは同じfixtureの認証だけを選択する", (fixture) => {
    const project = projects.find((candidate) => candidate.name === `auth-setup-${fixture}`);
    expect(project.metadata).toEqual({ databaseFixture: fixture });
    expect(project.dependencies ?? []).toEqual([]);
    const expectedAccounts =
      fixture === "attendance-month" ? 3 : ["authorization", "billing"].includes(fixture) ? 2 : 1;
    expect(authSource.match(new RegExp(`tag: "@fixture-${fixture}"`, "g"))).toHaveLength(
      expectedAccounts
    );
    for (const candidate of BROWSER_REGRESSION_FIXTURES) {
      expect(project.grep.test(`認証状態を準備する @fixture-${candidate}`)).toBe(
        candidate === fixture
      );
    }
  });
});
