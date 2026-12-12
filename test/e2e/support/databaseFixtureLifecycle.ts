import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  BROWSER_REGRESSION_FIXTURES,
  runBrowserRegressionFixture,
  type BrowserRegressionFixture,
} from "./databaseFixture";

const REGISTRY_DIRECTORY_ENVIRONMENT = "E2E_DATABASE_FIXTURE_DIRECTORY";

/** 同時実行する別runと分離した非公開directoryを作り、workerへ準備記録の場所を渡す。DBは触らない。 */
export const initializeBrowserFixtureRegistry = (): void => {
  process.env[REGISTRY_DIRECTORY_ENVIRONMENT] = mkdtempSync(
    join(tmpdir(), "work-management-e2e-fixtures-")
  );
};

/** metadataの許可済みfixtureだけを使い、任意のSQL pathや未指定状態ではDBを操作しない。 */
const resolveBrowserFixture = (metadata: Record<string, unknown>): BrowserRegressionFixture => {
  const fixture = BROWSER_REGRESSION_FIXTURES.find(
    (candidate) => candidate === metadata.databaseFixture
  );
  if (!fixture) throw new Error("実DBのsetup projectに有効なdatabaseFixtureが必要です。");
  return fixture;
};

/**
 * 選択された認証setupのfixtureだけを準備する。
 * 部分失敗やworker終了でもglobal teardownが回収できるよう、SQL実行前に対象を記録する。
 */
export const prepareBrowserFixture = (metadata: Record<string, unknown>): void => {
  const fixture = resolveBrowserFixture(metadata);
  const directory = process.env[REGISTRY_DIRECTORY_ENVIRONMENT];
  if (!directory || !existsSync(directory)) {
    throw new Error("実DBの準備記録が初期化されていません。");
  }
  writeFileSync(join(directory, fixture), "", { mode: 0o600 });
  runBrowserRegressionFixture(fixture, "prepare");
};

/**
 * 今回準備を開始したfixtureだけを逆順で回収する。失敗しても残りを回収し、失敗対象の記録を残す。
 * 未実行のfixtureにはSQLを発行せず、DBを使わないprojectは除外指定なしでもDB非実行になる。
 */
export const cleanupPreparedBrowserFixtures = (): void => {
  const directory = process.env[REGISTRY_DIRECTORY_ENVIRONMENT];
  if (!directory || !existsSync(directory)) return;
  const errors: unknown[] = [];
  for (const fixture of [...BROWSER_REGRESSION_FIXTURES].reverse()) {
    const marker = join(directory, fixture);
    if (!existsSync(marker)) continue;
    try {
      runBrowserRegressionFixture(fixture, "cleanup");
      rmSync(marker);
    } catch (error: unknown) {
      errors.push(error);
    }
  }
  if (errors.length) {
    throw new AggregateError(errors, "一部のE2E fixtureをcleanupできませんでした。");
  }
  rmSync(directory, { recursive: true });
  delete process.env[REGISTRY_DIRECTORY_ENVIRONMENT];
};
