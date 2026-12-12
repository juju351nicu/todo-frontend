import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import globalSetup from "../../e2e/support/globalSetup";
import globalTeardown from "../../e2e/support/globalTeardown";
import { runBrowserRegressionFixture } from "../../e2e/support/databaseFixture";
import { removeAuthStates, resetAuthStates } from "../../e2e/support/authState";
import {
  cleanupPreparedBrowserFixtures,
  initializeBrowserFixtureRegistry,
  prepareBrowserFixture,
} from "../../e2e/support/databaseFixtureLifecycle";

vi.mock("../../e2e/support/databaseFixture", async (importOriginal) => ({
  ...(await importOriginal()),
  runBrowserRegressionFixture: vi.fn(() => ""),
}));
vi.mock("../../e2e/support/authState", () => ({
  removeAuthStates: vi.fn(),
  resetAuthStates: vi.fn(),
}));

beforeEach(() => vi.stubEnv("E2E_DATABASE_FIXTURE_DIRECTORY", undefined));
afterEach(() => {
  try {
    runBrowserRegressionFixture.mockReset().mockReturnValue("");
    cleanupPreparedBrowserFixtures();
  } finally {
    vi.unstubAllEnvs();
  }
});

describe("ブラウザ検証のグローバルhook", () => {
  beforeEach(() => vi.clearAllMocks());

  it("開始時は認証fileを初期化し、DB fixtureを選択せず実行しない", () => {
    globalSetup();
    expect(resetAuthStates).toHaveBeenCalledOnce();
    expect(runBrowserRegressionFixture).not.toHaveBeenCalled();
  });

  it("終了時は認証fileを削除し、未実行のDB fixtureを削除しない", () => {
    globalTeardown();
    expect(removeAuthStates).toHaveBeenCalledOnce();
    expect(runBrowserRegressionFixture).not.toHaveBeenCalled();
  });

  it("DB回収が失敗しても認証fileを削除し、失敗対象の記録を残す", () => {
    initializeBrowserFixtureRegistry();
    prepareBrowserFixture({ databaseFixture: "dashboard" });
    runBrowserRegressionFixture.mockImplementation(() => {
      throw new Error("cleanup failure");
    });
    expect(() => globalTeardown()).toThrow(AggregateError);
    expect(removeAuthStates).toHaveBeenCalledOnce();
    expect(existsSync(join(process.env.E2E_DATABASE_FIXTURE_DIRECTORY, "dashboard"))).toBe(true);
  });
});

describe("今回準備したfixtureだけの回収", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initializeBrowserFixtureRegistry();
  });

  it("DB操作前に対象を記録し、選択したfixtureだけを準備・回収する", () => {
    const directory = process.env.E2E_DATABASE_FIXTURE_DIRECTORY;
    runBrowserRegressionFixture.mockImplementation((fixture) => {
      expect(existsSync(join(directory, fixture))).toBe(true);
      return "";
    });
    prepareBrowserFixture({ databaseFixture: "wbs-journey" });
    cleanupPreparedBrowserFixtures();
    expect(runBrowserRegressionFixture.mock.calls).toEqual([
      ["wbs-journey", "prepare"],
      ["wbs-journey", "cleanup"],
    ]);
    expect(existsSync(directory)).toBe(false);
    expect(process.env.E2E_DATABASE_FIXTURE_DIRECTORY).toBeUndefined();
  });

  it.each([undefined, "", "../other", "dashboard/../../other", "unknown"])(
    "不正なfixture %s はDBも準備記録も作らない",
    (databaseFixture) => {
      expect(() => prepareBrowserFixture({ databaseFixture })).toThrow(/有効なdatabaseFixture/);
      expect(runBrowserRegressionFixture).not.toHaveBeenCalled();
    }
  );

  it("初期化されていない場合はSQLより先に拒否する", () => {
    cleanupPreparedBrowserFixtures();
    expect(() => prepareBrowserFixture({ databaseFixture: "dashboard" })).toThrow(/初期化/);
    expect(runBrowserRegressionFixture).not.toHaveBeenCalled();
  });

  it("部分的にprepareが失敗した場合も対象を回収する", () => {
    runBrowserRegressionFixture.mockImplementationOnce(() => {
      throw new Error("partial prepare failure");
    });
    expect(() => prepareBrowserFixture({ databaseFixture: "dashboard" })).toThrow(/partial/);
    cleanupPreparedBrowserFixtures();
    expect(runBrowserRegressionFixture.mock.calls).toEqual([
      ["dashboard", "prepare"],
      ["dashboard", "cleanup"],
    ]);
  });

  it("cleanupの失敗後も残りを回収し、再試行では失敗対象だけを扱う", () => {
    prepareBrowserFixture({ databaseFixture: "dashboard" });
    prepareBrowserFixture({ databaseFixture: "board" });
    runBrowserRegressionFixture.mockClear().mockImplementation((fixture) => {
      if (fixture === "board") throw new Error("board cleanup failure");
      return "";
    });
    expect(() => cleanupPreparedBrowserFixtures()).toThrow(AggregateError);
    expect(runBrowserRegressionFixture.mock.calls).toEqual([
      ["board", "cleanup"],
      ["dashboard", "cleanup"],
    ]);
    const directory = process.env.E2E_DATABASE_FIXTURE_DIRECTORY;
    expect(existsSync(join(directory, "board"))).toBe(true);
    expect(existsSync(join(directory, "dashboard"))).toBe(false);
    runBrowserRegressionFixture.mockReset().mockReturnValue("");
    cleanupPreparedBrowserFixtures();
    expect(runBrowserRegressionFixture.mock.calls).toEqual([["board", "cleanup"]]);
  });

  it("未登録のfileからSQL名を推測しない", () => {
    const directory = process.env.E2E_DATABASE_FIXTURE_DIRECTORY;
    writeFileSync(join(directory, "other"), "");
    cleanupPreparedBrowserFixtures();
    expect(runBrowserRegressionFixture).not.toHaveBeenCalled();
  });

  it("runの初期化は別の準備記録を再利用しない", () => {
    const oldDirectory = process.env.E2E_DATABASE_FIXTURE_DIRECTORY;
    initializeBrowserFixtureRegistry();
    expect(process.env.E2E_DATABASE_FIXTURE_DIRECTORY).not.toBe(oldDirectory);
    rmSync(oldDirectory, { recursive: true });
  });
});
