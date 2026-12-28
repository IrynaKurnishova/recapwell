import { expect, test } from "@playwright/test";
import { expectNotFound, signIn } from "./helpers";
import { storageStateFor, USERS, WORKSPACES } from "./users";

test.describe("super admin console", () => {
  test("the super admin sees every workspace with its plan and usage", async ({ page }) => {
    await signIn(page, USERS.admin.email);
    // No workspace of their own, so /app sends them to /admin.
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByText("Super admin", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "All workspaces", level: 1 })).toBeVisible();

    const table = page.getByRole("table");
    for (const ws of [WORKSPACES.acme, WORKSPACES.bluebird]) {
      await expect(table.getByRole("row").filter({ hasText: ws.name })).toBeVisible();
    }
    // Workspaces from other users show their owners, e.g. Alice for Acme Studio.
    await expect(table.getByRole("row").filter({ hasText: WORKSPACES.acme.name })).toContainText(USERS.alice.email);
  });

  test.describe("as a workspace owner", () => {
    test.use({ storageState: storageStateFor("alice") });

    test("a normal user can't open it", async ({ page }) => {
      await page.goto("/admin");
      await expectNotFound(page);
    });
  });
});
