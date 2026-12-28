import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";
import { USERS } from "./users";

test.describe("public pages and auth", () => {
  test("landing shows the product, example recap and pricing", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Clear recap");
    await expect(page.getByRole("region", { name: "Example recap" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Simple pricing per workspace" })).toBeVisible();
    await expect(page.getByText("$29", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Try the live demo" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("protected pages redirect to sign-in and come back after login", async ({ page }) => {
    await page.goto("/app/acme-studio/recaps");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Facme-studio%2Frecaps/);

    await expect(page.getByLabel("Email")).toHaveCount(1); // see signIn() in helpers.ts
    await page.getByLabel("Email").fill(USERS.alice.email);
    await page.getByLabel("Password").fill("password123");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/acme-studio\/recaps$/);
    await expect(page.getByRole("heading", { name: "Recaps", level: 1 })).toBeVisible();
  });

  test("wrong password shows an error and keeps the user out", async ({ page }) => {
    await signIn(page, USERS.alice.email, "not-the-password");
    // Next.js adds its own empty route announcer with role="alert", so pick ours by its text.
    await expect(page.getByRole("alert").filter({ hasText: /invalid/i })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  // Uses the super admin, so signing out (which ends all of a user's sessions)
  // doesn't invalidate the saved sessions of Alice, Bob and Carol.
  test("sign out ends the session", async ({ page }) => {
    await signIn(page, USERS.admin.email);
    await expect(page).toHaveURL(/\/admin$/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);
  });
});
