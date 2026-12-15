import { expect, test, type Page, type Route } from "@playwright/test";
import { savedProgressScoreFixture } from "../fixtures/progressScore";
import { savedImportDiagnosticsFixture } from "../fixtures/importDiagnostics";
import type { AgentWorkSession } from "../../src/features/agent-work/types/agentWork";
import type { ProgressScoreBreakdown } from "../../src/shared/types/progressScore";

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

/** 製品別変更・未分類の記録・正式計測を区別する報告fixture。 */
const workReport = (dateFrom: string, dateTo: string, score?: ProgressScoreBreakdown) => {
  const profile = {
    productKey: "WORK_MANAGEMENT",
    productName: "Work Management",
    workGuidance: "実装を優先し、変更対象の検証を選ぶ。資料は最小限にする。",
    activityCode: "VERIFICATION",
    activityMillis: {
      IMPLEMENTATION: 60000,
      INVESTIGATION: 0,
      VERIFICATION: 60000,
      DOCUMENTATION: 0,
    },
  };
  const source = {
    ...SESSIONS[0],
    taskId: 1150,
    threadLabel: "Work Managementの改善",
    workProfile: profile,
  };
  const change = {
    projectId: 1,
    taskId: 1150,
    record: {
      recordId: 9001,
      sessionId: FIRST,
      kind: "CHECKPOINT",
      summary: "変更記録",
      changeType: "FEATURE",
      changeSummary: "MCPから改善要望を保存できる",
      verification: "実MySQLで保存・再取得を確認",
      verificationContext: {
        scopeCodes: ["LOCAL_DATABASE", "UNIT"],
        conditions: "JUnit / MySQL 8.4",
        limitations: "実画面全体は未検証",
      },
      artifacts: "https://example.invalid/never-fetch",
      gitHead: "a".repeat(40),
      recordedAt: NOW,
    },
  };
  return {
    dateFrom,
    dateTo,
    serverTime: NOW,
    recordCount: 47,
    unclassifiedRecordCount: 1,
    changesTruncated: false,
    progressTruncated: false,
    products: [
      {
        productKey: "WORK_MANAGEMENT",
        productName: "Work Management",
        recordCount: 2,
        changeRecordCount: 1,
        sessions: [
          source,
          {
            ...source,
            sessionId: "33333333-3333-4333-8333-333333333333",
            threadLabel: "Work Managementの調査",
            workProfile: {
              ...profile,
              workGuidance: "障害原因の調査を優先する",
              activityCode: "INVESTIGATION",
              activityMillis: {
                IMPLEMENTATION: 0,
                INVESTIGATION: 30000,
                VERIFICATION: 0,
                DOCUMENTATION: 0,
              },
            },
          },
        ],
        changes: [change],
        activityMillis: { ...profile.activityMillis, INVESTIGATION: 30000 },
        unclassifiedMillis: 0,
      },
      {
        productKey: "OPTIMUS_EDI",
        productName: "Optimus EDI",
        recordCount: 44,
        changeRecordCount: 1,
        sessions: [
          {
            ...source,
            workProfile: { ...profile, productKey: "OPTIMUS_EDI", productName: "Optimus EDI" },
            taskId: 1125,
          },
        ],
        changes: [
          {
            ...change,
            taskId: 1125,
            record: {
              ...change.record,
              recordId: 9002,
              changeSummary: "パスワード再発行の外枠を移行",
              verification: "対象ブラウザ検証",
              artifacts: "results/optimus.json",
              verificationContext: null,
            },
          },
        ],
        activityMillis: profile.activityMillis,
        unclassifiedMillis: 0,
      },
      {
        productKey: null,
        productName: "未分類",
        recordCount: 1,
        changeRecordCount: 0,
        sessions: [SESSIONS[1]],
        changes: [],
        activityMillis: { IMPLEMENTATION: 0, INVESTIGATION: 0, VERIFICATION: 0, DOCUMENTATION: 0 },
        unclassifiedMillis: 20000,
      },
    ],
    progressMeasurements: [
      {
        measurementId: 263,
        projectId: 1,
        taskId: 1125,
        schemaId: "OPTIMUS_NUXT_UI_V1",
        previousProgressPercent: 60.64,
        progressPercent: score?.earnedPoints ?? 60.77,
        recordedAt: NOW,
        ...(score === undefined ? {} : { scoreBreakdown: score }),
      },
    ],
  };
};

/** Sessionと業務応答を合成し、実DB・資格情報・外部参照を使わず表示と操作を確認する。 */
const mockApplication = async (
  page: Page,
  options: {
    empty?: boolean;
    loginRequired?: boolean;
    expireListOnce?: boolean;
    linkedSession?: AgentWorkSession;
    unauthorized?: boolean;
    readable?: boolean;
    creatable?: boolean;
    report?: boolean;
    truncated?: boolean;
    recordVerificationContext?: boolean;
    draftContext?: boolean;
    artifactText?: string;
    score?: "saved" | "zero" | "full" | "invalid";
    importDiagnostics?: boolean;
    importComparison?: boolean;
    schemaId?: string;
    latestMeasurements?: "saved" | "empty" | "invalid";
  } = {}
) => {
  const created: Record<string, unknown>[] = [];
  const createdImprovements: Record<string, unknown>[] = [];
  let savedImprovement: Record<string, unknown> | null = null;
  let sessionExpired = false;
  let authenticated = !options.loginRequired;
  let expireListOnce = !!options.expireListOnce;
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
    if (url.pathname.endsWith("/session")) {
      if (sessionExpired || !authenticated) {
        await route.fulfill({ status: 401, headers });
        return;
      }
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
    } else if (url.pathname === "/api/v1/login" && route.request().method() === "POST") {
      authenticated = true;
      sessionExpired = false;
      body = {};
    } else if (
      options.linkedSession &&
      url.pathname ===
        `/api/v1/projects/${options.linkedSession.projectId}/tasks/${options.linkedSession.taskId}/agent-sessions/${options.linkedSession.sessionId}`
    ) {
      body = options.linkedSession;
    } else if (url.pathname.endsWith("/time-tracking/current"))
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
      if (options.unauthorized || expireListOnce) {
        expireListOnce = false;
        sessionExpired = true;
        await route.fulfill({ status: 401, headers });
        return;
      }
      const sessions =
        options.empty || url.searchParams.get("statusCode") === "FINISHED" ? [] : SESSIONS;
      body = {
        sessions: sessions.map((session) =>
          options.draftContext && session.sessionId === FIRST
            ? {
                ...session,
                workProfile: {
                  productKey: "OPTIMUS_MAIN",
                  productName: "Optimus Main",
                  workGuidance: "既存formを保つ",
                  activityCode: "VERIFICATION",
                  activityMillis: {
                    IMPLEMENTATION: 1,
                    INVESTIGATION: 0,
                    VERIFICATION: 1,
                    DOCUMENTATION: 0,
                  },
                },
              }
            : session
        ),
        totalElements: sessions.length,
        serverTime: NOW,
      };
    } else if (url.pathname === "/api/v1/agent-work-report") {
      const dateFrom = url.searchParams.get("dateFrom") ?? "2026-12-11";
      const dateTo = url.searchParams.get("dateTo") ?? "2026-12-12";
      const score = options.score ? savedProgressScoreFixture() : undefined;
      if (score && (options.score === "zero" || options.score === "full")) {
        const full = options.score === "full";
        score.earnedPoints = full ? 100 : 0;
        score.remainingPoints = full ? 0 : 100;
        for (const part of score.parts) {
          part.earnedPoints = full ? part.availablePoints : 0;
          part.remainingPoints = full ? 0 : part.availablePoints;
        }
      }
      if (score && options.score === "invalid") score.parts[0]!.earnedPoints = -1;
      body = options.report
        ? workReport(dateFrom, dateTo, score)
        : {
            dateFrom,
            dateTo,
            serverTime: NOW,
            products: [],
            progressMeasurements: [],
            recordCount: 0,
            unclassifiedRecordCount: 0,
            changesTruncated: false,
            progressTruncated: false,
          };
      if (options.importDiagnostics && options.report) {
        const payload = body as ReturnType<typeof workReport>;
        payload.progressMeasurements = payload.progressMeasurements.map((measurement) => ({
          ...measurement,
          importDiagnostics: savedImportDiagnosticsFixture(),
        }));
      }
      if (options.latestMeasurements && options.report) {
        const payload = body as ReturnType<typeof workReport>;
        const latest = {
          ...payload.progressMeasurements[0]!,
          measurementId: 264,
          previousProgressPercent: 87,
          progressPercent: 88,
          recordedAt: "2026-11-28T14:01:00Z",
          scoreBreakdown: null,
          importDiagnostics: savedImportDiagnosticsFixture(),
        };
        if (options.importComparison) {
          const baselineDiagnostics = savedImportDiagnosticsFixture();
          baselineDiagnostics[0]!.valueModules.push("vuetify/directives/ripple");
          payload.progressMeasurements = payload.progressMeasurements.map((measurement) => ({
            ...measurement,
            importDiagnostics: baselineDiagnostics,
          }));
          latest.importDiagnostics[0]!.head = "c".repeat(40);
          latest.importDiagnostics[0]!.typeModules = [];
          latest.importDiagnostics[0]!.styleModules.push(
            "vuetify/lib/components/VOverlay/VOverlay.css"
          );
          latest.importDiagnostics[1]!.head = "d".repeat(40);
          latest.importDiagnostics[1]!.valueModules.push("vuetify/directives/ripple");
          latest.previousProgressPercent = payload.progressMeasurements[0]!.progressPercent;
          latest.progressPercent = payload.progressMeasurements[0]!.progressPercent;
        }
        body = {
          ...payload,
          serverTime: "2026-11-28T14:02:00Z",
          products: payload.products.map((product) => ({
            ...product,
            sessions: product.sessions.map((session) =>
              session.taskId === 1125
                ? {
                    ...session,
                    statusCode: "FINISHED",
                    startedAt: "2026-11-28T13:58:00Z",
                    lastHeartbeatAt: NOW,
                    endedAt: NOW,
                    elapsedSeconds: 120,
                  }
                : session
            ),
          })),
          latestTaskMeasurements:
            options.latestMeasurements === "empty"
              ? []
              : options.latestMeasurements === "invalid"
                ? [latest, latest]
                : [latest],
        };
      }
      if (options.schemaId && options.report) {
        const reportBody = body as Record<string, unknown>;
        for (const key of ["progressMeasurements", "latestTaskMeasurements"]) {
          if (Array.isArray(reportBody[key])) {
            reportBody[key] = (reportBody[key] as Record<string, unknown>[]).map((measurement) => ({
              ...measurement,
              schemaId: options.schemaId,
            }));
          }
        }
      }
      if (options.truncated && options.report) {
        const payload = body as ReturnType<typeof workReport>;
        payload.changesTruncated = true;
        payload.products[1]!.changes = [];
      }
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
    } else if (url.pathname === "/api/v1/projects/3/improvements") {
      if (route.request().method() === "POST") {
        const input = route.request().postDataJSON() as Record<string, unknown>;
        createdImprovements.push(input);
        savedImprovement = {
          ...input,
          improvementId: 801,
          projectId: 3,
          statusCode: "OPEN",
          resolution: "",
          createdAt: NOW,
          updatedAt: NOW,
          version: 0,
        };
        body = savedImprovement;
      } else {
        body = {
          improvements: savedImprovement ? [savedImprovement] : [],
          nextBeforeId: null,
          statusUpdatableImprovementIds: [],
          productUpdatableImprovementIds: [],
          productKeysByImprovementId: savedImprovement
            ? { 801: savedImprovement.productKey ?? "UNASSIGNED" }
            : {},
          productCatalog: {
            canManage: false,
            products: [
              ["WORK_MANAGEMENT", "Work Management"],
              ["OPTIMUS_MAIN", "Optimus Main"],
            ].map(([productKey, displayName]) => ({
              projectId: 3,
              productKey,
              displayName,
              active: true,
              version: 0,
              updatedAt: NOW,
            })),
          },
        };
      }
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
            ...(options.recordVerificationContext
              ? {
                  verificationContext: {
                    scopeCodes: ["COMPONENT_SCENE", "MOCK_API"],
                    conditions: "Chromium 390px / 合成応答",
                    limitations: "実DBは未検証",
                  },
                }
              : {}),
            recordId: 1,
            sessionId: FIRST,
            kind: "VERIFICATION",
            ...(options.draftContext
              ? { changeType: "REFACTOR", changeSummary: "フォーム公開APIを整理する" }
              : {}),
            summary: "検証結果を保存しました",
            verification: "<img src=x onerror=alert(1)>",
            artifacts: options.artifactText ?? "https://example.invalid/do-not-fetch",
            gitHead: options.draftContext ? "a".repeat(40) : null,
            recordedAt: NOW,
          },
        ],
        totalElements: 1,
      };
    }
    await route.fulfill({ json: body, headers });
  });
  return { created, createdImprovements };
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
  await page.getByRole("button", { name: "Optimus移行の作業記録・検証を見る" }).click();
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

for (const width of [1280, 390]) {
  test(`保存した成果資料URLを記録と製品レポートから開き、原文を下書きへ保つ（${width}px）`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const commitUrl = `https://github.com/example/work-management/commit/${"a".repeat(40)}`;
    const artifacts = `変更先:\n${commitUrl}。\nローカル資料: /workspace/results/検証.txt\njavascript:alert(1)\n<img src=x onerror=alert(2)>`;
    const referenceRequests: string[] = [];
    await page.context().route("https://example.invalid/**", async (route) => {
      referenceRequests.push(route.request().url());
      await route.fulfill({ body: "synthetic reference", contentType: "text/plain" });
    });
    const fixture = await mockApplication(page, {
      report: true,
      artifactText: artifacts,
      creatable: true,
    });
    await page.goto("/agent-work");
    const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
    const reference = report.getByRole("link", {
      name: "https://example.invalid/never-fetch",
      exact: true,
    });
    await expect(reference).toHaveAttribute("href", "https://example.invalid/never-fetch");
    await expect(reference).toHaveAttribute("target", "_blank");
    await expect(reference).toHaveAttribute("rel", /noopener/);
    await expect(reference).toHaveAttribute("rel", /noreferrer/);
    expect(referenceRequests).toEqual([]);
    if (width === 1280) {
      const opened = page.context().waitForEvent("page");
      await reference.focus();
      await reference.press("Enter");
      const referencePage = await opened;
      await expect(referencePage).toHaveURL("https://example.invalid/never-fetch");
      await referencePage.close();
      expect(referenceRequests).toEqual(["https://example.invalid/never-fetch"]);
      await expect(page).toHaveURL(/\/agent-work$/);
    }
    await page.getByRole("button", { name: "Optimus移行の作業記録・検証を見る" }).click();
    const records = page.getByRole("dialog");
    const commit = records.getByRole("link", { name: commitUrl, exact: true });
    await expect(commit).toHaveAttribute("href", commitUrl);
    await commit.focus();
    await expect(commit).toBeFocused();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(commit).toBeFocused();
    expect(await records.locator(".evidence-text").textContent()).toBe(artifacts);
    await expect(records.locator("img")).toHaveCount(0);
    await expect(records.locator('a[href^="javascript:"]')).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`artifact-links-${width}.png`),
      animations: "disabled",
    });
    await records.getByRole("button", { name: "改善Taskの下書きを作る" }).click();
    const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
    await expect
      .poll(() => draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ }).inputValue())
      .toContain(artifacts);
    expect(fixture.created).toEqual([]);
    await draft.getByRole("button", { name: "キャンセル", exact: true }).click();
    expect(fixture.created).toEqual([]);
  });
}

for (const width of [1280, 390]) {
  test(`区間外の最新正式計測を区間内と分けて参照する ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const fixture = await mockApplication(page, { report: true, latestMeasurements: "saved" });
    await page.goto("/agent-work");
    const interval = page.getByRole("region", { name: "対象Task・区間内の正式計測", exact: true });
    const latest = page.getByRole("region", { name: "対象Taskの最新正式計測", exact: true });
    await expect(interval).toContainText("60.64% → 60.77%");
    await expect(latest).toContainText("87.00% → 88.00%");
    await expect(latest).toContainText("2026/11/28 23:01:00");
    await expect(latest).toContainText("2026/11/28 23:02:00時点");
    await expect(interval).not.toContainText("88.00%");
    await expect(latest).toContainText("選択した区間の外で受理された計測も含みます");
    await expect(latest.getByRole("link", { name: "Task #1125", exact: true })).toHaveAttribute(
      "href",
      /taskId=1125/
    );
    const trigger = latest.getByRole("button", { name: "計測#264のimport宣言診断", exact: true });
    await trigger.focus();
    await trigger.press("Enter");
    await expect(
      latest.getByText("vuetify/lib/composables/form.js", { exact: true })
    ).toBeVisible();
    await trigger.press("Space");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    expect(fixture.created).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`latest-task-${width}.png`),
      animations: "disabled",
    });
  });
}

for (const mode of [undefined, "empty", "invalid"] as const) {
  test(`最新計測の未対応・空・不整合を区別する ${String(mode)}`, async ({ page }) => {
    await mockApplication(page, { report: true, latestMeasurements: mode });
    await page.goto("/agent-work");
    const latest = page.getByRole("region", { name: "対象Taskの最新正式計測", exact: true });
    if (mode === "empty")
      await expect(
        latest.getByText("対象Taskの最新正式計測はありません。", { exact: true })
      ).toBeVisible();
    else await expect(latest.getByText(/未取得、または未対応/)).toBeVisible();
    await expect(
      page.getByRole("region", { name: "対象Task・区間内の正式計測", exact: true })
    ).toContainText("60.77%");
  });
}

for (const width of [1280, 390]) {
  test(`正式計測のimport宣言診断を採点と分けて固定HEADで確認する ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const fixture = await mockApplication(page, { report: true, importDiagnostics: true });
    await page.goto("/agent-work");
    const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
    const trigger = report.getByRole("button", { name: "計測#263のimport宣言診断", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.focus();
    await trigger.press("Enter");
    const diagnostic = report.getByRole("region", {
      name: "計測#263のimport宣言一覧",
      exact: true,
    });
    await expect(
      diagnostic.getByText(
        "静的import/export宣言の補助診断です。採点や実行時の使用状況には変換しません。",
        { exact: true }
      )
    ).toBeVisible();
    await expect(diagnostic.getByText("HEAD " + "a".repeat(40), { exact: true })).toBeVisible();
    await expect(diagnostic.getByText("HEAD " + "b".repeat(40), { exact: true })).toBeVisible();
    const values = diagnostic.getByRole("list", { name: "transformの値形式の宣言先", exact: true });
    const types = diagnostic.getByRole("list", {
      name: "transformの明示type指定の宣言先",
      exact: true,
    });
    await expect(values).toContainText("vuetify/lib/composables/theme.js");
    await expect(values).not.toContainText("vuetify/lib/composables/form.js");
    await expect(types).toContainText("vuetify/lib/composables/form.js");
    await expect(
      diagnostic
        .getByRole("region", { name: "transformEdiのimport宣言診断", exact: true })
        .getByText("値形式の宣言先 0件", { exact: true })
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`import-diagnostics-${width}.png`),
      animations: "disabled",
    });
    await diagnostic.focus();
    await diagnostic.press("End");
    await expect.poll(() => diagnostic.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(fixture.created).toEqual([]);
    await trigger.press("Space");
    await expect(types).toBeHidden();
  });
}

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
  const expiredSessionResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/v1/session" && response.status() === 401
  );
  await page.goto("/agent-work");
  await expiredSessionResponse;
  await expect(page.getByPlaceholder("ログインID", { exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe("/agent-work");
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
  await page.getByRole("button", { name: "Optimus移行の作業記録・検証を見る" }).click();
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
  await page.getByRole("button", { name: "Optimus移行の作業記録・検証を見る" }).click();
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
  await page.getByRole("button", { name: "Optimus移行の作業記録・検証を見る" }).click();
  await expect(page.getByRole("button", { name: "改善Taskの下書きを作る" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "改善課題の下書きを作る" })).toHaveCount(0);
});

for (const width of [320, 1280]) {
  test(`採点内訳をkeyboardで開き正式進捗と記録件数を変えない（${width}px）`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const mutations: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/") && !["GET", "OPTIONS"].includes(request.method()))
        mutations.push(request.method() + " " + new URL(request.url()).pathname);
    });
    await mockApplication(page, { report: true, score: "saved" });
    await page.goto("/agent-work");
    const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
    const summary = report.getByText("計測#263の採点内訳", { exact: true });
    await expect(summary).toBeVisible();
    await expect(report.getByText(/60.64% → 70.00%/)).toBeVisible();
    await summary.focus();
    await page.keyboard.press("Enter");
    const detail = summary.locator("..");
    await expect(detail).toHaveAttribute("open", "");
    await expect(detail.getByText("獲得 70 / 100点・未獲得 30点", { exact: true })).toBeVisible();
    await expect(detail.getByRole("progressbar")).toHaveCount(7);
    await expect(detail.getByRole("progressbar", { name: "画面部品移行の獲得点" })).toHaveAttribute(
      "aria-valuenow",
      "35"
    );
    await expect(detail.getByRole("progressbar", { name: "画面部品移行の獲得点" })).toHaveAttribute(
      "aria-valuemax",
      "45"
    );
    await expect(
      detail.getByRole("progressbar", { name: "旧CSS・配置整理の獲得点" })
    ).toHaveAttribute("aria-valuenow", "0");
    await expect(detail.getByText(/Main・EDIを合わせた/)).toBeVisible();
    await expect(report.getByText(/作業記録 47件/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await detail.screenshot({ path: testInfo.outputPath("saved-score.png") });
    await summary.focus();
    await page.keyboard.press("Space");
    await expect(detail).not.toHaveAttribute("open", "");
    await expect(summary).toBeFocused();
    expect(mutations).toEqual([]);
  });
}

for (const mode of ["zero", "full"] as const) {
  test(`保存済み採点の${mode === "zero" ? "0点" : "100点"}を欠落と区別する`, async ({ page }) => {
    await mockApplication(page, { report: true, score: mode });
    await page.goto("/agent-work");
    const summary = page.getByText("計測#263の採点内訳", { exact: true });
    await summary.click();
    const detail = summary.locator("..");
    await expect(
      detail.getByText(
        mode === "zero" ? "獲得 0 / 100点・未獲得 100点" : "獲得 100 / 100点・未獲得 0点",
        { exact: true }
      )
    ).toBeVisible();
    const bar = detail.getByRole("progressbar", { name: "画面部品移行の獲得点" });
    await expect(bar).toHaveAttribute("aria-valuenow", mode === "zero" ? "0" : "45");
  });
}

for (const score of [undefined, "invalid"] as const) {
  test(`採点${score ? "不整合" : "未記録"}を0点と表示せず元の正式値を保持する`, async ({
    page,
  }) => {
    await mockApplication(page, { report: true, score });
    await page.goto("/agent-work");
    const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
    await expect(
      report.getByText("採点内訳は未記録または未対応です（0点ではありません）。", { exact: true })
    ).toBeVisible();
    await expect(report.getByText(score ? /60.64% → 70.00%/ : /60.64% → 60.77%/)).toBeVisible();
    await expect(report.getByText("計測#263の採点内訳", { exact: true })).toHaveCount(0);
  });
}

test("製品別の実装・修正を記録件数と区別し作業方針・配分・正式計測を確認できる", async ({
  page,
}, testInfo) => {
  const external: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("https://example.invalid")) external.push(request.url());
  });
  await mockApplication(page, { report: true });
  await page.goto("/agent-work");
  const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
  await expect(report.getByRole("heading", { name: "Work Management", exact: true })).toBeVisible();
  await expect(report.getByRole("heading", { name: "Optimus EDI", exact: true })).toBeVisible();
  await expect(report.getByText(/作業記録 47件/)).toBeVisible();
  await expect(report.getByText("MCPから改善要望を保存できる", { exact: true })).toBeVisible();
  await expect(report.getByText("パスワード再発行の外枠を移行", { exact: true })).toBeVisible();
  await expect(report.getByText("実MySQLで保存・再取得を確認", { exact: true })).toBeVisible();
  await expect(report.getByText(/60.64% → 60.77%/)).toBeVisible();
  await expect(report.getByText(/製品・作業分類は未記録です/)).toBeVisible();
  await report.getByText("区間ごとの作業方針", { exact: true }).first().click();
  await expect(
    report
      .getByText("実装を優先し、変更対象の検証を選ぶ。資料は最小限にする。", { exact: true })
      .first()
  ).toBeVisible();
  await expect(
    report.getByRole("progressbar", { name: "Work Managementの実装の割合" })
  ).toHaveAttribute("aria-valuenow", "40");
  await expect(report.getByText("障害原因の調査を優先する", { exact: true })).toBeVisible();
  await expect(report.getByText("00:00:30・100%", { exact: true })).toBeVisible();
  await report
    .getByRole("button", { name: "Work Managementの改善の全記録を見る", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("dialog").getByText("検証結果を保存しました", { exact: true })
  ).toBeVisible();
  await page.keyboard.press("Escape");
  expect(external).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("work-report-desktop.png"), fullPage: true });
  await page.reload();
  await expect(page.getByText("MCPから改善要望を保存できる", { exact: true })).toBeVisible();
});

test("作業レポートは狭幅で横にはみ出さず不正期間で通信しない", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApplication(page, { report: true });
  await page.goto("/agent-work");
  await expect(page.getByRole("heading", { name: "Work Management", exact: true })).toBeVisible();
  const dimensions = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    viewport: innerWidth,
  }));
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport);
  await page.screenshot({ path: testInfo.outputPath("work-report-mobile.png"), fullPage: true });
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/agent-work-report")) requests.push(request.url());
  });
  await page.getByLabel("作業開始日（から）", { exact: true }).fill("2026-01-01");
  await page.getByLabel("作業開始日（まで）", { exact: true }).fill("2026-12-12");
  await page.getByRole("button", { name: "レポートを更新", exact: true }).click();
  await expect(
    page.getByText("開始日の範囲を31日以内で指定してください。", { exact: true })
  ).toBeVisible();
  expect(requests).toHaveLength(0);
});

test("表示上限で省略された製品の変更を記録なしと誤表示しない", async ({ page }) => {
  await mockApplication(page, { report: true, truncated: true });
  await page.goto("/agent-work");
  await expect(
    page.getByText(
      "この製品の変更記録は表示上限のため省略されています。区間の作業記録から確認してください。",
      { exact: true }
    )
  ).toBeVisible();
});

test("保存した検証条件と未記録を製品レポート・元記録で区別する", async ({ page }) => {
  await mockApplication(page, { report: true });
  await page.goto("/agent-work");
  const change = page.getByRole("article").filter({ hasText: "MCPから改善要望を保存できる" });
  await expect(change.getByText("ローカル実DB", { exact: true })).toBeVisible();
  await expect(change.getByText("単体テスト", { exact: true })).toBeVisible();
  await expect(change.getByText("JUnit / MySQL 8.4", { exact: true })).toBeVisible();
  await expect(change.getByText("実画面全体は未検証", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Optimus移行の作業記録・検証を見る", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").getByText("検証条件は未記録です。", { exact: true })
  ).toBeVisible();
});

test("元記録の検証条件を改善Taskの下書きと入力へ保持する", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page, { creatable: true, recordVerificationContext: true });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Optimus移行の作業記録・検証を見る", exact: true })
    .click();
  const records = page.getByRole("dialog", { name: /作業記録/ });
  await expect(records.getByText("部品・親子scene", { exact: true })).toBeVisible();
  await expect(records.getByText("実DBは未検証", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  const detail = draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ });
  await expect(detail).toHaveValue(/検証範囲: 部品・親子scene、合成API/);
  await expect(detail).toHaveValue(/実施条件: Chromium 390px \/ 合成応答/);
  await expect(detail).toHaveValue(/未検証事項・制限: 実DBは未検証/);
  await draft.getByRole("combobox", { name: "登録先Project" }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await draft.getByRole("button", { name: "Taskの入力へ", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Taskを追加", exact: true });
  await expect(editor.getByRole("textbox", { name: "詳細", exact: true })).toHaveValue(
    /実DBは未検証/
  );
  expect(fixture.created).toHaveLength(0);
});

/** 製品条件の適用・未分類・件数とページを再現する。保存系APIは使用しない。 */
const mockProductSessionPages = async (
  page: Page,
  options: { unsupported?: boolean; delayed?: boolean } = {}
) => {
  const queries: URLSearchParams[] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  let release: (() => void) | undefined;
  const blocked = options.delayed
    ? new Promise<void>((resolve) => {
        release = resolve;
      })
    : Promise.resolve();
  await page.route("**/api/v1/agent-sessions?*", async (route) => {
    if (route.request().method() !== "GET") {
      await route.fallback();
      return;
    }
    const query = new URL(route.request().url()).searchParams;
    queries.push(query);
    const productKey = query.get("productKey"),
      unclassified = query.get("unclassified") === "true";
    if (productKey && options.delayed) await blocked;
    const selected = productKey !== null || unclassified;
    const filtered =
      query.get("statusCode") === "FINISHED"
        ? [{ ...SESSIONS[0]!, threadLabel: "WM終了区間", statusCode: "FINISHED", endedAt: NOW }]
        : Array.from({ length: 21 }, (_, index) => ({
            ...SESSIONS[0]!,
            sessionId: `wm-session-${index}`,
            threadLabel: `WM区間${index + 1}`,
          }));
    const candidates =
      !selected || options.unsupported
        ? query.get("statusCode") === "FINISHED"
          ? []
          : SESSIONS
        : unclassified
          ? [SESSIONS[1]!]
          : filtered;
    const offset = Number(query.get("offset") ?? 0),
      limit = Number(query.get("limit") ?? 20);
    const sessions = candidates.slice(offset, offset + limit).map((session) =>
      selected && !options.unsupported && !unclassified
        ? {
            ...session,
            workProfile: {
              productKey,
              productName: "Work Management",
              activityCode: "IMPLEMENTATION",
              workGuidance: "検証",
              activityMillis: {
                IMPLEMENTATION: 0,
                INVESTIGATION: 0,
                VERIFICATION: 0,
                DOCUMENTATION: 0,
              },
            },
          }
        : session
    );
    await route.fulfill({
      headers: {
        "access-control-allow-origin": "http://localhost:8081",
        "access-control-allow-credentials": "true",
      },
      json: {
        sessions,
        totalElements: candidates.length,
        serverTime: NOW,
        ...(selected && !options.unsupported
          ? { productFilter: { productKey, unclassified } }
          : {}),
      },
    });
  });
  return { queries, problems, release: () => release?.() };
};

test("製品レポートから区間一覧へ進み、状態・paging・解除を組み合わせる", async ({ page }) => {
  await mockApplication(page, { report: true });
  const { queries, problems } = await mockProductSessionPages(page);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/") && !["GET", "OPTIONS"].includes(request.method()))
      writes.push(request.method());
  });
  await page.goto("/agent-work");
  const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
  await expect(report.getByRole("heading", { name: "Work Management", exact: true })).toBeVisible();
  const before = await report.innerText();
  await page
    .getByRole("button", { name: "Work Managementの区間一覧へ絞り込む", exact: true })
    .click();
  const heading = page.getByRole("heading", { name: "作業区間・記録", exact: true });
  await expect(heading).toBeFocused();
  await expect(page.getByRole("heading", { name: "WM区間1", exact: true })).toBeVisible();
  await expect(page.getByText("21件区間・更新", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(page.getByRole("heading", { name: "WM区間21", exact: true })).toBeVisible();
  expect(queries.at(-1)!.get("productKey")).toBe("WORK_MANAGEMENT");
  expect(queries.at(-1)!.get("offset")).toBe("20");
  await page.getByLabel("状態", { exact: true }).click();
  await page.getByRole("option", { name: "終了", exact: true }).click();
  await expect(page.getByRole("heading", { name: "WM終了区間", exact: true })).toBeVisible();
  expect(queries.at(-1)!.get("offset")).toBe("0");
  expect(queries.at(-1)!.get("statusCode")).toBe("FINISHED");
  await page.getByRole("button", { name: "製品の絞り込みを解除", exact: true }).click();
  await expect(heading).toBeFocused();
  expect(queries.at(-1)!.has("productKey")).toBe(false);
  expect(queries.at(-1)!.has("unclassified")).toBe(false);
  expect(queries.at(-1)!.get("statusCode")).toBe("FINISHED");
  await page.getByLabel("状態", { exact: true }).click();
  await page.getByRole("option", { name: "実行中・応答待ち", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toBeVisible();
  expect(await report.innerText()).toBe(before);
  expect(writes).toEqual([]);
  expect(problems).toEqual([]);
});

test("390pxで製品選択をkeyboardから行い、未分類と全製品を区別する", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApplication(page, { report: true });
  const { queries, problems } = await mockProductSessionPages(page);
  await page.goto("/agent-work");
  const trigger = page.getByRole("button", { name: "未分類の区間一覧へ絞り込む", exact: true });
  await trigger.focus();
  await trigger.press("Enter");
  await expect(page.getByRole("heading", { name: "作業区間・記録", exact: true })).toBeFocused();
  await expect(page.getByRole("heading", { name: "DINOS調査", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toHaveCount(0);
  expect(queries.at(-1)!.get("unclassified")).toBe("true");
  expect(queries.at(-1)!.has("productKey")).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("product-filter-mobile.png") });
  await page.getByRole("button", { name: "製品の絞り込みを解除", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("製品条件を無視する接続先では絞り込み結果を表示せず、解除で戻れる", async ({ page }) => {
  await mockApplication(page, { report: true });
  const { problems } = await mockProductSessionPages(page, { unsupported: true });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Work Managementの区間一覧へ絞り込む", exact: true })
    .click();
  await expect(
    page.getByText("接続先で製品の絞り込みを確認できません。絞り込みを解除して表示してください。", {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "製品の絞り込みを解除", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("製品の検索中に解除しても古い完了でその製品へ戻らない", async ({ page }) => {
  await mockApplication(page, { report: true });
  const { queries, problems, release } = await mockProductSessionPages(page, { delayed: true });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Work Managementの区間一覧へ絞り込む", exact: true })
    .click();
  await expect.poll(() => queries.some((query) => query.has("productKey"))).toBe(true);
  await page.getByRole("button", { name: "製品の絞り込みを解除", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toBeVisible();
  const completed = page.waitForResponse((response) =>
    new URL(response.url()).searchParams.has("productKey")
  );
  release();
  await (await completed).finished();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await expect(page.getByRole("heading", { name: "WM区間1", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("元の作業製品と変更根拠を別ProjectのTask下書きへ保持し、自動登録しない", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page, {
    creatable: true,
    draftContext: true,
    recordVerificationContext: true,
  });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Optimus移行の作業記録・検証を見る", exact: true })
    .click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  const detail = draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ });
  await expect(draft.getByRole("textbox", { name: /^改善Taskのタイトル\*?$/ })).toHaveValue(
    "[改善] フォーム公開APIを整理する"
  );
  await expect(detail).toHaveValue(/元の作業製品: Optimus Main（OPTIMUS_MAIN）/);
  await expect(detail).toHaveValue(new RegExp(`記録時Git HEAD: ${"a".repeat(40)}`));
  await expect(detail).toHaveValue(
    /【記録された変更】\nリファクタリング\nフォーム公開APIを整理する/
  );
  await expect(detail).toHaveValue(/実DBは未検証/);
  await draft.getByRole("combobox", { name: "登録先Project" }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await draft.getByRole("button", { name: "Taskの入力へ", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Taskを追加", exact: true });
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/3\/board$/);
  await expect(editor.getByRole("textbox", { name: "詳細", exact: true })).toHaveValue(
    /元の作業製品: Optimus Main（OPTIMUS_MAIN）/
  );
  await expect(editor.getByRole("textbox", { name: "詳細", exact: true })).toHaveValue(
    /AI作業の記録: #1/
  );
  expect(fixture.created).toEqual([]);
});

test("AI記録からDBの改善課題の下書きを開く", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page, {
    creatable: true,
    draftContext: true,
    recordVerificationContext: true,
  });
  const external: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "example.invalid") external.push(request.url());
  });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Optimus移行の作業記録・検証を見る", exact: true })
    .click();
  await page.getByRole("button", { name: "改善課題の下書きを作る", exact: true }).click();
  await expect(page).toHaveURL(/\/improvements\?improvementDraft=[0-9a-f-]+$/);
  await expect(page.getByText(/AI記録の下書きがあります/)).toBeVisible();
  expect(fixture.createdImprovements).toEqual([]);
  expect(fixture.created).toEqual([]);
  await page.getByRole("combobox", { name: "参照するProject", exact: true }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await page.getByRole("button", { name: "AI記録の下書きを開く", exact: true }).click();
  const form = page.getByRole("form", { name: "改善課題の新規登録", exact: true });
  await expect(form.getByRole("textbox", { name: /^件名/ })).toHaveValue(
    "[改善] フォーム公開APIを整理する"
  );
  await expect(form.getByRole("textbox", { name: /^現象・期待する動作/ })).toHaveValue(
    /元の作業製品: Optimus Main（OPTIMUS_MAIN）/
  );
  await expect(form.getByRole("textbox", { name: /^再現条件・根拠/ })).toHaveValue(/実DBは未検証/);
  await expect(form.getByRole("combobox", { name: "記録する製品", exact: true })).toContainText(
    "未分類"
  );
  await form.getByRole("combobox", { name: "記録する製品", exact: true }).click();
  await page.getByRole("option", { name: "Work Management", exact: true }).click();
  await form.getByRole("combobox", { name: /^課題の種類/ }).click();
  await page.getByRole("option", { name: "機能要望", exact: true }).click();
  await form.getByRole("textbox", { name: /^件名/ }).fill("AI記録から改善課題に記録する");
  expect(fixture.createdImprovements).toEqual([]);
  await form.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail).toBeVisible();
  await expect(detail.getByText("対象製品: Work Management", { exact: true })).toBeVisible();
  await expect(detail.getByText(/元の作業製品: Optimus Main（OPTIMUS_MAIN）/)).toBeVisible();
  expect(fixture.createdImprovements).toHaveLength(1);
  expect(fixture.createdImprovements[0]).toMatchObject({
    productKey: "WORK_MANAGEMENT",
    kind: "FEATURE",
    title: "AI記録から改善課題に記録する",
    detail: expect.stringContaining("AI作業の記録: #1"),
    evidence: expect.stringContaining("<img src=x onerror=alert(1)>"),
  });
  expect(fixture.createdImprovements[0]).not.toHaveProperty("projectId");
  expect(fixture.created).toEqual([]);
  expect(external).toEqual([]);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/improvements$/);
  await page.reload();
  await expect(page.getByText(/下書きが見つかりません/)).toHaveCount(0);
  await page.getByRole("combobox", { name: "参照するProject", exact: true }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await expect(page.getByText("AI記録から改善課題に記録する", { exact: true })).toBeVisible();
  expect(fixture.createdImprovements).toHaveLength(1);
  expect(fixture.created).toEqual([]);
});

test("AI記録からの改善課題下書きを取り消しても登録しない", async ({ page }) => {
  const fixture = await mockApplication(page, { creatable: true, draftContext: true });
  await page.goto("/agent-work");
  await page
    .getByRole("button", { name: "Optimus移行の作業記録・検証を見る", exact: true })
    .click();
  await page.getByRole("button", { name: "改善課題の下書きを作る", exact: true }).click();
  await page.getByRole("combobox", { name: "参照するProject", exact: true }).click();
  await page.getByRole("option", { name: "Work Management (WM)", exact: true }).click();
  await page.getByRole("button", { name: "AI記録の下書きを開く", exact: true }).click();
  const form = page.getByRole("form", { name: "改善課題の新規登録", exact: true });
  await form.getByRole("button", { name: "登録を取り消す", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page).toHaveURL(/\/improvements$/);
  await expect(page.getByText(/AI記録の下書きがあります/)).toHaveCount(0);
  await page.getByRole("button", { name: "改善課題を記録", exact: true }).click();
  await expect(page.getByRole("textbox", { name: /^件名/ })).toHaveValue("");
  expect(fixture.createdImprovements).toEqual([]);
  expect(fixture.created).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`二計測のimport宣言を採点外で比較し再取得で選択を戻す ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const fixture = await mockApplication(page, {
      report: true,
      importDiagnostics: true,
      latestMeasurements: "saved",
      importComparison: true,
    });
    const requests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/"))
        requests.push(request.method() + " " + new URL(request.url()).pathname);
    });
    await page.goto("/agent-work");
    const comparison = page.getByRole("region", { name: "採点外のimport宣言比較", exact: true });
    await expect(comparison.getByText("表示中の計測 #263 → #264", { exact: true })).toBeVisible();
    const main = comparison.getByRole("region", { name: "Optimus Mainの宣言差分", exact: true });
    await expect(
      main.getByText("HEAD " + "a".repeat(40) + " → " + "c".repeat(40), { exact: true })
    ).toBeVisible();
    const trigger = main.getByRole("button", { name: "値形式の宣言先 2件 → 1件", exact: true });
    const count = requests.length;
    await trigger.focus();
    await trigger.press("Enter");
    await expect(
      main.getByRole("list", { name: "値形式の宣言先の削除", exact: true })
    ).toContainText("vuetify/directives/ripple");
    await expect(
      main.getByRole("button", { name: "明示type指定の宣言先 1件 → 0件", exact: true })
    ).toBeVisible();
    await main
      .getByRole("button", { name: "scriptのスタイル宣言先 1件 → 2件", exact: true })
      .click();
    await expect(
      main.getByRole("list", { name: "scriptのスタイル宣言先の追加", exact: true })
    ).toContainText("VOverlay.css");
    await comparison.getByRole("combobox", { name: "比較後の計測", exact: true }).click();
    await page.getByRole("option", { name: /計測 #263/ }).click();
    await expect(
      comparison.getByText("異なる二計測を受理IDの古い順に選択してください。", { exact: true })
    ).toBeVisible();
    expect(requests.length).toBe(count);
    await page.getByRole("button", { name: "レポートを更新", exact: true }).click();
    await expect(comparison.getByText("表示中の計測 #263 → #264", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("region", { name: "対象Taskの最新正式計測", exact: true })
    ).toContainText("60.77% → 60.77%");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    expect(fixture.created).toEqual([]);
    expect(fixture.createdImprovements).toEqual([]);
  });
}

test("二計測の診断欠落を削除0件として表示しない", async ({ page }) => {
  await mockApplication(page, { report: true, latestMeasurements: "saved" });
  await page.goto("/agent-work");
  const comparison = page.getByRole("region", { name: "採点外のimport宣言比較", exact: true });
  await expect(
    comparison.getByText(
      "選択した計測の診断は未記録、未対応、または不整合です。0件とは区別します。",
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    comparison.getByRole("region", { name: "Optimus Mainの宣言差分", exact: true })
  ).toHaveCount(0);
});

for (const width of [390, 1280]) {
  test(`V3の保存済み採点・import診断・同方式比較を表示する ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const mutations: string[] = [];
    page.on("request", (request) => {
      if (
        new URL(request.url()).pathname.startsWith("/api/") &&
        !["GET", "OPTIONS"].includes(request.method())
      )
        mutations.push(request.method());
    });
    const fixture = await mockApplication(page, {
      report: true,
      score: "saved",
      importDiagnostics: true,
      latestMeasurements: "saved",
      importComparison: true,
      schemaId: "OPTIMUS_NUXT_UI_V3",
    });
    await page.goto("/agent-work");
    const report = page.getByRole("region", { name: "製品別の変更・作業配分" });
    const summary = report.getByText("計測#263の採点内訳", { exact: true });
    await summary.focus();
    await summary.press("Enter");
    await expect(summary.locator("..").getByRole("progressbar")).toHaveCount(7);
    await report.getByRole("button", { name: "計測#263のimport宣言診断", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "計測#263のimport宣言一覧", exact: true })
    ).toContainText("vuetify/lib/composables/form.js");
    const comparison = page.getByRole("region", { name: "採点外のimport宣言比較", exact: true });
    await expect(comparison.getByText("表示中の計測 #263 → #264", { exact: true })).toBeVisible();
    const main = comparison.getByRole("region", { name: "Optimus Mainの宣言差分", exact: true });
    await main.getByRole("button", { name: "値形式の宣言先 2件 → 1件", exact: true }).click();
    await expect(
      main.getByRole("list", { name: "値形式の宣言先の削除", exact: true })
    ).toContainText("vuetify/directives/ripple");
    expect(mutations).toEqual([]);
    expect(fixture.created).toEqual([]);
    expect(fixture.createdImprovements).toEqual([]);
  });
}

for (const width of [1280, 390]) {
  test(`区間の直接リンクで一覧外の終了作業を開き、再読込・閉じる操作を保持する ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: { method: string; path: string }[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/"))
        requests.push({ method: request.method(), path: new URL(request.url()).pathname });
    });
    const session: AgentWorkSession = {
      ...SESSIONS[0]!,
      statusCode: "FINISHED",
      endedAt: NOW,
      threadLabel: "リンク先の終了作業",
    };
    await mockApplication(page, { empty: true, linkedSession: session });
    const url = `/agent-work?projectId=1&taskId=15&sessionId=${FIRST}&keep=1`;
    await page.goto(url);
    const dialog = page.getByRole("dialog", { name: "作業記録・検証結果" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("リンク先の終了作業", { exact: true })).toBeVisible();
    await expect(dialog.getByText("検証結果を保存しました", { exact: true })).toBeVisible();
    const link = dialog.getByRole("link", { name: "この区間へのリンク" });
    await expect(link).toHaveAttribute(
      "href",
      `/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`
    );
    await expect(link).toHaveAttribute("target", "_blank");
    expect(await link.getAttribute("href")).not.toMatch(/token|threadLabel|workspacePath/i);
    await link.focus();
    await expect(link).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    await page.screenshot({
      path: testInfo.outputPath(`session-direct-link-${width}.png`),
      fullPage: true,
    });
    await page.reload();
    await expect(page.getByRole("dialog", { name: "作業記録・検証結果" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/agent-work\?keep=1$/);
    await page.reload();
    await expect(page.getByRole("heading", { name: "AI作業", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(
      requests.filter(
        (request) => request.path === `/api/v1/projects/1/tasks/15/agent-sessions/${FIRST}`
      )
    ).toHaveLength(2);
    expect(requests.filter((request) => !["GET", "OPTIONS"].includes(request.method))).toEqual([]);
  });
}

test("不正な区間リンクと参照不能を固定案内にし、権限なしで区間を取得しない", async ({ page }) => {
  await mockApplication(page);
  const requested: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/agent-sessions/")) requested.push(request.url());
  });
  await page.goto(`/agent-work?projectId=1&taskId=15&sessionId=${FIRST}&sessionId=${SECOND}`);
  await expect(
    page.getByText(
      "AI作業のリンクが正しくありません。Project・Task・区間の指定を確認してください。",
      { exact: true }
    )
  ).toBeVisible();
  expect(requested).toEqual([]);
  await page.route(`**/api/v1/projects/1/tasks/15/agent-sessions/${FIRST}`, (route) =>
    route.fulfill({ status: 404, json: { message: "非公開の本文" } })
  );
  await page.goto(`/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`);
  await expect(
    page.getByText(
      "リンク先のAI作業を取得できませんでした。参照権限や対象を確認し、再読み込みしてください。",
      { exact: true }
    )
  ).toBeVisible();
  await expect(page.getByText("非公開の本文")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Optimus移行", exact: true })).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  requested.length = 0;
  await mockApplication(page, { readable: false });
  await page.goto(`/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`);
  await expect(page).toHaveURL(/\/forbidden/);
  expect(requested).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`未認証の区間リンクはログイン前の再読込とローカル認証を跨いで元の記録を開く ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const session: AgentWorkSession = { ...SESSIONS[0]!, statusCode: "FINISHED", endedAt: NOW };
    await mockApplication(page, { empty: true, loginRequired: true, linkedSession: session });
    const requests: { method: string; path: string }[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/v1/"))
        requests.push({ method: request.method(), path: new URL(request.url()).pathname });
    });
    const target = `/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`;
    await page.goto(target);
    await expect(page.getByPlaceholder("ログインID", { exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("returnTo")).toBe(target);
    expect(requests.filter((request) => request.path.includes("/agent-sessions/"))).toEqual([]);
    await page.reload();
    await expect(page.getByPlaceholder("ログインID", { exact: true })).toBeVisible();
    expect(new URL(page.url()).searchParams.get("returnTo")).toBe(target);
    await page.getByPlaceholder("ログインID", { exact: true }).fill("ui-agent-test");
    await page.getByPlaceholder("パスワード", { exact: true }).fill("test-password");
    await page.getByRole("button", { name: "ログイン", exact: true }).click();
    await expect(page).toHaveURL(
      new RegExp(`/agent-work\\?projectId=1&taskId=15&sessionId=${FIRST}$`)
    );
    const dialog = page.getByRole("dialog", { name: "作業記録・検証結果" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("検証結果を保存しました", { exact: true })).toBeVisible();
    expect(requests.filter((request) => !["GET", "OPTIONS"].includes(request.method))).toEqual([
      { method: "POST", path: "/api/v1/login" },
    ]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
  });
}

test("区間の参照中401から再認証した後も同じ記録へ戻る", async ({ page }) => {
  const session: AgentWorkSession = { ...SESSIONS[0]!, statusCode: "FINISHED", endedAt: NOW };
  await mockApplication(page, { expireListOnce: true, linkedSession: session });
  const target = `/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`;
  await page.goto(target);
  await expect(page.getByPlaceholder("ログインID", { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe(target);
  await page.getByPlaceholder("ログインID", { exact: true }).fill("ui-agent-test");
  await page.getByPlaceholder("パスワード", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "作業記録・検証結果" })).toBeVisible();
});

test("直接リンクの復帰先もログイン後の現在権限で拒否する", async ({ page }) => {
  await mockApplication(page, { loginRequired: true, readable: false });
  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/agent-sessions/")) reads.push(request.url());
  });
  await page.goto(`/agent-work?projectId=1&taskId=15&sessionId=${FIRST}`);
  await expect(page.getByPlaceholder("ログインID", { exact: true })).toBeVisible();
  await page.getByPlaceholder("ログインID", { exact: true }).fill("ui-agent-test");
  await page.getByPlaceholder("パスワード", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(page).toHaveURL(/\/forbidden$/);
  expect(reads).toEqual([]);
});
