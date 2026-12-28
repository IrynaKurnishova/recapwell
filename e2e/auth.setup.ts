import { expect, test as setup } from "@playwright/test";
import { signIn } from "./helpers";
import { SAVED_SESSIONS, storageStateFor, USERS } from "./users";

// Sign in once per seed user and save the session, so specs start already logged in.
for (const key of SAVED_SESSIONS) {
  setup(`sign in as ${key}`, async ({ page }) => {
    await signIn(page, USERS[key].email);
    await expect(page).toHaveURL(/\/app\/[a-z0-9-]+$/);
    await page.context().storageState({ path: storageStateFor(key) });
  });
}
