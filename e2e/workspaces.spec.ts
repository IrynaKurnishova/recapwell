import { expect, test } from "@playwright/test";
import { storageStateFor, WORKSPACES } from "./users";

// These tests change data (accept the seed invite, create a workspace).
// Run them on a freshly reset database: `npm run test:e2e:fresh`.
test.describe.configure({ mode: "serial" });
test.use({ storageState: storageStateFor("carol") });

test("Carol accepts the invite to Bluebird Labs", async ({ page }) => {
  await page.goto("/invite/demo-invite-token-bluebird");
  await expect(page.getByRole("heading", { name: `Join ${WORKSPACES.bluebird.name}` })).toBeVisible();
  await page.getByRole("button", { name: `Join ${WORKSPACES.bluebird.name}` }).click();

  await expect(page).toHaveURL(new RegExp(`/app/${WORKSPACES.bluebird.slug}$`));

  // As a member she now sees Bluebird's data.
  await page.goto(`/app/${WORKSPACES.bluebird.slug}/recaps`);
  await expect(page.getByRole("link", { name: /Investor update prep/ })).toBeVisible();
});

test("Carol creates her own workspace and switches between workspaces", async ({ page }) => {
  await page.goto("/app/onboarding");
  await page.getByLabel("Workspace name").fill("Carol Consulting");
  await expect(page.getByLabel("URL")).toHaveValue("carol-consulting");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/app\/carol-consulting/);

  // The switcher lists all three workspaces; pick Acme.
  await page.locator("summary", { hasText: "Carol Consulting" }).click();
  const menu = page.getByRole("list").filter({ hasText: WORKSPACES.acme.name });
  await expect(menu.getByRole("link", { name: /Bluebird Labs/ })).toBeVisible();
  await menu.getByRole("link", { name: /Acme Studio/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/${WORKSPACES.acme.slug}$`));
});
