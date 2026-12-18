import { expect, test } from "@playwright/test";

const DEADLINES = [
  { remainingDays: -2, dueDate: "2026-12-16", dueGroup: "OVERDUE", label: "2日超過" },
  { remainingDays: 0, dueDate: "2026-12-18", dueGroup: "TODAY", label: "今日" },
  { remainingDays: 5, dueDate: "2026-12-23", dueGroup: "UPCOMING", label: "残り5日" },
] as const;

for (const width of [360, 1280]) {
  test(`Task検索の完了済み期限は中立表示し未完了の期限表示を保つ（${width}px）`, async ({
    page,
  }) => {
    const tasks = [false, true].flatMap((completed, completionIndex) =>
      DEADLINES.map((deadline, index) => ({
        taskId: completionIndex * 3 + index + 1,
        projectId: 7,
        projectKey: "VERIFY",
        projectName: "期限表示の確認",
        taskStatusId: completed ? 3 : 2,
        statusCode: completed ? "CUSTOM_DONE" : "IN_PROGRESS",
        statusName: completed ? "終了済み" : "進行中",
        completed,
        title: `${completed ? "完了" : "未完了"}-${deadline.dueGroup}`,
        detail: "合成APIの表示確認",
        dateFrom: "2026-12-01",
        ...deadline,
        assigneeAccountId: 1,
        assigneeLoginId: "verify-user",
        assigneeDisplayName: "確認担当",
        priority: 2,
        progressPercent: 100,
        version: 0,
      }))
    );
    const unexpected: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      // 外部fontは取得せず、期限表示の検証にはブラウザのfallback fontを使う。
      if (url.origin === "https://fonts.googleapis.com" && url.pathname === "/css") {
        await route.fulfill({ status: 200, contentType: "text/css", body: "" });
        return;
      }
      if (!url.pathname.startsWith("/api/v1/")) {
        if (url.hostname === "localhost" || url.hostname === "127.0.0.1") await route.continue();
        else {
          unexpected.push(url.origin + url.pathname);
          await route.abort();
        }
        return;
      }
      const headers = {
        "access-control-allow-origin": new URL(test.info().project.use.baseURL!).origin,
        "access-control-allow-credentials": "true",
      };
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers });
        return;
      }
      if (request.method() !== "GET") {
        unexpected.push(request.method() + " " + url.pathname);
        await route.abort();
        return;
      }
      let body: unknown;
      if (url.pathname === "/api/v1/session")
        body = {
          accountId: 1,
          username: "verify-user",
          displayName: "確認担当",
          roleCodes: ["USER"],
          permissionCodes: ["TASK_READ", "PROJECT_READ"],
        };
      else if (url.pathname === "/api/v1/tasks/search/options")
        body = {
          projects: [{ projectId: 7, projectKey: "VERIFY", projectName: "期限表示の確認" }],
          assignees: [],
          statuses: [],
        };
      else if (url.pathname === "/api/v1/tasks/search")
        body = { businessDate: "2026-12-18", truncated: false, tasks };
      else if (url.pathname === "/api/v1/task-saved-views") body = [];
      else if (url.pathname === "/api/v1/time-tracking/current")
        body = { serverTime: "2026-12-18T12:00:00Z", timer: null };
      else if (url.pathname === "/api/v1/notifications")
        body = {
          unreadEventCount: 0,
          unresolvedAlertCount: 0,
          badgeCount: 0,
          events: [],
          alerts: [],
          generatedAt: "2026-12-18T12:00:00Z",
        };
      else {
        unexpected.push(url.pathname);
        await route.abort();
        return;
      }
      await route.fulfill({ status: 200, headers, json: body });
    });
    await page.goto("/tasks/search");
    await expect(page.getByRole("heading", { name: "Task検索", exact: true })).toBeVisible();
    for (const task of tasks) {
      const row = page
        .getByRole("row")
        .filter({ has: page.getByText(task.title, { exact: true }) });
      const deadline = row
        .getByRole("cell")
        .filter({ has: page.getByText(task.dueDate, { exact: true }) });
      await expect(deadline).toContainText(task.dueDate);
      await expect(deadline).toContainText(
        task.completed ? "完了" : DEADLINES.find((value) => value.dueDate === task.dueDate)!.label
      );
      if (task.completed) {
        await expect(deadline.locator(".text-error")).toHaveCount(0);
        await expect(deadline).not.toContainText("超過");
      } else if (task.remainingDays < 0) {
        await expect(deadline.locator(".text-error")).toHaveText("2日超過");
      }
    }
    await page.screenshot({
      path: test.info().outputPath(`deadline-${width}.png`),
      fullPage: true,
    });
    expect(unexpected).toEqual([]);
    expect(errors).toEqual([]);
  });
}
