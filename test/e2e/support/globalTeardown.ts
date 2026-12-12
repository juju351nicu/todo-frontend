import { removeAuthStates } from "./authState";
import { cleanupPreparedBrowserFixtures } from "./databaseFixtureLifecycle";

/** 成否にかかわらず、今回準備を開始した専用fixtureとSession Cookieを回収する。 */
const globalTeardown = (): void => {
  try {
    cleanupPreparedBrowserFixtures();
  } finally {
    removeAuthStates();
  }
};

export default globalTeardown;
