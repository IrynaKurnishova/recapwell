import { expect, type Page } from "@playwright/test";
import { SEED_PASSWORD } from "./users";

export async function signIn(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto("/login");
  // The login form sits in a <Suspense> boundary: while the page streams, the DOM briefly
  // holds both the fallback form and the real one. Wait until only the real one is left.
  await expect(page.getByLabel("Email")).toHaveCount(1);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

export async function expectNotFound(page: Page) {
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
}
