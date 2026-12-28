import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import Stripe from "stripe";
import { storageStateFor, WORKSPACES } from "./users";

/*
 * The full upgrade in the Stripe sandbox: Checkout with the test card 4242 → back to Recapwell →
 * the webhook switches Bluebird Labs to Team. No real money: sandbox key and Stripe's test card only.
 *
 * Opt-in and local only (it needs `npm run stripe:listen` forwarding webhooks to localhost:3000,
 * and it upgrades Bluebird, which other tests expect on Free):
 *   npm run test:e2e:stripe
 * Afterwards the test cancels the sandbox subscription again.
 */
const enabled = process.env.E2E_STRIPE_CHECKOUT === "1" && process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_");
test.skip(!enabled, "Opt-in: run `npm run test:e2e:stripe` with `npm run stripe:listen` running");
test.use({ storageState: storageStateFor("bob") });

const billingPath = `/app/${WORKSPACES.bluebird.slug}/billing`;

/**
 * Fills a field on Stripe's hosted Checkout, wherever it is: the card fields can live in the page
 * or inside Stripe's iframes, and the form differs by country and account settings.
 * Optional fields that never show up are skipped.
 */
async function fillCheckoutField(page: Page, placeholder: RegExp, value: string, { optional = false } = {}) {
  const deadline = Date.now() + (optional ? 2_000 : 20_000);
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      const field = frame.getByPlaceholder(placeholder).first();
      if (await field.isVisible().catch(() => false)) {
        await field.fill(value);
        return;
      }
    }
    await page.waitForTimeout(250);
  }
  if (!optional) throw new Error(`Stripe Checkout field ${placeholder} not found`);
}

/** The submit button ("Pay and subscribe" / "Subscribe"), in the page or one of Stripe's frames. */
async function clickSubscribe(page: Page) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      const button = frame
        .getByTestId("hosted-payment-submit-button")
        .or(frame.getByText(/^(pay and )?subscribe$/i))
        .first();
      if (await button.isVisible().catch(() => false)) {
        await button.click();
        return;
      }
    }
    await page.waitForTimeout(250);
  }
  throw new Error("Stripe Checkout's submit button not found");
}

test("an owner upgrades a Free workspace to Team with Stripe's test card", async ({ page }) => {
  test.setTimeout(120_000);

  await page.goto(billingPath);
  await expect(page.getByText("Current plan").locator("..")).toContainText("Free");
  await page.getByRole("button", { name: "Upgrade monthly" }).click();
  await expect(page).toHaveURL(/^https:\/\/checkout\.stripe\.com\//, { timeout: 20_000 });

  // Stripe's hosted page: pick "Card" if payment methods are shown as an accordion, then the test card.
  const cardTab = page.getByTestId("card-accordion-item-button");
  if (await cardTab.isVisible({ timeout: 3_000 }).catch(() => false)) await cardTab.click();
  await fillCheckoutField(page, /card number|1234 1234/i, "4242 4242 4242 4242");
  await fillCheckoutField(page, /MM \/ YY/i, "12 / 34");
  await fillCheckoutField(page, /security code|CVC/i, "123");
  await fillCheckoutField(page, /first and last name|full name|name on card/i, "Bob Lindqvist", { optional: true });
  await fillCheckoutField(page, /ZIP|postal/i, "10001", { optional: true });

  await clickSubscribe(page);

  // Back in Recapwell. The plan flips when the webhook arrives, so reload until it has.
  await page.waitForURL(new RegExp(`${billingPath}\\?checkout=success`), { timeout: 60_000 });
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("You're on Team now")).toBeVisible({ timeout: 2_000 });
  }, "No webhook yet — is `npm run stripe:listen` running with the same whsec_ as .env.local?").toPass({
    timeout: 45_000,
  });
  await expect(page.getByRole("button", { name: "Manage billing" })).toBeVisible();
});

test.afterAll(async () => {
  if (!enabled) return;
  // Leave the sandbox tidy: cancel the subscription the test created (the webhook moves Bluebird back to Free).
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: org } = await admin.from("organizations").select("id").eq("slug", WORKSPACES.bluebird.slug).single();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("stripe_subscription_id")
    .eq("org_id", org!.id)
    .single();
  if (sub?.stripe_subscription_id) {
    await new Stripe(process.env.STRIPE_SECRET_KEY!).subscriptions.cancel(sub.stripe_subscription_id);
  }
});
