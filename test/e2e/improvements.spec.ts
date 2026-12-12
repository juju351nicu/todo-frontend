import { expect, test, type Page } from "@playwright/test";

const NOW = "2026-12-12T04:25:00Z";
const ISSUE = {
  improvementId: 10,
  projectId: 1,
  improvementKey: "WMQ-20261212-009",
  title: "改善課題からTaskへ進む",
  detail: "保存した要望を画面で確認したい",
  evidence: "<img src=x onerror=alert(1)>\nhttps://example.invalid/never-fetch",
  resolution: "画面と下書きの連携を追加",
  kind: "FEATURE",
  statusCode: "IN_PROGRESS",
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
};

/** 合成Session/APIだけで画面と通常Taskフォームの契約を確認する。実DBへの書込は行わない。 */
const mockApplication = async (
  page: Page,
  permissions = ["TASK_READ", "PROJECT_READ", "TASK_CREATE"]
) => {
  const created: Record<string, unknown>[] = [];
  const queries: URL[] = [];
  const unexpected: string[] = [];
  const errors: string[] = [];
  let savedTask: Record<string, unknown> | null = null;
  const project = {
    projectId: 3,
    projectKey: "WM",
    name: "Work Management",
    description: "改善課題の確認",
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
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.text().includes("[Vue warn]")) errors.push(message.text());
  });
  await page.route("https://example.invalid/**", async (route) => {
    unexpected.push(route.request().url());
    await route.abort();
  });
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      "access-control-allow-origin": "http://localhost:8081",
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": "content-type,x-xsrf-token",
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    let body: unknown;
    if (url.pathname.endsWith("/session"))
      body = {
        accountId: 1,
        username: "ui-improvement-test",
        displayName: "UI検証",
        roleCodes: ["USER"],
        permissionCodes: permissions,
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
    else if (url.pathname === "/api/v1/csrf")
      body = {
        headerName: "X-XSRF-TOKEN",
        parameterName: "_csrf",
        token: "synthetic-improvement-test",
      };
    else if (url.pathname === "/api/v1/projects")
      body = {
        projects: [
          { ...project, projectId: 1, projectKey: "OPT", name: "Optimus" },
          project,
          { ...project, projectId: 4, projectKey: "OLD", name: "過去Project", status: "ARCHIVED" },
        ],
      };
    else if (/\/projects\/(1|3|4)\/improvements$/.test(url.pathname)) {
      queries.push(url);
      body =
        url.searchParams.get("statusCode") === "RESOLVED" ||
        url.searchParams.get("improvementKey") === "MISSING"
          ? { improvements: [], nextBeforeId: null }
          : url.searchParams.has("beforeId")
            ? {
                improvements: [
                  {
                    ...ISSUE,
                    improvementId: 8,
                    improvementKey: "WMQ-OLDER",
                    title: "以前の改善課題",
                  },
                ],
                nextBeforeId: null,
              }
            : {
                improvements: [{ ...ISSUE, projectId: Number(url.pathname.split("/")[4]) }],
                nextBeforeId: 10,
              };
    } else if (url.pathname === "/api/v1/projects/3") body = project;
    else if (url.pathname === "/api/v1/projects/3/board")
      body = {
        projectId: 3,
        projectName: project.name,
        columns: [{ ...project.taskStatuses[0], tasks: savedTask ? [savedTask] : [] }],
      };
    else if (url.pathname === "/api/v1/projects/3/tasks" && request.method() === "POST") {
      const payload = request.postDataJSON() as Record<string, unknown>;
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
    } else if (url.pathname === "/api/v1/projects/3/tasks/501") body = savedTask;
    else if (url.pathname === "/api/v1/projects/3/tasks/501/checklist-items") body = [];
    else if (url.pathname === "/api/v1/projects/3/tasks/501/comments") body = [];
    else {
      unexpected.push(`${request.method()} ${url.pathname}`);
      await route.fulfill({ status: 404, json: {}, headers });
      return;
    }
    await route.fulfill({ json: body, headers });
  });
  return { created, queries, unexpected, errors };
};

/** Project選択は実際の読み上げ名と選択肢で行い、内部classに依存しない。 */
const openProject = async (page: Page, label = "Optimus (OPT)") => {
  await page.getByRole("combobox", { name: "参照するProject", exact: true }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};

test("保存した改善課題の詳細・出所・対応結果を表示し参照を実行しない", async ({
  page,
}, testInfo) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await expect(page.getByRole("heading", { name: "改善課題", exact: true })).toBeVisible();
  expect(fixture.queries).toHaveLength(0);
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await expect(page.getByRole("link", { name: "改善課題", exact: true })).toHaveAttribute(
    "href",
    "/improvements"
  );
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail.getByText("画面と下書きの連携を追加", { exact: true })).toBeVisible();
  await expect(detail.getByText(ISSUE.evidence, { exact: true })).toBeVisible();
  await expect(detail.locator("img")).toHaveCount(0);
  await expect(detail.locator("a")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("improvement-detail.png"), fullPage: true });
  await detail.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(detail).toBeHidden();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("状態・完全一致キー・cursorで検索し前のページへ戻る", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "次の課題", exact: true }).click();
  await expect(page.getByRole("heading", { name: "以前の改善課題", exact: true })).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.get("beforeId")).toBe("10");
  await page.getByRole("button", { name: "前の課題", exact: true }).click();
  await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.has("beforeId")).toBe(false);
  await page.getByRole("textbox", { name: "課題キー（完全一致）", exact: true }).fill("MISSING");
  await page.getByRole("button", { name: "検索", exact: true }).click();
  await expect(
    page.getByText("条件に一致する改善課題はありません。", { exact: true })
  ).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.get("improvementKey")).toBe("MISSING");
  await page.getByRole("textbox", { name: "課題キー（完全一致）", exact: true }).fill("");
  await page.getByRole("button", { name: "検索", exact: true }).click();
  await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "対応状態", exact: true }).click();
  await page.getByRole("option", { name: "解決済み", exact: true }).click();
  await expect(
    page.getByText("条件に一致する改善課題はありません。", { exact: true })
  ).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.get("statusCode")).toBe("RESOLVED");
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("出所付き下書きから通常Taskを明示登録し再読込後も出所を保持する", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  await expect(draft.getByRole("button", { name: "Taskの入力へ", exact: true })).toBeDisabled();
  await expect(draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ })).toHaveValue(
    /元の改善課題: WMQ-20261212-009（#10）\n元のProject: #1/
  );
  await draft.getByRole("combobox", { name: "登録先Project" }).click();
  await expect(page.getByRole("option", { name: /過去Project/ })).toHaveCount(0);
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await draft
    .getByRole("textbox", { name: /^改善Taskのタイトル\*?$/ })
    .fill("改善課題をTaskへ渡す");
  expect(fixture.created).toHaveLength(0);
  await draft.getByRole("button", { name: "Taskの入力へ", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Taskを追加", exact: true });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole("textbox", { name: "タイトル", exact: true })).toHaveValue(
    "改善課題をTaskへ渡す"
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
  expect(fixture.created[0]?.detail).toContain("WMQ-20261212-009（#10）\n元のProject: #1");
  await page.reload();
  await page.locator(".task-card", { hasText: "改善課題をTaskへ渡す" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Task詳細", exact: true })
      .getByRole("textbox", { name: "詳細", exact: true })
  ).toHaveValue(/WMQ-20261212-009/);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("390pxの閲覧と下書きキャンセルでTaskを書き込まない", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  await expect(draft).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true
  );
  await page.screenshot({
    path: testInfo.outputPath("improvement-draft-mobile.png"),
    fullPage: true,
    animations: "disabled",
  });
  await draft.getByRole("button", { name: "キャンセル", exact: true }).click();
  await expect(draft).toBeHidden();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("参照だけの利用者にはTask作成を出さない", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ"]);
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true })
  ).toHaveCount(0);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

for (const status of [401, 403, 404]) {
  test(`${status}では旧課題を破棄して認証または参照不可を案内する`, async ({ page }) => {
    const fixture = await mockApplication(page);
    await page.goto("/improvements");
    await openProject(page);
    await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
    await page.route("**/api/v1/projects/1/improvements?**", async (route) => {
      await route.fulfill({
        status,
        headers: {
          "access-control-allow-origin": "http://localhost:8081",
          "access-control-allow-credentials": "true",
        },
      });
    });
    if (status === 401) {
      await page.route("**/api/v1/session", async (route) => {
        await route.fulfill({
          status: 401,
          headers: {
            "access-control-allow-origin": "http://localhost:8081",
            "access-control-allow-credentials": "true",
          },
        });
      });
    }
    const expiredSessionResponse =
      status === 401
        ? page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === "/api/v1/session" && response.status() === 401
          )
        : null;
    await page.getByRole("button", { name: "検索", exact: true }).click();
    if (status === 401) {
      await expiredSessionResponse;
      await expect(page).toHaveURL(/\/$/);
    } else {
      await expect(
        page.getByText("このProjectの改善課題を参照できません。Projectと権限を確認してください。", {
          exact: true,
        })
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toHaveCount(0);
    }
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
  });
}

test("Project参照権限がなければProjectと改善課題を読まずに案内する", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ"]);
  const reads: string[] = [];
  page.on("request", (request) => {
    if (/\/api\/v1\/projects/.test(request.url())) reads.push(request.url());
  });
  await page.goto("/improvements");
  await expect(
    page.getByText("改善課題の閲覧にはTaskとProjectの参照権限が必要です。", { exact: true })
  ).toBeVisible();
  expect(reads).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("参照できるProjectがない場合は空の選択肢だけで止めず案内する", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.route("**/api/v1/projects", async (route) => {
    await route.fulfill({
      json: { projects: [] },
      headers: {
        "access-control-allow-origin": "http://localhost:8081",
        "access-control-allow-credentials": "true",
      },
    });
  });
  await page.goto("/improvements");
  await expect(page.getByText("参照できるProjectがありません。", { exact: true })).toBeVisible();
  expect(fixture.queries).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});
