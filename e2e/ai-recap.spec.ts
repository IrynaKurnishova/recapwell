import { expect, test, type Page } from "@playwright/test";
import { MOCK_ACTION_ITEM, MOCK_SUMMARY, mockCalls } from "./claude-mock";
import { storageStateFor, WORKSPACES } from "./users";

/*
 * The AI recap flow with the Claude API mocked (e2e/claude-mock.ts): the form, the quota,
 * the zod check on Claude's JSON and the one-time repair round.
 * Alice owns Acme Studio (Team), so the follow-up email module is on.
 */
test.use({ storageState: storageStateFor("alice") });

const NOTES = `Weekly beta sync with Alice, Sam and Priya.
- Decided to ship the beta on Friday.
- Alice sends the release notes to the team.
- Still open: who announces it to customers?`;

const recapsUsed = async (page: Page) =>
  Number(await page.getByRole("progressbar", { name: "Recaps this month" }).getAttribute("aria-valuenow"));

async function submitRecap(page: Page, title: string, marker = "") {
  await page.goto(`/app/${WORKSPACES.acme.slug}/recaps/new`);
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Meeting notes").fill(`${NOTES}\n${marker}`);
  await page.getByRole("button", { name: "Generate recap" }).click();
}

test("notes become a recap with action items and a follow-up email", async ({ page }) => {
  const title = `E2E beta sync ${Date.now()}`;
  await submitRecap(page, title);

  await expect(page).toHaveURL(new RegExp(`/app/${WORKSPACES.acme.slug}/recaps/[0-9a-f-]{36}$`), { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
  await expect(page.getByText(MOCK_SUMMARY)).toBeVisible();
  await expect(page.getByText("Ship the beta on Friday", { exact: true })).toBeVisible();
  await expect(page.getByText(MOCK_ACTION_ITEM, { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Follow-up email" })).toBeVisible();

  expect(await mockCalls(title), "The app didn't call the Claude mock (is ANTHROPIC_BASE_URL set?)").toBe(1);
});

test("a broken JSON answer is repaired with one extra round", async ({ page }) => {
  const title = `E2E repaired ${Date.now()}`;
  await submitRecap(page, title, "[e2e:broken-once]");

  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(MOCK_SUMMARY)).toBeVisible();
  expect(await mockCalls(title)).toBe(2);
});

test("when Claude's answer stays broken the user sees an error and keeps the recap credit", async ({ page }) => {
  await page.goto(`/app/${WORKSPACES.acme.slug}/recaps/new`);
  const before = await recapsUsed(page);

  const title = `E2E broken ${Date.now()}`;
  await submitRecap(page, title, "[e2e:always-broken]");

  await expect(page.getByRole("alert").filter({ hasText: "came back in the wrong format twice" })).toBeVisible({
    timeout: 20_000,
  });
  // The form keeps what was typed, so the user can just try again.
  await expect(page.getByLabel("Title")).toHaveValue(title);
  expect(await mockCalls(title)).toBe(2);

  // The reserved recap is released, so the monthly count is unchanged.
  await page.reload();
  expect(await recapsUsed(page)).toBe(before);
});
