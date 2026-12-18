import { defineConfig, devices, type Project } from "@playwright/test";
import { resolve } from "node:path";
import { BROWSER_REGRESSION_FIXTURES } from "./test/e2e/support/databaseFixture";

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:8081";
const boardAuthStatePath = resolve("playwright/.auth/board-browser.json");
const dashboardAuthStatePath = resolve("playwright/.auth/dashboard-browser.json");
const myTasksAuthStatePath = resolve("playwright/.auth/my-tasks-browser.json");
const projectTemplateAuthStatePath = resolve("playwright/.auth/project-template-owner.json");
const taskRecurrenceAuthStatePath = resolve("playwright/.auth/recurrence-owner.json");
const authorizationAdminAuthStatePath = resolve(
  "playwright/.auth/authorization-admin-browser.json"
);
const attendanceMonthEmployeeAuthStatePath = resolve(
  "playwright/.auth/attendance-month-browser.json"
);
const wbsAuthStatePath = resolve("playwright/.auth/wbs-browser.json");
const billingAdminAuthStatePath = resolve("playwright/.auth/billing-admin-browser.json");

/** DBを使うjourneyだけが専用の認証setupを依存に持ち、不要なfixtureを起動しない。 */
const authenticationProjects: Project[] = BROWSER_REGRESSION_FIXTURES.map((fixture) => ({
  name: `auth-setup-${fixture}`,
  testMatch: /auth\.setup\.ts/,
  grep: new RegExp(`@fixture-${fixture}(?![\\w-])`),
  metadata: { databaseFixture: fixture },
  use: { ...devices["Desktop Chrome"], trace: "off", screenshot: "off" },
}));

/**
 * Stage 10DのブラウザE2E設定。
 * 認証setupはSession Cookieを扱うためtrace対象から外し、認証状態はGit管理外の一時fileだけへ保存する。
 */
export default defineConfig({
  testDir: "./test/e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  forbidOnly: Boolean(process.env.CI),
  reporter: [["line"]],
  globalSetup: "./test/e2e/support/globalSetup.ts",
  globalTeardown: "./test/e2e/support/globalTeardown.ts",
  webServer: {
    // production buildを使い、Vite開発時の遅延dependency最適化によるbrowser reloadをE2Eへ混在させない。
    command: "npm run build && npm run preview:e2e",
    url: baseUrl,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "pipe",
    stderr: "pipe",
  },
  use: {
    baseURL: baseUrl,
    timezoneId: "Asia/Tokyo",
    locale: "ja-JP",
    video: "off",
  },
  projects: [
    {
      name: "chromium-task-search",
      testMatch: /task-search-deadline\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-improvements",
      testMatch: /improvements\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-agent-work",
      testMatch: /agent-work\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    ...authenticationProjects,
    {
      name: "chromium-public-smoke",
      testMatch: /public-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-authenticated-smoke",
      testMatch: /authenticated-smoke\.spec\.ts/,
      dependencies: ["auth-setup-dashboard"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: dashboardAuthStatePath,
        // traceにはCookieやHeaderが入る可能性があるため、認証済みtestは安全な診断要約とscreenshotを使う。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "firefox-public-smoke",
      testMatch: /public-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Firefox"],
        storageState: { cookies: [], origins: [] },
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "firefox-authenticated-smoke",
      testMatch: /authenticated-smoke\.spec\.ts/,
      dependencies: ["auth-setup-dashboard"],
      use: {
        ...devices["Desktop Firefox"],
        storageState: dashboardAuthStatePath,
        // 認証済みtestはbrowserにかかわらずSession Cookieをtraceへ保存しない。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "webkit-public-smoke",
      testMatch: /public-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Safari"],
        storageState: { cookies: [], origins: [] },
        trace: "retain-on-failure",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "webkit-authenticated-smoke",
      testMatch: /authenticated-smoke\.spec\.ts/,
      dependencies: ["auth-setup-dashboard"],
      use: {
        ...devices["Desktop Safari"],
        storageState: dashboardAuthStatePath,
        // 認証済みtestはbrowserにかかわらずSession Cookieをtraceへ保存しない。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-my-tasks-journey",
      testMatch: /my-tasks-journey\.spec\.ts/,
      dependencies: ["auth-setup-my-tasks"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: myTasksAuthStatePath,
        // 認証済みjourneyはSession Cookieをtraceへ残さず、安全な診断要約だけをartifact化する。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-board-journey",
      testMatch: /board-journey\.spec\.ts/,
      dependencies: ["auth-setup-board"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: boardAuthStatePath,
        // 2 tabを含む認証済みjourneyでもSession Cookieをtraceへ保存しない。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-project-template-journey",
      testMatch: /project-template-journey\.spec\.ts/,
      dependencies: ["auth-setup-project-template"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: projectTemplateAuthStatePath,
        // snapshotとlineageをDBで照合し、Session Cookieを含むtraceは保存しない。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-task-recurrence-journey",
      testMatch: /task-recurrence-journey\.spec\.ts/,
      dependencies: ["auth-setup-task-recurrence"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: taskRecurrenceAuthStatePath,
        // 規則versionと生成履歴はDBで照合し、Session Cookieを含むtraceは保存しない。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-authorization-journey",
      testMatch: /authorization-journey\.spec\.ts/,
      dependencies: ["auth-setup-authorization"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: authorizationAdminAuthStatePath,
        // 失効対象を含むSession Cookieはtraceへ保存せず、画面とDBの確定値で診断する。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-wbs-journey",
      testMatch: /wbs-journey\.spec\.ts/,
      dependencies: ["auth-setup-wbs-journey"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: wbsAuthStatePath,
        // 認証済みjourneyはSession Cookieをtraceへ残さず、安全な診断要約だけをartifact化する。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-attendance-month-journey",
      testMatch: /attendance-month-journey\.spec\.ts/,
      dependencies: ["auth-setup-attendance-month"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: attendanceMonthEmployeeAuthStatePath,
        // 3 accountの認証Cookieを扱うためtraceへ保存せず、画面状態と監査DBで診断する。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
    {
      name: "chromium-billing-journey",
      testMatch: /billing-journey\.spec\.ts/,
      dependencies: ["auth-setup-billing"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: billingAdminAuthStatePath,
        // 本人・管理者のSession Cookieを扱うためtraceへ保存せず、画面とDBの確定値で診断する。
        trace: "off",
        screenshot: "only-on-failure",
      },
    },
  ],
});
