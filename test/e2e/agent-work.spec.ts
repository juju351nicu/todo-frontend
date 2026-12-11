import { expect, test, type Page, type Route } from "@playwright/test";

const NOW = "2026-11-28T14:00:00Z";
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const SESSIONS = [
  {
    sessionId: FIRST,
    projectId: 1,
    taskId: 15,
    workspacePath: "/workspace/optimus",
    agentName: "Codex",
    threadLabel: "Optimus移行",
    gitHead: null,
    statusCode: "RUNNING",
    startedAt: NOW,
    lastHeartbeatAt: NOW,
    endedAt: null,
    stale: false,
    elapsedSeconds: 60,
    version: 0,
  },
  {
    sessionId: SECOND,
    projectId: 2,
    taskId: 20,
    workspacePath: "/workspace/dinos/" + "長い作業場所".repeat(35),
    agentName: "Codex",
    threadLabel: "DINOS調査",
    gitHead: null,
    statusCode: "RUNNING",
    startedAt: NOW,
    lastHeartbeatAt: NOW,
    endedAt: null,
    stale: true,
    elapsedSeconds: 1200,
    version: 1,
  },
];

/** Sessionと業務応答を合成し、実DB・資格情報・外部参照を使わず表示と操作を確認する。 */
const mockApplication = async (
  page: Page,
  options: { empty?: boolean; unauthorized?: boolean; readable?: boolean; creatable?: boolean } = {}
) => {
  const created: Record<string, unknown>[] = [];
  let savedTask: Record<string, unknown> | null = null;
  const project = {
    projectId: 3,
    projectKey: "WM",
    name: "Work Management",
    description: "改善を追跡する",
    status: "ACTIVE",
    projectRole: "OWNER",
    createdBy: 1,
    createdAt: NOW,
    updatedAt: NOW,
    version: 0,
    members: [
      {
        accountId: 1,
        projectRole: "OWNER",
        displayName: "検証担当者",
        accountStatus: "ACTIVE",
        joinedAt: NOW,
        assignedBy: 1,
        version: 0,
      },
    ],
    taskStatuses: [
      {
        taskStatusId: 31,
        statusCode: "TODO",
        name: "未着手",
        position: 1000,
        completed: false,
        version: 0,
      },
    ],
  };
  await page.route("**/api/v1/**", async (route: Route) => {
    const url = new URL(route.request().url());
    const headers = {
      "access-control-allow-origin": new URL(
        page.url() === "about:blank" ? "http://localhost:8081" : page.url()
      ).origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type,x-xsrf-token",
    };
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    let body: unknown = {};
    if (url.pathname.endsWith("/session"))
      body = {
        accountId: 1,
        username: "ui-agent-test",
        displayName: "UI検証",
        roleCodes: ["USER"],
        permissionCodes:
          options.readable === false
            ? []
            : options.creatable
              ? ["TASK_READ", "TASK_CREATE", "PROJECT_READ"]
              : ["TASK_READ"],
      };
    else if (url.pathname.endsWith("/time-tracking/current"))
      body = { serverTime: NOW, timer: null };
    else if (url.pathname.endsWith("/notifications"))
      body = {
        unreadEventCount: 0,
        unresolvedAlertCount: 0,
        badgeCount: 0,
        events: [],
        alerts: [],
        generatedAt: NOW,
      };
    else if (url.pathname === "/api/v1/agent-sessions") {
      if (options.unauthorized) {
        await route.fulfill({ status: 401, headers });
        return;
      }
      const sessions =
        options.empty || url.searchParams.get("statusCode") === "FINISHED" ? [] : SESSIONS;
      body = { sessions, totalElements: sessions.length, serverTime: NOW };
    } else if (url.pathname === "/api/v1/csrf") {
      body = {
        headerName: "X-XSRF-TOKEN",
        parameterName: "_csrf",
        token: "local-improvement-fixture",
      };
    } else if (url.pathname === "/api/v1/projects") {
      body = { projects: [project] };
    } else if (url.pathname === "/api/v1/projects/3") {
      body = project;
    } else if (url.pathname === "/api/v1/projects/3/board") {
      body = {
        projectId: 3,
        projectName: project.name,
        columns: [{ ...project.taskStatuses[0], tasks: savedTask ? [savedTask] : [] }],
      };
    } else if (url.pathname === "/api/v1/projects/3/tasks" && route.request().method() === "POST") {
      const payload = route.request().postDataJSON() as Record<string, unknown>;
      created.push(payload);
      savedTask = {
        ...payload,
        taskId: 501,
        projectId: 3,
        taskType: "TASK",
        position: 1000,
        archived: false,
        createdBy: 1,
        createdAt: NOW,
        updatedAt: NOW,
        version: 0,
      };
      body = savedTask;
    } else if (url.pathname === "/api/v1/projects/3/tasks/501") {
      body = savedTask;
    } else if (url.pathname.endsWith("/records")) {
      body = {
        records: [
          {
            recordId: 1,
            sessionId: FIRST,
            kind: "VERIFICATION",
            summary: "検証結果を保存しました",
            verification: "<img src=x onerror=alert(1)>",
            artifacts: "https://example.invalid/do-not-fetch",
            gitHead: null,
            recordedAt: NOW,
          },
        ],
        totalElements: 1,
      };
    }
    await route.fulfill({ json: body, headers });
  });
  return { created };
};

test("並行する案件・応答待ち・成果を表示し参照本文をHTMLとして実行しない", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.url().startsWith("https://example.invalid")) external.push(request.url());
  });
  await mockApplication(page);
  await page.goto("/agent-work");
  await expect(page.getByRole("heading", { name: "AI作業", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await expect(page.getByRole("link", { name: "AI作業", exact: true })).toHaveAttribute(
    "href",
    "/agent-work"
  );
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await expect(page.getByRole("heading", { name: "Optimus移行" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "DINOS調査" })).toBeVisible();
  await expect(page.getByText("応答待ち", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Optimus移行の成果・検証を見る" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("検証結果を保存しました")).toBeVisible();
  await expect(dialog.getByText("<img src=x onerror=alert(1)>", { exact: true })).toBeVisible();
  await expect(
    dialog.getByText("https://example.invalid/do-not-fetch", { exact: true })
  ).toBeVisible();
  await expect(dialog.locator("img")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("ai-work-desktop.png"), fullPage: true });
});

test("状態filterで終了済みの空一覧へ切り替える", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/agent-work");
  await expect(page.getByRole("heading", { name: "Optimus移行" })).toBeVisible();
  await page.getByRole("combobox", { name: "状態" }).click();
  await page.getByRole("option", { name: "終了", exact: true }).click();
  await expect(page.getByText("この条件のAI作業はありません。")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Optimus移行" })).toHaveCount(0);
});

test("空一覧でも人の実績とAI区間の違いを案内する", async ({ page }) => {
  await mockApplication(page, { empty: true });
  await page.goto("/agent-work");
  await expect(page.getByText("この条件のAI作業はありません。")).toBeVisible();
  await expect(page.getByText(/人の実績工数には加算されません/)).toBeVisible();
  await expect(page.getByRole("button", { name: "次へ", exact: true })).toBeDisabled();
});

test("スマートフォン幅でも長い作業pathで画面全体が横へはみ出さない", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApplication(page);
  await page.goto("/agent-work");
  await expect(page.getByRole("heading", { name: "DINOS調査" })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  await page.screenshot({ path: testInfo.outputPath("ai-work-mobile.png"), fullPage: true });
});

test("参照中の401でログインへ戻り旧案件を残さない", async ({ page }) => {
  await mockApplication(page, { unauthorized: true });
  await page.goto("/agent-work");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Optimus移行" })).toHaveCount(0);
});

test("TASK_READなしではAI作業の取得を行わない", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/agent-sessions") reads.push(request.url());
  });
  await mockApplication(page, { readable: false });
  await page.goto("/agent-work");
  await expect(page).toHaveURL(/forbidden/);
  expect(reads).toEqual([]);
});

test("AI記録から登録先を選び改善Taskを登録し、再読込後も元記録を追跡できる", async ({ page }) => {
  const fixture = await mockApplication(page, { creatable: true });
  await page.goto("/agent-work");
  await page.getByRole("button", { name: "Optimus移行の成果・検証を見る" }).click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る" }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  await expect(draft).toBeVisible();
  await draft.getByRole("combobox", { name: "登録先Project" }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await draft
    .getByRole("textbox", { name: /^改善Taskのタイトル\*?$/ })
    .fill("改善提案の登録導線を追加する");
  await expect(draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ })).toHaveValue(
    /AI作業の記録: #1/
  );
  expect(fixture.created).toHaveLength(0);
  await draft.getByRole("button", { name: "Taskの入力へ", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Taskを追加", exact: true });
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/3\/board$/);
  await expect(editor.getByRole("textbox", { name: "タイトル", exact: true })).toHaveValue(
    "改善提案の登録導線を追加する"
  );
  await expect(editor.getByLabel("開始日", { exact: true })).toHaveValue("");
  await expect(editor.getByLabel("終了日", { exact: true })).toHaveValue("");
  expect(fixture.created).toHaveLength(0);
  await editor.getByLabel("開始日", { exact: true }).fill("2026-12-14");
  await editor.getByLabel("終了日", { exact: true }).fill("2026-12-15");
  await editor.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option", { name: /検証担当者/ }).click();
  await editor.getByRole("button", { name: "保存", exact: true }).click();
  await expect(editor).toBeHidden();
  expect(fixture.created).toHaveLength(1);
  expect(fixture.created[0]).toMatchObject({
    title: "改善提案の登録導線を追加する",
    assigneeAccountId: 1,
    dateFrom: "2026-12-14",
    dateTo: "2026-12-15",
    taskStatusId: 31,
  });
  expect(fixture.created[0]?.detail).toContain("元のTask: #15（Project #1）");
  expect(fixture.created[0]?.detail).toContain("AI作業の記録: #1");
  await page.reload();
  await expect(
    page.locator(".task-card", { hasText: "改善提案の登録導線を追加する" })
  ).toBeVisible();
  expect(fixture.created).toHaveLength(1);
  await page.locator(".task-card", { hasText: "改善提案の登録導線を追加する" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Task詳細", exact: true })
      .getByRole("textbox", { name: "詳細", exact: true })
  ).toHaveValue(/AI作業の記録: #1/);
});

test("改善下書きをキャンセルしてもTaskは登録されない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page, { creatable: true });
  await page.goto("/agent-work");
  await page.getByRole("button", { name: "Optimus移行の成果・検証を見る" }).click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る" }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  const dimensions = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport);
  await draft.getByRole("button", { name: "キャンセル", exact: true }).click();
  await expect(draft).toBeHidden();
  expect(fixture.created).toHaveLength(0);
});

test("参照権限だけの利用者には改善Taskの作成を表示しない", async ({ page }) => {
  await mockApplication(page);
  await page.goto("/agent-work");
  await page.getByRole("button", { name: "Optimus移行の成果・検証を見る" }).click();
  await expect(page.getByRole("button", { name: "改善Taskの下書きを作る" })).toHaveCount(0);
});
