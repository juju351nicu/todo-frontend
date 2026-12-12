import { resetAuthStates } from "./authState";
import { initializeBrowserFixtureRegistry } from "./databaseFixtureLifecycle";

/** 認証fileと今回の準備記録を初期化する。DBの準備は必要なsetup projectだけが実行する。 */
const globalSetup = (): void => {
  resetAuthStates();
  initializeBrowserFixtureRegistry();
};

export default globalSetup;
