import { expect, test } from "@playwright/test";
import { storageStateFor, WORKSPACES } from "./users";

// Opens a real Stripe Checkout session in the Stripe sandbox (no payment is made).
// Needs STRIPE_SECRET_KEY=sk_test_… in .env.local; skipped otherwise.
test.use({ storageState: storageStateFor("bob") });

test("owner of a Free workspace is sent to Stripe Checkout to upgrade", async ({ page }) => {
  test.skip(!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_"), "No Stripe sandbox key");

  await page.goto(`/app/${WORKSPACES.bluebird.slug}/billing`);
  await page.getByRole("button", { name: "Upgrade monthly" }).click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 20_000 });
  await expect(page.getByText(/test mode|sandbox/i).first()).toBeVisible();
});
