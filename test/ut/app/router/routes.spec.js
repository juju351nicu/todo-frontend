import { describe, expect, it } from "vitest";

import { routes } from "@/app/router/routes";

const findRoute = (name) => routes.find((route) => route.name === name);

describe("Vue routes", () => {
  it("改善課題を認証とTASK_READで保護する", () => {
    const route = findRoute("Improvements");
    expect(route.path).toBe("/improvements");
    expect(route.meta).toMatchObject({ requiresAuth: true, requiredAnyPermissions: ["TASK_READ"] });
  });
  it("AI作業一覧をTASK_READで保護する", () => {
    const route = findRoute("AgentWork");
    expect(route.path).toBe("/agent-work");
    expect(route.meta.requiresAuth).toBe(true);
    expect(route.meta.requiredAnyPermissions).toEqual(["TASK_READ"]);
  });
  it("アカウントとTaskのIDをパス区切り付きで受け取る", () => {
    expect(findRoute("AccountList").path).toBe("/accounts");
    expect(findRoute("AccountDetail").path).toBe("/accounts/detail/:id?");
    expect(findRoute("AccountCancel").path).toBe("/accounts/cancel/:id");
    expect(findRoute("TaskListDetail").path).toBe("/tasks/list/:id");
  });

  it("未ログインで開けるアカウント登録画面は置かず、登録はログイン後のアカウント設定画面（ID なし）で行う", () => {
    // BackendのアカウントAPIはログインと登録のpermissionが必要で、未ログインの登録画面は保存が必ず401になるため。
    expect(routes.some((route) => route.path === "/accounts/register")).toBe(false);
    expect(findRoute("AccountDetail").meta.requiresAuth).toBe(true);
    expect(findRoute("AccountList").meta.requiresAuth).toBe(true);
    expect(findRoute("AccountCancel").meta.requiresAuth).toBe(true);
  });

  it("Basic Dashboardを全認証利用者向けルートとして公開する", () => {
    const dashboard = findRoute("Dashboard");

    expect(dashboard.path).toBe("/dashboard");
    expect(dashboard.meta.requiresAuth).toBe(true);
    expect(dashboard.meta.requiredAnyPermissions).toBeUndefined();
  });

  it("本人の料金・契約画面を全認証利用者向けルートとして公開する", () => {
    const billing = findRoute("Billing");

    expect(billing.path).toBe("/billing");
    expect(billing.meta.requiresAuth).toBe(true);
    expect(billing.meta.requiredAnyPermissions).toBeUndefined();
  });

  it("課金管理画面をBILLING_ADMIN_READで保護する", () => {
    const billingAdministration = findRoute("BillingAdministration");

    expect(billingAdministration.path).toBe("/administration/billing");
    expect(billingAdministration.meta.requiredAnyPermissions).toEqual(["BILLING_ADMIN_READ"]);
  });

  it("Task一覧の画面にBackendと一致するpermissionメタデータを設定する", () => {
    expect(findRoute("TaskList").meta.requiredAnyPermissions).toEqual([
      "TASK_READ_ALL",
      "TASK_READ_OWN",
    ]);
    expect(findRoute("TaskRegister").meta.requiredAnyPermissions).toEqual([
      "TASK_WRITE_ALL",
      "TASK_WRITE_OWN",
    ]);
  });

  it("本人勤怠画面をATTENDANCE_READ_OWNで保護する", () => {
    const route = findRoute("Attendance");

    expect(route.path).toBe("/attendance");
    expect(route.meta.requiredAnyPermissions).toEqual(["ATTENDANCE_READ_OWN"]);
  });

  it("管理者勤怠月画面をATTENDANCE_READ_ALLで保護する", () => {
    const route = findRoute("AttendanceAdministration");

    expect(route.path).toBe("/attendance/administration");
    expect(route.meta.requiredAnyPermissions).toEqual(["ATTENDANCE_READ_ALL"]);
  });

  it("Project一覧・Template・My Tasks・Task検索・Board・WBSをBackendの専用permissionで保護する", () => {
    const projectList = findRoute("ProjectList");
    const projectTemplates = findRoute("ProjectTemplates");
    const myTasks = findRoute("MyTasks");
    const taskSearch = findRoute("TaskSearch");
    const taskBoard = findRoute("TaskBoard");
    const wbs = findRoute("Wbs");

    expect(projectList.path).toBe("/projects");
    expect(projectList.meta.requiredAnyPermissions).toEqual(["PROJECT_READ"]);
    expect(projectTemplates.path).toBe("/project-templates");
    expect(projectTemplates.meta.requiredAnyPermissions).toEqual(["PROJECT_READ"]);
    expect(myTasks.path).toBe("/my-tasks");
    expect(myTasks.meta.requiredAnyPermissions).toEqual(["TASK_READ"]);
    expect(taskSearch.path).toBe("/tasks/search");
    expect(taskSearch.meta.requiredAnyPermissions).toEqual(["TASK_READ"]);
    expect(taskBoard.path).toBe("/projects/:projectId/board");
    expect(taskBoard.meta.requiredAnyPermissions).toEqual(["TASK_READ"]);
    expect(wbs.path).toBe("/projects/:projectId/wbs");
    expect(wbs.meta.requiredAnyPermissions).toEqual(["TASK_READ"]);
  });

  it("アカウント・ロール管理画面をACCOUNT_READで保護する", () => {
    const route = findRoute("AccountAdministration");

    expect(route.path).toBe("/administration/accounts");
    expect(route.meta.requiredAnyPermissions).toEqual(["ACCOUNT_READ"]);
  });

  it("権限変更監査ログ画面を専用permissionで保護する", () => {
    const route = findRoute("AuthorizationAuditList");

    expect(route.path).toBe("/administration/authorization-audit-logs");
    expect(route.meta.requiredAnyPermissions).toEqual(["AUTHORIZATION_AUDIT_READ"]);
  });

  it("お知らせ配信画面を専用permissionで保護する", () => {
    const route = findRoute("NotificationAdministration");

    expect(route.path).toBe("/administration/notifications");
    expect(route.meta.requiredAnyPermissions).toEqual(["NOTIFICATION_ANNOUNCEMENT_CREATE"]);
  });

  it("各画面をルート単位で遅延読み込みする", () => {
    routes.forEach((route) => {
      expect(route.component).toBeTypeOf("function");
    });
  });
});
