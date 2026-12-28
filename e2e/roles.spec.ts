import { expect, test } from "@playwright/test";
import { storageStateFor, USERS, WORKSPACES } from "./users";

const members = `/app/${WORKSPACES.acme.slug}/members`;
const billing = `/app/${WORKSPACES.acme.slug}/billing`;

test.describe("roles in Acme Studio", () => {
  test.describe("owner (Alice)", () => {
    test.use({ storageState: storageStateFor("alice") });

    test("can invite people and change roles", async ({ page }) => {
      await page.goto(members);
      await expect(page.getByText("Your role:")).toContainText("Owner");
      await expect(page.getByRole("heading", { name: "Invite people" })).toBeVisible();
      await expect(page.getByRole("combobox", { name: `Role for ${USERS.carol.name}` })).toBeVisible();
    });

    test("sees billing actions", async ({ page }) => {
      await page.goto(billing);
      await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();
    });
  });

  test.describe("member (Carol)", () => {
    test.use({ storageState: storageStateFor("carol") });

    test("sees the team but can't manage it", async ({ page }) => {
      await page.goto(members);
      await expect(page.getByText("Your role:")).toContainText("Member");
      await expect(page.getByText(USERS.alice.name).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Invite people" })).toHaveCount(0);
      await expect(page.getByRole("combobox", { name: /^Role for/ })).toHaveCount(0);
    });

    test("has no billing actions", async ({ page }) => {
      await page.goto(billing);
      await expect(page.getByText("Only owners and admins can change billing.")).toBeVisible();
      await expect(page.getByRole("button", { name: "Manage billing" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Cancel subscription" })).toHaveCount(0);
    });
  });
});
