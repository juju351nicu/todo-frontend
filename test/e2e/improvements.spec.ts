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
  permissions = ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
  initialStatusUpdatableIds: number[] = [],
  initialProductKey?: string
) => {
  const created: Record<string, unknown>[] = [];
  const queries: URL[] = [];
  const unexpected: string[] = [];
  const errors: string[] = [];
  let savedTask: Record<string, unknown> | null = null;
  let currentIssue = { ...ISSUE };
  const recordRequests: Record<string, unknown>[] = [];
  const recordReceipts = new Map<string, { fingerprint: string; accepted: typeof ISSUE }>();
  let loseRecordReply = false;
  let rejectRecord: number | null = null;
  let rejectRead: number | null = null;
  let ignoreKeyword = false;
  const evidenceRequests: Record<string, unknown>[] = [];
  const evidenceReceipts = new Map<string, { fingerprint: string; accepted: typeof ISSUE }>();
  let loseEvidenceReply = false;
  let rejectEvidence: number | null = null;
  const statusRequests: Record<string, unknown>[] = [];
  const statusReceipts = new Map<string, { fingerprint: string; accepted: typeof ISSUE }>();
  let loseStatusReply = false;
  let rejectStatus: number | null = null;
  let isSessionValid = true;
  let currentProductKey = initialProductKey;
  const productRequests: Record<string, unknown>[] = [];
  const productReceipts = new Map<
    string,
    { fingerprint: string; accepted: Record<string, unknown> }
  >();
  let loseProductReply = false;
  let rejectProduct: number | null = null;
  const masterRequests: Record<string, unknown>[] = [];
  let masterProducts = [
    ["WORK_MANAGEMENT", "Work Management"],
    ["WORK_TOOLS", "work-tools"],
    ["OPTIMUS_MAIN", "Optimus Main"],
    ["OPTIMUS_EDI", "Optimus EDI"],
  ].map(([productKey, displayName]) => ({
    productKey,
    displayName,
    active: true,
    version: 0,
    updatedAt: NOW,
  }));
  const masterCatalog = (projectId: number) => ({
    products: masterProducts.map((product) => ({ ...product, projectId })),
    canManage: permissions.includes("TASK_UPDATE") && projectId !== 4,
  });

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
      "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
      "access-control-allow-headers": "content-type,x-xsrf-token",
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    let body: unknown;
    if (url.pathname.endsWith("/session") && !isSessionValid) {
      await route.fulfill({ status: 401, headers });
      return;
    }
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
    else if (/\/projects\/(1|3)\/improvements$/.test(url.pathname) && request.method() === "POST") {
      const payload = request.postDataJSON() as Record<string, unknown>;
      recordRequests.push(payload);
      expect(request.headers()["x-xsrf-token"]).toBe("synthetic-improvement-test");
      if (rejectRecord !== null || !permissions.includes("TASK_CREATE")) {
        const status = rejectRecord ?? 403;
        rejectRecord = null;
        if (status === 401) isSessionValid = false;
        await route.fulfill({ status, headers, json: { message: "private record detail" } });
        return;
      }
      const commandKey = String(payload.commandKey);
      const fingerprint = JSON.stringify(payload);
      let receipt = recordReceipts.get(commandKey);
      if (receipt && receipt.fingerprint !== fingerprint) {
        await route.fulfill({ status: 409, headers, json: {} });
        return;
      }
      if (!receipt) {
        const { commandKey: _commandKey, productKey: _productKey, ...input } = payload;
        if (
          _productKey !== undefined &&
          _productKey !== "UNASSIGNED" &&
          !masterProducts.some((product) => product.productKey === _productKey && product.active)
        ) {
          await route.fulfill({
            status: 400,
            headers,
            json: { message: "private product validation detail" },
          });
          return;
        }
        if (_productKey !== undefined || currentProductKey !== undefined)
          currentProductKey = typeof _productKey === "string" ? _productKey : "UNASSIGNED";
        currentIssue = {
          ...ISSUE,
          ...input,
          projectId: Number(url.pathname.split("/")[4]),
          improvementId: 40,
          statusCode: "OPEN",
          resolution: "",
          version: 0,
        };
        receipt = { fingerprint, accepted: { ...currentIssue } };
        recordReceipts.set(commandKey, receipt);
      }
      if (loseRecordReply) {
        loseRecordReply = false;
        await route.abort("failed");
        return;
      }
      await route.fulfill({ status: 201, headers, json: receipt.accepted });
      return;
    } else if (/\/projects\/(1|3|4)\/improvements$/.test(url.pathname) && rejectRead !== null) {
      const status = rejectRead;
      rejectRead = null;
      await route.fulfill({ status, headers, json: {} });
      return;
    } else if (/\/projects\/(1|3)\/products(?:\/[A-Z0-9_-]+)?$/.test(url.pathname)) {
      const identifier = Number(url.pathname.split("/")[4]);
      if (request.method() === "GET") body = masterCatalog(identifier);
      else {
        const payload = request.postDataJSON() as Record<string, unknown>;
        masterRequests.push({ method: request.method(), ...payload });
        if (!permissions.includes("TASK_UPDATE")) {
          await route.fulfill({ status: 403, headers, json: {} });
          return;
        }
        const key =
          request.method() === "POST"
            ? String(payload.productKey)
            : url.pathname.split("/").at(-1)!;
        if (request.method() === "POST")
          masterProducts.push({
            productKey: key,
            displayName: String(payload.displayName),
            active: Boolean(payload.active),
            version: 0,
            updatedAt: NOW,
          });
        else
          masterProducts = masterProducts.map((product) =>
            product.productKey === key
              ? {
                  ...product,
                  displayName: String(payload.displayName),
                  active: Boolean(payload.active),
                  version: product.version + 1,
                }
              : product
          );
        body = {
          ...masterProducts.find((product) => product.productKey === key),
          projectId: identifier,
        };
      }
    } else if (
      /\/projects\/(1|3)\/improvements\/10\/product$/.test(url.pathname) &&
      request.method() === "POST"
    ) {
      const payload = request.postDataJSON() as {
        commandKey: string;
        version: number;
        productKey: string;
      };
      productRequests.push({ ...payload });
      expect(request.headers()["x-xsrf-token"]).toBe("synthetic-improvement-test");
      if (
        !permissions.includes("TASK_UPDATE") ||
        !initialStatusUpdatableIds.includes(10) ||
        currentProductKey === undefined
      ) {
        await route.fulfill({ status: 403, headers, json: {} });
        return;
      }
      if (rejectProduct !== null) {
        const status = rejectProduct;
        rejectProduct = null;
        if (status === 401) isSessionValid = false;
        await route.fulfill({
          status,
          headers,
          json: { errorCode: "SYNTHETIC", message: "private backend detail" },
        });
        return;
      }
      const fingerprint = JSON.stringify(payload),
        receipt = productReceipts.get(payload.commandKey);
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        body = receipt.accepted;
      } else {
        if (payload.version !== currentIssue.version) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        if (currentProductKey !== payload.productKey) {
          currentProductKey = payload.productKey;
          currentIssue = { ...currentIssue, version: currentIssue.version + 1 };
        }
        const accepted = {
          improvementId: 10,
          projectId: Number(url.pathname.split("/")[4]),
          productKey: currentProductKey,
          version: currentIssue.version,
          updatedAt: NOW,
        };
        productReceipts.set(payload.commandKey, { fingerprint, accepted });
        body = accepted;
      }
      if (loseProductReply) {
        loseProductReply = false;
        await route.abort("failed");
        return;
      }
    } else if (
      /\/projects\/(1|3)\/improvements\/10\/evidence$/.test(url.pathname) &&
      request.method() === "POST"
    ) {
      const payload = request.postDataJSON() as {
        commandKey: string;
        version: number;
        evidence: string;
      };
      evidenceRequests.push({ ...payload });
      expect(request.headers()["x-xsrf-token"]).toBe("synthetic-improvement-test");
      if (!permissions.includes("TASK_UPDATE") || !initialStatusUpdatableIds.includes(10)) {
        await route.fulfill({ status: 403, headers, json: {} });
        return;
      }
      if (rejectEvidence !== null) {
        const status = rejectEvidence;
        rejectEvidence = null;
        if (status === 401) isSessionValid = false;
        await route.fulfill({
          status,
          headers,
          json: { errorCode: "SYNTHETIC", message: "private backend detail" },
        });
        return;
      }
      const fingerprint = JSON.stringify(payload),
        receipt = evidenceReceipts.get(payload.commandKey);
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        body = receipt.accepted;
      } else {
        if (payload.version !== currentIssue.version) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        const evidence =
          currentIssue.evidence + (currentIssue.evidence ? "\n\n" : "") + payload.evidence.trim();
        if (!payload.evidence.trim() || evidence.length > 4000) {
          await route.fulfill({ status: 400, headers, json: {} });
          return;
        }
        currentIssue = { ...currentIssue, evidence, version: currentIssue.version + 1 };
        evidenceReceipts.set(payload.commandKey, { fingerprint, accepted: { ...currentIssue } });
        body = currentIssue;
      }
      if (loseEvidenceReply) {
        loseEvidenceReply = false;
        await route.abort("failed");
        return;
      }
    } else if (
      /\/projects\/(1|3)\/improvements\/10\/status$/.test(url.pathname) &&
      request.method() === "POST"
    ) {
      const payload = request.postDataJSON() as {
        commandKey: string;
        version: number;
        statusCode: string;
        resolution: string;
      };
      statusRequests.push({ ...payload });
      expect(request.headers()["x-xsrf-token"]).toBe("synthetic-improvement-test");
      if (!permissions.includes("TASK_UPDATE") || !initialStatusUpdatableIds.includes(10)) {
        await route.fulfill({ status: 403, headers, json: {} });
        return;
      }
      if (rejectStatus !== null) {
        const status = rejectStatus;
        rejectStatus = null;
        if (status === 401) isSessionValid = false;
        await route.fulfill({
          status,
          headers,
          json: { errorCode: "SYNTHETIC", message: "private backend detail" },
        });
        return;
      }
      const fingerprint = JSON.stringify(payload),
        receipt = statusReceipts.get(payload.commandKey);
      if (receipt) {
        if (receipt.fingerprint !== fingerprint) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        body = receipt.accepted;
      } else {
        if (payload.version !== currentIssue.version) {
          await route.fulfill({ status: 409, headers, json: {} });
          return;
        }
        currentIssue = {
          ...currentIssue,
          statusCode: payload.statusCode,
          resolution: payload.resolution.trim(),
          version: currentIssue.version + 1,
        };
        statusReceipts.set(payload.commandKey, { fingerprint, accepted: { ...currentIssue } });
        body = currentIssue;
      }
      if (loseStatusReply) {
        loseStatusReply = false;
        await route.abort("failed");
        return;
      }
    } else if (/\/projects\/(1|3|4)\/improvements$/.test(url.pathname)) {
      queries.push(url);
      const selectedStatus = url.searchParams.get("statusCode");
      const keyword = url.searchParams.get("keyword");
      const keywordMatches =
        ignoreKeyword ||
        keyword === null ||
        [
          currentIssue.improvementKey,
          currentIssue.title,
          currentIssue.detail,
          currentIssue.evidence,
          currentIssue.resolution,
        ].some((value) => value.toLowerCase().includes(keyword.toLowerCase()));
      body =
        !keywordMatches ||
        (selectedStatus !== null && selectedStatus !== currentIssue.statusCode) ||
        (url.searchParams.has("productKey") &&
          url.searchParams.get("productKey") !== currentProductKey) ||
        url.searchParams.get("improvementKey") === "MISSING"
          ? {
              improvements: [],
              nextBeforeId: null,
              statusUpdatableImprovementIds: [],
              ...(currentProductKey === undefined
                ? {}
                : { productKeysByImprovementId: {}, productUpdatableImprovementIds: [] }),
            }
          : url.searchParams.has("beforeId")
            ? {
                improvements: [
                  {
                    ...currentIssue,
                    improvementId: 8,
                    improvementKey: "WMQ-OLDER",
                    title: "以前の改善課題",
                  },
                ],
                nextBeforeId: null,
                statusUpdatableImprovementIds: [],
              }
            : {
                ...(currentProductKey === undefined
                  ? {}
                  : {
                      productKeysByImprovementId: {
                        [currentIssue.improvementId]: currentProductKey,
                      },
                      productUpdatableImprovementIds: url.pathname.includes("/projects/4/")
                        ? []
                        : initialStatusUpdatableIds,
                    }),
                improvements: [{ ...currentIssue, projectId: Number(url.pathname.split("/")[4]) }],
                nextBeforeId:
                  currentProductKey === undefined && url.searchParams.get("limit") !== "1"
                    ? 10
                    : null,
                statusUpdatableImprovementIds: url.pathname.includes("/projects/4/")
                  ? []
                  : initialStatusUpdatableIds,
              };
      if (keyword !== null && !ignoreKeyword)
        (body as Record<string, unknown>).keywordFilter = keyword;
      if (currentProductKey !== undefined)
        (body as Record<string, unknown>).productCatalog = masterCatalog(
          Number(url.pathname.split("/")[4])
        );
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
  return {
    ignoreKeywordSearch: () => {
      ignoreKeyword = true;
    },
    created,
    queries,
    unexpected,
    errors,
    evidenceRequests,
    evidenceReceipts,
    loseNextEvidenceReply: () => {
      loseEvidenceReply = true;
    },
    rejectNextEvidence: (status: number) => {
      rejectEvidence = status;
    },
    statusRequests,
    productRequests,
    masterRequests,
    recordRequests,
    recordReceipts,
    loseNextRecordReply: () => {
      loseRecordReply = true;
    },
    rejectNextRecord: (status: number) => {
      rejectRecord = status;
    },
    rejectNextRead: (status: number) => {
      rejectRead = status;
    },
    setMasterProductActive: (productKey: string, active: boolean) => {
      masterProducts = masterProducts.map((product) =>
        product.productKey === productKey ? { ...product, active } : product
      );
    },
    setProduct: (productKey: string, version: number) => {
      currentProductKey = productKey;
      currentIssue = { ...currentIssue, version };
    },
    loseNextProductReply: () => {
      loseProductReply = true;
    },
    rejectNextProduct: (status: number) => {
      rejectProduct = status;
    },
    setCurrentIssue: (updated: Partial<typeof ISSUE>) => {
      currentIssue = { ...currentIssue, ...updated };
    },
    loseNextStatusReply: () => {
      loseStatusReply = true;
    },
    rejectNextStatus: (status: number) => {
      rejectStatus = status;
    },
  };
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
  await expect(detail.locator("a")).toHaveCount(2);
  await expect(
    detail.getByRole("link", { name: "この課題へのリンク", exact: true })
  ).toHaveAttribute("href", "/improvements?projectId=1&improvementKey=WMQ-20261212-009");
  await page.screenshot({ path: testInfo.outputPath("improvement-detail.png"), fullPage: true });
  await detail.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(detail).toBeHidden();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

for (const width of [1280, 390]) {
  test(`改善課題の本文URLを原文のまま開きTask下書きへ渡す ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const fixture = await mockApplication(page);
    const commitUrl = `https://github.com/example/repo/commit/${"a".repeat(40)}`;
    const detailText = `現象:\nhttps://proof.example.invalid/${"long-path-".repeat(20)}。`;
    const evidenceText = `${ISSUE.evidence}\nhttps://user:password@example.invalid/private`;
    const resolutionText = `修正と検証:\n${commitUrl}。`;
    fixture.setCurrentIssue({
      detail: detailText,
      evidence: evidenceText,
      resolution: resolutionText,
    });
    const referenceRequests: string[] = [];
    await page.context().route("https://github.com/example/repo/commit/**", async (route) => {
      referenceRequests.push(route.request().url());
      await route.fulfill({
        status: 200,
        contentType: "text/html",
        body: "<title>検証資料</title>",
      });
    });
    await page.context().route("https://proof.example.invalid/**", async (route) => {
      referenceRequests.push(route.request().url());
      await route.abort();
    });
    await page.goto("/improvements");
    await openProject(page);
    await page
      .getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
    const commit = dialog.getByRole("link", { name: commitUrl, exact: true });
    await expect(commit).toHaveAttribute("href", commitUrl);
    await expect(commit).toHaveAttribute("target", "_blank");
    await expect(commit).toHaveAttribute("rel", "noopener noreferrer");
    expect(await dialog.locator("dd").allTextContents()).toEqual([
      detailText,
      evidenceText,
      resolutionText,
    ]);
    await expect(dialog.locator("img")).toHaveCount(0);
    await expect(dialog.locator('a[href*="user:password"]')).toHaveCount(0);
    await expect(
      dialog.getByRole("link", { name: "https://example.invalid/never-fetch", exact: true })
    ).toBeVisible();
    expect(referenceRequests).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
    await commit.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(commit).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`improvement-links-${width}.png`),
      animations: "disabled",
    });
    if (width === 1280) {
      const opened = page.context().waitForEvent("page");
      await commit.press("Enter");
      const referencePage = await opened;
      await expect(referencePage).toHaveURL(commitUrl);
      await referencePage.close();
      expect(referenceRequests).toEqual([commitUrl]);
      await expect(page).toHaveURL(/\/improvements$/);
    }
    await dialog.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
    const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
    const description = draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ });
    await expect.poll(() => description.inputValue()).toContain(evidenceText);
    await expect.poll(() => description.inputValue()).toContain(resolutionText);
    await draft.getByRole("button", { name: "キャンセル", exact: true }).click();
    expect(fixture.created).toEqual([]);
    expect(fixture.errors).toEqual([]);
  });
}

for (const width of [390, 1280]) {
  test(`改善課題のキーワードを検索しliteral文字・解除・狭幅を保つ: ${width}px`, async ({
    page,
  }, testInfo) => {
    const fixture = await mockApplication(page);
    fixture.setCurrentIssue({ evidence: "前 100%_根拠 後" });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/improvements");
    await openProject(page);
    const keyword = page.getByRole("textbox", { name: "キーワード", exact: true });
    await keyword.fill(" 100%_根拠 ");
    await keyword.press("Enter");
    await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
    await expect(page.getByText("適用中の検索語: 100%_根拠", { exact: true })).toBeVisible();
    expect(fixture.queries.at(-1)?.searchParams.get("keyword")).toBe("100%_根拠");
    await keyword.fill("該当しない語");
    await keyword.press("Enter");
    await expect(
      page.getByText("条件に一致する改善課題はありません。", { exact: true })
    ).toBeVisible();
    await keyword.fill("");
    await keyword.press("Enter");
    await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
    expect(fixture.queries.at(-1)?.searchParams.has("keyword")).toBe(false);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true);
    expect(fixture.recordRequests).toEqual([]);
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
    await page.screenshot({
      path: testInfo.outputPath(`keyword-${width}.png`),
      animations: "disabled",
    });
  });
}

test("旧接続がkeywordを無視したら無条件の一覧を検索結果として表示しない", async ({ page }) => {
  const fixture = await mockApplication(page);
  fixture.ignoreKeywordSearch();
  await page.goto("/improvements");
  await openProject(page);
  const keyword = page.getByRole("textbox", { name: "キーワード", exact: true });
  await keyword.fill("必要な語");
  await keyword.press("Enter");
  await expect(page.getByText(/接続先でキーワード検索の適用を確認できません/)).toBeVisible();
  await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toHaveCount(0);
  await keyword.fill("");
  await keyword.press("Enter");
  await expect(page.getByRole("heading", { name: ISSUE.title, exact: true })).toBeVisible();
  expect(fixture.recordRequests).toEqual([]);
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

test("改善課題の詳細から対応状況の変更を開始できる", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail.getByRole("button", { name: "対応状況を変更", exact: true })).toBeVisible();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

/** 対象の詳細と編集formを、実際の操作名で開く。 */
const openStatusEditor = async (page: Page) => {
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await detail.getByRole("button", { name: "対応状況を変更", exact: true }).click();
  return detail;
};
/** 最新の対象へ解決と確認結果を入力する。 */
const enterResolution = async (detail: ReturnType<Page["getByRole"]>, text: string) => {
  await detail.getByRole("combobox", { name: /^新しい対応状態\*?$/ }).click();
  await detail.page().getByRole("option", { name: "解決済み", exact: true }).click();
  await detail.getByRole("textbox", { name: /^対応結果・検証内容\*?$/ }).fill(text);
};

test("対応状況を保存するとCSRF付きPOST後の最新一覧を表示する", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  await enterResolution(detail, "実画面と回帰testを確認");
  await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(page.getByText("対応状況の変更を受け付けました。", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "改善課題一覧" })).toContainText("解決済み");
  expect(fixture.statusRequests).toHaveLength(1);
  expect(fixture.statusRequests[0]).toMatchObject({
    version: 1,
    statusCode: "RESOLVED",
    resolution: "実画面と回帰testを確認",
  });
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("対応状況の取消と根拠なしの解決は更新しない", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  await enterResolution(detail, "　 ");
  await expect(detail.getByRole("button", { name: "対応状況を保存", exact: true })).toBeDisabled();
  await detail.getByRole("button", { name: "変更を取り消す", exact: true }).click();
  await expect(detail.getByRole("button", { name: "対応状況を変更", exact: true })).toBeVisible();
  await expect(detail.getByText(ISSUE.resolution, { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "閉じる", exact: true }).click();
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.queries).toHaveLength(1);
  expect(fixture.created).toEqual([]);
});

test("保存応答待ちではEscと外側clickで編集を閉じず二重送信しない", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  let releaseResponse = (): void => {};
  const responseGate = new Promise<void>((resolve) => {
    releaseResponse = resolve;
  });
  let received = false;
  await page.route("**/api/v1/projects/1/improvements/10/status", async (route) => {
    received = true;
    await responseGate;
    await route.fallback();
  });
  try {
    const detail = await openStatusEditor(page);
    await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
    await expect.poll(() => received).toBe(true);
    await expect(
      detail.getByRole("button", { name: "対応状況を保存", exact: true })
    ).toBeDisabled();
    await expect(
      detail.getByRole("button", { name: "変更を取り消す", exact: true })
    ).toBeDisabled();
    await expect(detail.getByRole("combobox", { name: /^新しい対応状態\*?$/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(detail).toBeVisible();
    releaseResponse();
    await expect(detail).toBeHidden();
    expect(fixture.statusRequests).toHaveLength(1);
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  } finally {
    releaseResponse();
  }
});

test("編集を開くと対応状態へfocusしキーボードで入力と取消ができる", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  const status = detail.getByRole("combobox", { name: /^新しい対応状態\*?$/ });
  await expect(status).toBeFocused();
  await expect(status).toHaveAttribute("aria-required", "true");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "解決済み", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "対応中", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("option", { name: "解決済み", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("解決済み");
  await expect(status).toBeFocused();
  await page.keyboard.press("Tab");
  const resolution = detail.getByRole("textbox", { name: /^対応結果・検証内容\*?$/ });
  await expect(resolution).toBeFocused();
  await expect(resolution).toHaveAttribute("required", "");
  await resolution.fill("キーボードで確認した入力");
  await page.keyboard.press("Tab");
  await expect(detail.getByRole("button", { name: "変更を取り消す", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(detail.getByRole("button", { name: "対応状況を変更", exact: true })).toBeVisible();
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
});

test("保存応答を失っても同じcommandで再送し受理履歴より新しい状態を表示する", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  await enterResolution(detail, "保存する検証結果");
  fixture.loseNextStatusReply();
  await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
  await expect(detail.getByText(/保存結果を確認できませんでした/)).toBeVisible();
  fixture.setCurrentIssue({
    version: 5,
    statusCode: "IN_PROGRESS",
    resolution: "後から更新した現在値",
  });
  await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
  await expect(detail).toBeHidden();
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await expect(detail.getByText("後から更新した現在値", { exact: true })).toBeVisible();
  expect(fixture.statusRequests).toHaveLength(2);
  expect(fixture.statusRequests[0]).toEqual(fixture.statusRequests[1]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("409では最新状態を確認し入力を復元して新versionへ明示保存する", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  await enterResolution(detail, "保持する自分の入力");
  fixture.setCurrentIssue({ version: 2, resolution: "他の利用者の結果" });
  await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
  await expect(detail.getByText(/ほかの操作で更新されています/)).toBeVisible();
  await expect(detail.getByRole("button", { name: "対応状況を保存", exact: true })).toBeDisabled();
  await detail.getByRole("button", { name: "最新状態を確認", exact: true }).click();
  await expect(detail.getByRole("textbox", { name: /^対応結果・検証内容\*?$/ })).toHaveValue(
    "他の利用者の結果"
  );
  await expect(detail.getByText("保持する自分の入力", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "保存していた入力を復元", exact: true }).click();
  await expect(detail.getByRole("textbox", { name: /^対応結果・検証内容\*?$/ })).toHaveValue(
    "保持する自分の入力"
  );
  await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
  await expect(detail).toBeHidden();
  expect(fixture.statusRequests.map((request) => request.version)).toEqual([1, 2]);
  expect(fixture.statusRequests[0].commandKey).not.toBe(fixture.statusRequests[1].commandKey);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

for (const status of [401, 403, 404]) {
  test(`対応状況保存の${status}では旧表示を消し401だけloginへ戻す`, async ({ page }) => {
    const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
    const detail = await openStatusEditor(page);
    fixture.rejectNextStatus(status);
    await detail.getByRole("button", { name: "対応状況を保存", exact: true }).click();
    await expect(detail).toBeHidden();
    if (status === 401) {
      await expect(page).toHaveURL("http://localhost:8081/");
      await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
    } else {
      await expect(page.getByText(/この課題の更新権限または参照先を確認できません/)).toBeVisible();
      await expect(page.getByRole("list", { name: "改善課題一覧" })).toHaveCount(0);
    }
    expect(fixture.statusRequests).toHaveLength(1);
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });
}

for (const condition of ["permission", "server-range", "archived"] as const) {
  test(`対応状況の更新範囲${condition}では編集操作を出さない`, async ({ page }) => {
    const fixture = await mockApplication(
      page,
      condition === "permission"
        ? ["TASK_READ", "PROJECT_READ"]
        : ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
      condition === "server-range" ? [] : [10]
    );
    await page.goto("/improvements");
    await openProject(
      page,
      condition === "archived" ? "過去Project (OLD) / アーカイブ" : "Optimus (OPT)"
    );
    await page
      .getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "改善課題の詳細", exact: true })
        .getByRole("button", { name: "対応状況を変更", exact: true })
    ).toHaveCount(0);
    expect(fixture.statusRequests).toEqual([]);
    expect(fixture.created).toEqual([]);
  });
}

test("390pxでも対応状況の入力と取消へ到達できる", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openStatusEditor(page);
  await enterResolution(detail, "狭い画面で確認");
  const save = detail.getByRole("button", { name: "対応状況を保存", exact: true });
  await expect(save).toBeVisible();
  const bounds = await detail.boundingBox();
  expect(bounds!.width).toBeLessThanOrEqual(390);
  await detail.screenshot({
    path: info.outputPath("improvement-status-390.png"),
    animations: "disabled",
  });
  await detail.getByRole("button", { name: "変更を取り消す", exact: true }).click();
  expect(fixture.statusRequests).toEqual([]);
});

/** 現在の詳細から製品だけの編集を開く。 */
const openProductEditor = async (page: Page) => {
  await page.goto("/improvements");
  await openProject(page);
  await page
    .getByRole("button", { name: `改善課題 ${ISSUE.improvementKey} の詳細`, exact: true })
    .click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await detail.getByRole("button", { name: "対象製品を変更", exact: true }).click();
  return detail;
};
/** 実際の選択肢から製品を選ぶ。 */
const selectProduct = async (page: Page, label: string) => {
  await page.getByRole("combobox", { name: /^新しい対象製品\*?$/ }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};

test("work-toolsを分類して製品で絞り込み再読込しても保持する", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  const detail = await openProductEditor(page);
  await selectProduct(page, "work-tools");
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).not.toBeVisible();
  expect(fixture.productRequests[0]).toMatchObject({ productKey: "WORK_TOOLS", version: 1 });
  await expect(page.getByText("対象製品: work-tools", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "Work Management", exact: true }).click();
  await expect(
    page.getByText("条件に一致する改善課題はありません。", { exact: true })
  ).toBeVisible();
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "work-tools", exact: true }).click();
  await expect(page.getByText("対象製品: work-tools", { exact: true })).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.get("productKey")).toBe("WORK_TOOLS");
  await page.reload();
  await openProject(page);
  await expect(page.getByText("対象製品: work-tools", { exact: true })).toBeVisible();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("対象製品をkeyboardで設定し現在の分類で絞り込み・解除・再読込できる", async ({
  page,
}, info) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  const detail = await openProductEditor(page);
  const select = detail.getByRole("combobox", { name: /^新しい対象製品\*?$/ });
  await expect(select).toBeFocused();
  await expect(select).toHaveAttribute("aria-required", "true");
  await select.press("Enter");
  await expect(page.getByRole("option", { name: "未分類", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("option", { name: "Work Management", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(select).toHaveText("Work Management");
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).not.toBeVisible();
  expect(fixture.productRequests).toHaveLength(1);
  expect(fixture.productRequests[0]).toMatchObject({ productKey: "WORK_MANAGEMENT", version: 1 });
  await expect(page.getByText("対象製品: Work Management", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "Optimus Main", exact: true }).click();
  await expect(
    page.getByText("条件に一致する改善課題はありません。", { exact: true })
  ).toBeVisible();
  expect(fixture.queries.at(-1)?.searchParams.get("productKey")).toBe("OPTIMUS_MAIN");
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "Work Management", exact: true }).click();
  await page
    .getByRole("button", { name: `改善課題 ${ISSUE.improvementKey} の詳細`, exact: true })
    .click();
  await detail.getByRole("button", { name: "対象製品を変更", exact: true }).click();
  await selectProduct(page, "未分類");
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).not.toBeVisible();
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "未分類", exact: true }).click();
  await expect(page.getByText("対象製品: 未分類", { exact: true })).toBeVisible();
  await page.reload();
  await openProject(page);
  await expect(page.getByText("対象製品: 未分類", { exact: true })).toBeVisible();
  await page.screenshot({
    path: info.outputPath("improvement-products-desktop.png"),
    fullPage: true,
  });
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("製品保存応答を失った明示再試行で同じcommandを使い現在分類を優先する", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  const detail = await openProductEditor(page);
  await selectProduct(page, "Optimus Main");
  fixture.loseNextProductReply();
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(
    detail.getByText("保存結果を確認できませんでした。", { exact: false })
  ).toBeVisible();
  fixture.setProduct("WORK_MANAGEMENT", 9);
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).not.toBeVisible();
  expect(fixture.productRequests).toHaveLength(2);
  expect(fixture.productRequests[1]).toEqual(fixture.productRequests[0]);
  await expect(page.getByText("対象製品: Work Management", { exact: true })).toBeVisible();
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("製品の競合後に最新分類を読み入力だけを復元して新versionへ保存する", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  const detail = await openProductEditor(page);
  await selectProduct(page, "Optimus Main");
  fixture.setProduct("OPTIMUS_EDI", 7);
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail.getByRole("button", { name: "対象製品を保存", exact: true })).toBeDisabled();
  await detail.getByRole("button", { name: "最新状態を確認", exact: true }).click();
  await expect(detail.getByRole("combobox", { name: /^新しい対象製品\*?$/ })).toHaveText(
    "Optimus EDI"
  );
  await detail.getByRole("button", { name: "保存していた入力を復元", exact: true }).click();
  await expect(detail.getByRole("combobox", { name: /^新しい対象製品\*?$/ })).toHaveText(
    "Optimus Main"
  );
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).not.toBeVisible();
  expect(fixture.productRequests[1]).toMatchObject({ version: 7, productKey: "OPTIMUS_MAIN" });
  expect(fixture.productRequests[1].commandKey).not.toBe(fixture.productRequests[0].commandKey);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

for (const status of [401, 403, 404])
  test(`製品保存の${status}では旧表示を破棄し401だけloginへ戻す`, async ({ page }) => {
    const fixture = await mockApplication(
      page,
      ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
      [10],
      "UNASSIGNED"
    );
    const detail = await openProductEditor(page);
    fixture.rejectNextProduct(status);
    await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
    await expect(detail).not.toBeVisible();
    if (status === 401) await expect(page).toHaveURL(/\/$/);
    else {
      await expect(page).toHaveURL(/\/improvements/);
      await expect(
        page.getByText("この課題の更新権限または参照先を確認できません。再検索してください。", {
          exact: true,
        })
      ).toBeVisible();
    }
    expect(fixture.errors).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });

test("390pxの製品選択と取消はTask・状態・製品を書き込まない", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "OPTIMUS_MAIN"
  );
  const detail = await openProductEditor(page);
  await selectProduct(page, "Optimus EDI");
  await detail
    .getByRole("button", { name: "対象製品を保存", exact: true })
    .scrollIntoViewIfNeeded();
  await expect(
    detail.getByRole("button", { name: "対象製品を保存", exact: true })
  ).toBeInViewport();
  await page.screenshot({
    path: info.outputPath("improvement-products-mobile.png"),
    fullPage: true,
  });
  await detail.getByRole("button", { name: "変更を取り消す", exact: true }).click();
  await expect(detail.getByText("対象製品: Optimus Main", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "閉じる", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("製品保存の応答待ちではEsc・外側click・二重送信を拒否する", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let received = false;
  await page.route("**/api/v1/projects/1/improvements/10/product", async (route) => {
    received = true;
    await gate;
    await route.fallback();
  });
  try {
    const detail = await openProductEditor(page);
    await selectProduct(page, "Optimus Main");
    await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
    await expect.poll(() => received).toBe(true);
    await expect(
      detail.getByRole("button", { name: "対象製品を保存", exact: true })
    ).toBeDisabled();
    await expect(
      detail.getByRole("button", { name: "変更を取り消す", exact: true })
    ).toBeDisabled();
    await expect(detail.getByRole("combobox", { name: /^新しい対象製品\*?$/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(detail).toBeVisible();
    release();
    await expect(detail).not.toBeVisible();
    expect(fixture.productRequests).toHaveLength(1);
    expect(fixture.statusRequests).toEqual([]);
    expect(fixture.created).toEqual([]);
    expect(fixture.errors).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  } finally {
    release();
  }
});

for (const condition of ["legacy", "read-only"] as const)
  test(`製品の${condition}条件では分類と編集可否を推測しない`, async ({ page }) => {
    const fixture =
      condition === "legacy"
        ? await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10])
        : await mockApplication(page, ["TASK_READ", "PROJECT_READ"], [], "OPTIMUS_MAIN");
    await page.goto("/improvements");
    await openProject(page);
    if (condition === "legacy")
      await expect(page.getByRole("combobox", { name: "対象製品", exact: true })).toBeDisabled();
    else await expect(page.getByRole("combobox", { name: "対象製品", exact: true })).toBeEnabled();
    await page
      .getByRole("button", { name: `改善課題 ${ISSUE.improvementKey} の詳細`, exact: true })
      .click();
    const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
    await expect(detail.getByRole("button", { name: "対象製品を変更", exact: true })).toHaveCount(
      0
    );
    await expect(
      detail.getByText(`対象製品: ${condition === "legacy" ? "未記録" : "Optimus Main"}`, {
        exact: true,
      })
    ).toBeVisible();
    expect(fixture.productRequests).toEqual([]);
    expect(fixture.errors).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });

test("改善Taskの下書きへ現在の対象製品を引き継ぎ取消では保存しない", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "WORK_MANAGEMENT"
  );
  await page.goto("/improvements");
  await openProject(page);
  await page
    .getByRole("button", { name: `改善課題 ${ISSUE.improvementKey} の詳細`, exact: true })
    .click();
  await page.getByRole("button", { name: "改善Taskの下書きを作る", exact: true }).click();
  const draft = page.getByRole("dialog", { name: "改善Taskの下書き", exact: true });
  await expect(draft.getByRole("textbox", { name: /^改善Taskの詳細\*?$/ })).toHaveValue(
    /元のProject: #1\n対象製品: Work Management\n/
  );
  await draft.getByRole("button", { name: "キャンセル", exact: true }).click();
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("DBマスターの新製品を画面から登録・分類・名称変更・無効化して既存分類を保つ", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"],
    [10],
    "UNASSIGNED"
  );
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "製品マスターを管理", exact: true }).click();
  const manager = page.getByRole("dialog", { name: "製品マスターの管理", exact: true });
  await manager.getByRole("textbox", { name: /^製品コード\*?$/ }).fill("NEW_PRODUCT");
  await manager.getByRole("textbox", { name: /^製品の表示名\*?$/ }).fill("追加した製品");
  await manager.getByRole("button", { name: "製品を保存", exact: true }).click();
  await expect(
    manager.getByText("追加した製品 / NEW_PRODUCT / 有効", { exact: true })
  ).toBeVisible();
  expect(await manager.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true
  );
  await manager.getByRole("button", { name: "製品管理を閉じる", exact: true }).click();
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await detail.getByRole("button", { name: "対象製品を変更", exact: true }).click();
  await selectProduct(page, "追加した製品");
  await detail.getByRole("button", { name: "対象製品を保存", exact: true }).click();
  await expect(detail).toBeHidden();
  await expect(page.getByText("対象製品: 追加した製品", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "製品マスターを管理", exact: true }).click();
  await manager.getByRole("button", { name: "製品 NEW_PRODUCT を編集", exact: true }).click();
  await manager.getByRole("textbox", { name: /^製品の表示名\*?$/ }).fill("変更後の製品");
  await manager
    .getByRole("checkbox", { name: "新しい課題の分類先として有効にする", exact: true })
    .uncheck();
  await manager.getByRole("button", { name: "製品を保存", exact: true }).click();
  await expect(
    manager.getByText("変更後の製品 / NEW_PRODUCT / 無効", { exact: true })
  ).toBeVisible();
  await manager.getByRole("button", { name: "製品管理を閉じる", exact: true }).click();
  await expect(page.getByText("対象製品: 変更後の製品（無効）", { exact: true })).toBeVisible();
  await page.reload();
  await openProject(page);
  await expect(page.getByText("対象製品: 変更後の製品（無効）", { exact: true })).toBeVisible();
  expect(fixture.masterRequests).toHaveLength(2);
  expect(fixture.productRequests.at(-1)?.productKey).toBe("NEW_PRODUCT");
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("直接リンクから解決済み課題を開き、390pxでも共有リンクと通常の詳細操作を保つ", async ({
  page,
}, testInfo) => {
  const fixture = await mockApplication(page);
  fixture.setCurrentIssue({ statusCode: "RESOLVED" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/improvements?projectId=1&improvementKey=WMQ-20261212-009");
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("改善課題からTaskへ進む");
  const link = detail.getByRole("link", { name: "この課題へのリンク", exact: true });
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute(
    "href",
    "/improvements?projectId=1&improvementKey=WMQ-20261212-009"
  );
  await expect(link).toHaveAttribute("target", "_blank");
  expect(fixture.queries).toHaveLength(1);
  expect(fixture.queries[0].searchParams.get("improvementKey")).toBe(ISSUE.improvementKey);
  expect(fixture.queries[0].searchParams.has("statusCode")).toBe(false);
  await page.screenshot({
    path: testInfo.outputPath("improvement-direct-link-mobile.png"),
    fullPage: true,
  });
  await page.reload();
  await expect(detail).toBeVisible();
  expect(fixture.created).toEqual([]);
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});
for (const query of [
  "projectId=1",
  "projectId=1&projectId=3&improvementKey=WMQ-ONE",
  "projectId=999&improvementKey=WMQ-ONE",
]) {
  test(`不正または参照不可の直接リンクは課題APIへ進まない ${query}`, async ({ page }) => {
    const fixture = await mockApplication(page);
    await page.goto(`/improvements?${query}`);
    await expect(page.getByText(/リンク.*(確認|参照)/).first()).toBeVisible();
    expect(fixture.queries).toEqual([]);
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
  });
}
test("直接リンクのキーが見つからない場合に別の詳細を開かない", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements?projectId=1&improvementKey=MISSING");
  await expect(
    page.getByText("リンク先の改善課題が見つかりません。Projectと課題キーを確認してください。", {
      exact: true,
    })
  ).toBeVisible();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toHaveCount(0);
  expect(fixture.queries).toHaveLength(1);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});
test("同じ画面でリンク先を変えた後の遅い旧応答は新しい詳細を上書きしない", async ({ page }) => {
  const fixture = await mockApplication(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/projects/1/improvements?**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fallback();
      return;
    }
    if (
      new URL(route.request().url()).searchParams.get("improvementKey") !== ISSUE.improvementKey
    ) {
      await route.fallback();
      return;
    }
    await held;
    await route.fulfill({
      json: { improvements: [ISSUE], nextBeforeId: null },
      headers: {
        "access-control-allow-origin": "http://localhost:8081",
        "access-control-allow-credentials": "true",
      },
    });
  });
  try {
    await page.goto("/improvements?projectId=1&improvementKey=WMQ-20261212-009");
    await expect(
      page.getByRole("combobox", { name: "参照するProject", exact: true })
    ).toContainText("Optimus");
    fixture.setCurrentIssue({ improvementKey: "WMQ-TWO", title: "現在の課題" });
    await page.evaluate(async () => {
      const element = document.querySelector("#app") as HTMLElement & {
        __vue_app__?: {
          config: { globalProperties: { $router?: { push: (path: string) => Promise<unknown> } } };
        };
      };
      const router = element.__vue_app__?.config.globalProperties.$router;
      if (!router) throw new Error("Router not mounted");
      await router.push("/improvements?projectId=1&improvementKey=WMQ-TWO");
    });
    const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
    await expect(detail).toContainText("現在の課題");
    release();
    await page.waitForLoadState("networkidle");
    await expect(detail).toContainText("WMQ-TWO");
    await expect(detail).not.toContainText(ISSUE.title);
    expect(fixture.created).toEqual([]);
    expect(fixture.statusRequests).toEqual([]);
    expect(fixture.productRequests).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
    expect(fixture.errors).toEqual([]);
  } finally {
    release();
  }
});

/** 登録先選択後、実際の標準Modalから必須本文を入力する。 */
const openRecordForm = async (page: Page) => {
  await page.getByRole("button", { name: "改善課題を記録", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "改善課題を記録", exact: true });
  await dialog.getByLabel("件名", { exact: true }).fill("画面から気付いた不便");
  await dialog.getByLabel("現象・期待する動作", { exact: true }).fill("入力をその場で保存したい");
  await dialog
    .getByLabel("再現条件・根拠", { exact: true })
    .fill("<img src=x onerror=alert(1)>\nhttps://example.invalid/never-fetch");
  return dialog;
};

test("新規記録: 390pxで必須本文を保存し、再読込後も課題を確認できる", async ({ page }, info) => {
  const fixture = await mockApplication(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  const key = await dialog.getByLabel("課題キー", { exact: true }).inputValue();
  expect(key).toMatch(/^ISSUE-[A-F0-9-]{36}$/);
  await expect(dialog.getByRole("button", { name: "改善課題を保存", exact: true })).toBeEnabled();
  await dialog.screenshot({ path: info.outputPath("improvement-record-mobile.png") });
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail).toContainText("画面から気付いた不便");
  await expect(detail).toContainText("<img src=x onerror=alert(1)>");
  await expect(detail.locator("img")).toHaveCount(0);
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.recordReceipts.size).toBe(1);
  expect(fixture.created).toEqual([]);
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.productRequests).toEqual([]);
  await page.reload();
  await openProject(page);
  await page.getByLabel("課題キー（完全一致）", { exact: true }).fill(key);
  await page.getByRole("button", { name: "検索", exact: true }).click();
  await page.getByRole("button", { name: `改善課題 ${key} の詳細`, exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "入力をその場で保存したい"
  );
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("新規記録: 入力の取消は課題もTaskも作らない", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  await dialog.getByRole("button", { name: "登録を取り消す", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(fixture.recordRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("新規記録: 権限なしとarchive済みProjectでは入口を表示しない", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ"]);
  await page.goto("/improvements");
  await openProject(page);
  await expect(page.getByRole("button", { name: "改善課題を記録", exact: true })).toHaveCount(0);
  await openProject(page, "過去Project (OLD) / アーカイブ");
  await expect(page.getByRole("button", { name: "改善課題を記録", exact: true })).toHaveCount(0);
  expect(fixture.recordRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("新規記録: 応答喪失後の再試行は同一commandで、古い受理より現在状態を開く", async ({
  page,
}) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  fixture.loseNextRecordReply();
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(dialog).toContainText("同じ内容で再試行できます");
  fixture.setCurrentIssue({ evidence: "現在の検証結果", version: 7, statusCode: "IN_PROGRESS" });
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await expect(detail).toContainText("現在の検証結果");
  await expect(detail).toContainText("対応中");
  expect(fixture.recordRequests).toHaveLength(2);
  expect(fixture.recordRequests[1]).toEqual(fixture.recordRequests[0]);
  expect(fixture.recordReceipts.size).toBe(1);
  expect(fixture.created).toEqual([]);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("新規記録: 受理後の取得失敗は保存済みと示し、再読込でPOSTを増やさない", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  fixture.rejectNextRead(500);
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(dialog).toContainText("課題の登録は受け付けました");
  await expect(dialog.getByRole("button", { name: "改善課題を保存", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "登録した課題を再読込", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "画面から気付いた不便"
  );
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.recordReceipts.size).toBe(1);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

for (const status of [401, 409])
  test(`新規記録: HTTP ${status}を安全な案内へ変換する`, async ({ page }) => {
    const fixture = await mockApplication(page);
    await page.goto("/improvements");
    await openProject(page);
    const dialog = await openRecordForm(page);
    fixture.rejectNextRecord(status);
    await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
    if (status === 401) {
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "ログイン", exact: true })).toBeVisible();
    } else {
      await expect(dialog).toContainText("同じ課題キーが登録されています");
      await expect(dialog.getByLabel("件名", { exact: true })).toHaveValue("画面から気付いた不便");
      await expect(dialog).not.toContainText("private record detail");
    }
    expect(fixture.recordRequests).toHaveLength(1);
    expect(fixture.recordReceipts.size).toBe(0);
    expect(fixture.created).toEqual([]);
    expect(fixture.unexpected).toEqual([]);
  });

test("新規記録: 保存待機中のEsc・外側click・再送・取消で入力を捨てない", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => /\/projects\/1\/improvements$/.test(url.pathname),
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.fallback();
    }
  );
  const request = page.waitForRequest(
    (request) =>
      request.method() === "POST" && /\/improvements$/.test(new URL(request.url()).pathname)
  );
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await request;
  try {
    await expect(
      dialog.getByRole("button", { name: "登録を取り消す", exact: true })
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "改善課題を保存", exact: true })
    ).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("件名", { exact: true }).press("Enter");
  } finally {
    release?.();
  }
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toBeVisible();
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.errors).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

test("新規記録: 作成permissionがあってもarchive済みProjectへ記録しない", async ({ page }) => {
  const fixture = await mockApplication(page);
  await page.goto("/improvements");
  await openProject(page);
  await expect(page.getByRole("button", { name: "改善課題を記録", exact: true })).toBeVisible();
  await openProject(page, "過去Project (OLD) / アーカイブ");
  await expect(page.getByRole("button", { name: "改善課題を記録", exact: true })).toHaveCount(0);
  expect(fixture.recordRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

/** 新規登録の製品だけを選択し、既存課題の製品変更とは区別する。 */
const selectRecordProduct = async (page: Page, label: string) => {
  const dialog = page.getByRole("dialog", { name: "改善課題を記録", exact: true });
  await dialog.getByRole("combobox", { name: "記録する製品", exact: true }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};

test("新規製品: 390pxで製品と本文を一回保存し後付けの製品変更を送らない", async ({
  page,
}, info) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "UNASSIGNED"
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  await selectRecordProduct(page, "Optimus EDI");
  await dialog.screenshot({ path: info.outputPath("record-product-mobile.png") });
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "対象製品: Optimus EDI"
  );
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.recordRequests[0]).toMatchObject({
    productKey: "OPTIMUS_EDI",
    title: "画面から気付いた不便",
  });
  expect([...fixture.recordReceipts.values()][0].accepted.version).toBe(0);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("新規製品: 有効な製品フィルターを初期選択して別の製品へ変更できる", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "UNASSIGNED"
  );
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("combobox", { name: "対象製品", exact: true }).click();
  await page.getByRole("option", { name: "Optimus Main", exact: true }).click();
  const dialog = await openRecordForm(page);
  await expect(dialog.getByRole("combobox", { name: "記録する製品", exact: true })).toHaveText(
    "Optimus Main"
  );
  await selectRecordProduct(page, "Work Management");
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "対象製品: Work Management"
  );
  expect(fixture.recordRequests[0].productKey).toBe("WORK_MANAGEMENT");
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("新規製品: 一覧更新で無効になった選択を拒否し本文を残して選び直せる", async ({ page }) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "UNASSIGNED"
  );
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  await selectRecordProduct(page, "Optimus EDI");
  fixture.setMasterProductActive("OPTIMUS_EDI", false);
  await dialog.getByRole("button", { name: "製品一覧を更新", exact: true }).click();
  await expect(
    dialog.getByText("選択した製品は利用できなくなりました。記録する製品を選び直してください。", {
      exact: true,
    })
  ).toBeVisible();
  await expect(dialog.getByLabel("件名", { exact: true })).toHaveValue("画面から気付いた不便");
  await expect(dialog.getByRole("button", { name: "改善課題を保存", exact: true })).toBeDisabled();
  expect(fixture.recordRequests).toEqual([]);
  await selectRecordProduct(page, "未分類");
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "対象製品: 未分類"
  );
  expect(fixture.recordRequests).toHaveLength(1);
  expect(fixture.recordRequests[0]).not.toHaveProperty("productKey");
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("新規製品: 応答喪失の同じ要求を再送しても後日変更した現在の製品を戻さない", async ({
  page,
}) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "UNASSIGNED"
  );
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  await selectRecordProduct(page, "Optimus EDI");
  fixture.loseNextRecordReply();
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(
    dialog.getByText("改善課題を記録できませんでした。同じ内容で再試行できます。", { exact: true })
  ).toBeVisible();
  fixture.setProduct("WORK_MANAGEMENT", 7);
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "対象製品: Work Management"
  );
  expect(fixture.recordRequests).toHaveLength(2);
  expect(fixture.recordRequests[1]).toEqual(fixture.recordRequests[0]);
  expect(fixture.recordReceipts.size).toBe(1);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("新規製品: 保存時に無効化された製品の400では本文を保ち一覧更新から再試行できる", async ({
  page,
}) => {
  const fixture = await mockApplication(
    page,
    ["TASK_READ", "PROJECT_READ", "TASK_CREATE"],
    [],
    "UNASSIGNED"
  );
  await page.goto("/improvements");
  await openProject(page);
  const dialog = await openRecordForm(page);
  await selectRecordProduct(page, "Optimus EDI");
  fixture.setMasterProductActive("OPTIMUS_EDI", false);
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(
    dialog.getByText(
      "入力内容と対象製品を確認してください。製品の状態が変わった場合は「製品一覧を更新」してください。",
      { exact: true }
    )
  ).toBeVisible();
  expect(fixture.recordReceipts.size).toBe(0);
  await dialog.getByRole("button", { name: "製品一覧を更新", exact: true }).click();
  await expect(dialog.getByLabel("件名", { exact: true })).toHaveValue("画面から気付いた不便");
  await selectRecordProduct(page, "Work Management");
  await dialog.getByRole("button", { name: "改善課題を保存", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "改善課題の詳細", exact: true })).toContainText(
    "対象製品: Work Management"
  );
  expect(fixture.recordRequests).toHaveLength(2);
  expect(fixture.recordReceipts.size).toBe(1);
  expect(fixture.recordRequests[1].commandKey).not.toBe(fixture.recordRequests[0].commandKey);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

/** 初期根拠を残し、追加分だけを入力する編集を開く。 */
const openEvidenceEditor = async (page: Page) => {
  await page.goto("/improvements");
  await openProject(page);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  const detail = page.getByRole("dialog", { name: "改善課題の詳細", exact: true });
  await detail.getByRole("button", { name: "根拠を追記", exact: true }).click();
  return detail;
};

test("根拠追記は初期根拠と対応結果を保持し、追加分だけをCSRF付きで送る", async ({
  page,
}, testInfo) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openEvidenceEditor(page);
  const input = detail.getByRole("textbox", { name: /^追加の根拠\*?$/ });
  await expect(input).toHaveValue("");
  await input.fill("<script>追加の検証結果</script>");
  await detail.getByRole("button", { name: "根拠を追加", exact: true }).click();
  await expect(detail).toBeHidden();
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await expect(
    detail.getByText(ISSUE.evidence + "\n\n<script>追加の検証結果</script>", { exact: true })
  ).toBeVisible();
  await expect(detail.getByText(ISSUE.resolution, { exact: true })).toBeVisible();
  await expect(detail.locator("script")).toHaveCount(0);
  expect(fixture.evidenceRequests).toEqual([
    { commandKey: expect.any(String), version: 1, evidence: "<script>追加の検証結果</script>" },
  ]);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(detail).toHaveCSS("opacity", "1");
    await page.screenshot({
      path: testInfo.outputPath(`improvement-evidence-${width}.png`),
      animations: "disabled",
    });
    const surface = await detail.evaluate((element) => {
      const style = getComputedStyle(element),
        canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.fillStyle = style.backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return {
        background: style.backgroundColor,
        opacity: style.opacity,
        alpha: context.getImageData(0, 0, 1, 1).data[3],
      };
    });
    await testInfo.attach(`surface-${width}`, {
      body: JSON.stringify(surface),
      contentType: "application/json",
    });
    expect(surface.alpha).toBe(255);
  }
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.productRequests).toEqual([]);
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.errors).toEqual([]);
});

test("根拠追記の409は追加分を保持し最新本文へ明示的に復元して保存する", async ({ page }) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  const detail = await openEvidenceEditor(page);
  const input = detail.getByRole("textbox", { name: /^追加の根拠\*?$/ });
  await input.fill("自分の追加分");
  const latest = ISSUE.evidence + "\n\n別の利用者の追記";
  fixture.setCurrentIssue({ version: 2, evidence: latest });
  await detail.getByRole("button", { name: "根拠を追加", exact: true }).click();
  await expect(detail.getByText(/ほかの操作で更新されています/)).toBeVisible();
  await detail.getByRole("button", { name: "最新状態を確認", exact: true }).click();
  await expect(detail.getByText(latest, { exact: true })).toBeVisible();
  await expect(detail.getByText("自分の追加分", { exact: true })).toBeVisible();
  await expect(input).toHaveValue("");
  await detail.getByRole("button", { name: "保存していた入力を復元", exact: true }).click();
  await expect(input).toHaveValue("自分の追加分");
  await detail.getByRole("button", { name: "根拠を追加", exact: true }).click();
  await expect(detail).toBeHidden();
  expect(fixture.evidenceRequests.map((request) => request.version)).toEqual([1, 2]);
  expect(fixture.evidenceRequests[0].commandKey).not.toBe(fixture.evidenceRequests[1].commandKey);
  expect(fixture.unexpected).toEqual([]);
});

test("根拠追記の応答消失は同一commandで再送し、現在の追加本文を一度だけ表示する", async ({
  page,
}) => {
  const fixture = await mockApplication(page, ["TASK_READ", "PROJECT_READ", "TASK_UPDATE"], [10]);
  fixture.loseNextEvidenceReply();
  const detail = await openEvidenceEditor(page);
  await detail.getByRole("textbox", { name: /^追加の根拠\*?$/ }).fill("一回だけ追加");
  await detail.getByRole("button", { name: "根拠を追加", exact: true }).click();
  await expect(detail.getByText(/保存結果を確認できませんでした/)).toBeVisible();
  await detail.getByRole("button", { name: "根拠を追加", exact: true }).click();
  await expect(detail).toBeHidden();
  expect(fixture.evidenceRequests).toHaveLength(2);
  expect(fixture.evidenceRequests[0]).toEqual(fixture.evidenceRequests[1]);
  expect(fixture.evidenceReceipts.size).toBe(1);
  await page.getByRole("button", { name: "改善課題 WMQ-20261212-009 の詳細", exact: true }).click();
  await expect(
    detail.getByText(ISSUE.evidence + "\n\n一回だけ追加", { exact: true })
  ).toBeVisible();
  expect(fixture.created).toEqual([]);
  expect(fixture.unexpected).toEqual([]);
});

/** 長い選択値でも狭幅の検索欄をCard内へ収め、操作可能な幅を保つ。 */
test("長いProject名でも320/390pxの検索フォームを切り取らない", async ({ page }) => {
  const fixture = await mockApplication(page);
  const name = "長い名前を持つ検索確認用プロジェクト".repeat(3);
  const key = "BROWSER-KEYWORD-LONG-PROJECT";
  await page.route("**/api/v1/projects", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      headers: {
        "Access-Control-Allow-Origin": "http://localhost:8081",
        "Access-Control-Allow-Credentials": "true",
      },
      json: {
        projects: [
          {
            projectId: 1,
            projectKey: key,
            name,
            status: "ACTIVE",
            projectRole: "OWNER",
            updatedAt: NOW,
            version: 0,
          },
        ],
      },
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/improvements");
  await openProject(page, `${name} (${key})`);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const form = page
      .locator("form")
      .filter({ has: page.getByRole("textbox", { name: "キーワード", exact: true }) });
    const geometry = await form.evaluate((element) => {
      const parent = element.parentElement!.getBoundingClientRect();
      return {
        parentRight: parent.right,
        parentLeft: parent.left,
        viewport: document.documentElement.clientWidth,
        controls: [...element.querySelectorAll("input,button")].map((control) => {
          const box = control.getBoundingClientRect();
          return { left: box.left, right: box.right, width: box.width };
        }),
      };
    });
    expect(geometry.controls.length).toBeGreaterThan(5);
    for (const box of geometry.controls) {
      expect(box.right, `viewport=${width}`).toBeLessThanOrEqual(
        Math.min(geometry.parentRight, geometry.viewport)
      );
      expect(box.left).toBeGreaterThanOrEqual(geometry.parentLeft);
      expect(box.width).toBeGreaterThan(20);
    }
    await page.getByRole("textbox", { name: "キーワード", exact: true }).fill("非同期検証");
    await page.getByRole("button", { name: "検索", exact: true }).click();
    await expect(page.getByText("適用中の検索語: 非同期検証", { exact: true })).toBeVisible();
  }
  expect(fixture.unexpected).toEqual([]);
  expect(fixture.created).toEqual([]);
});
