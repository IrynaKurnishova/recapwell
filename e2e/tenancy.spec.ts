import { expect, test } from "@playwright/test";
import { expectNotFound } from "./helpers";
import { storageStateFor, WORKSPACES } from "./users";

// Isolation is enforced by Postgres RLS; these tests check what a user actually sees.
test.describe("tenant isolation", () => {
  test.describe("as Alice (Acme)", () => {
    test.use({ storageState: storageStateFor("alice") });

    test("sees her own workspace's recaps", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.acme.slug}/recaps`);
      await expect(page.getByRole("link", { name: /Website relaunch kickoff/ })).toBeVisible();
      await expect(page.getByRole("link", { name: /Investor update prep/ })).toHaveCount(0);
    });

    test("gets a 404 for a workspace she isn't in", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.bluebird.slug}`);
      await expectNotFound(page);
      await page.goto(`/app/${WORKSPACES.bluebird.slug}/recaps`);
      await expectNotFound(page);
    });
  });

  test.describe("as Bob (Bluebird)", () => {
    test.use({ storageState: storageStateFor("bob") });

    test("sees only Bluebird data", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.bluebird.slug}/recaps`);
      await expect(page.getByRole("link", { name: /Investor update prep/ })).toBeVisible();
      await expect(page.getByRole("link", { name: /Website relaunch kickoff/ })).toHaveCount(0);
    });

    test("gets a 404 for Acme", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.acme.slug}/members`);
      await expectNotFound(page);
    });
  });
});
