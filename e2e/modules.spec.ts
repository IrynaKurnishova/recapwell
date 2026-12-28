import { expect, test } from "@playwright/test";
import { storageStateFor, WORKSPACES } from "./users";

test.describe("action tracker module", () => {
  test.describe("Team workspace (Acme)", () => {
    test.use({ storageState: storageStateFor("alice") });

    test("an action item can be ticked off and re-opened", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.acme.slug}/action-items`);
      const item = "Draft the new sitemap";

      await page.getByRole("checkbox", { name: `Mark as done: ${item}` }).click();
      await expect(page.getByRole("checkbox", { name: `Mark as done: ${item}` })).toHaveCount(0);

      // Done items are hidden by default; show them and put the item back.
      await page.getByLabel("Show done").check();
      await page.getByRole("button", { name: "Filter" }).click();
      await page.getByRole("checkbox", { name: `Re-open: ${item}` }).click();
      await expect(page.getByRole("checkbox", { name: `Mark as done: ${item}` })).toBeVisible();
    });
  });

  test.describe("Free workspace (Bluebird)", () => {
    test.use({ storageState: storageStateFor("bob") });

    test("explains that the tracker is a Team feature", async ({ page }) => {
      await page.goto(`/app/${WORKSPACES.bluebird.slug}/action-items`);
      await expect(page.getByText("The Action tracker is off")).toBeVisible();
    });
  });
});
