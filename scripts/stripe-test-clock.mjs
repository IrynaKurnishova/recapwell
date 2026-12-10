// End-to-end check of a failed renewal with Stripe test clocks (sandbox only).
//
//   npm run stripe:test-clock              # run the scenario
//   npm run stripe:test-clock -- --cleanup # delete the clock (and its customer + subscription)
//
// Needs `npm run dev` and `npm run stripe:listen` running, so the webhooks reach the app.
// Scenario: Bluebird Labs gets a Team subscription on a test clock with a working card,
// the card is swapped for one that always declines, the clock jumps 32 days ahead,
// the renewal fails → Stripe marks the subscription past_due → webhook → red banner.
import Stripe from "stripe";

const CLOCK_NAME = "recapwell-failed-renewal";
const ORG_ID = process.env.TEST_CLOCK_ORG_ID ?? "bbbbbbbb-0000-4000-8000-000000000002"; // Bluebird Labs (seed)
const DAY = 24 * 60 * 60;

const key = process.env.STRIPE_SECRET_KEY ?? "";
if (!key.startsWith("sk_test_")) {
  console.error("STRIPE_SECRET_KEY must be a sandbox key (sk_test_…). Check .env.local.");
  process.exit(1);
}
const stripe = new Stripe(key);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (n, text) => console.log(`\n${n}. ${text}`);

async function waitForClock(id) {
  for (let i = 0; i < 60; i++) {
    const clock = await stripe.testHelpers.testClocks.retrieve(id);
    if (clock.status === "ready") return clock;
    if (clock.status === "internal_failure") throw new Error("The test clock failed to advance.");
    await sleep(2000);
  }
  throw new Error("The test clock is still advancing after 2 minutes.");
}

async function cleanup() {
  const clocks = await stripe.testHelpers.testClocks.list({ limit: 100 });
  const ours = clocks.data.filter((c) => c.name === CLOCK_NAME);
  if (!ours.length) return console.log("No Recapwell test clocks to delete.");
  for (const clock of ours) {
    await stripe.testHelpers.testClocks.del(clock.id);
    console.log(`Deleted ${clock.id} (its customer and subscription are deleted with it).`);
  }
  console.log("Stripe sends customer.subscription.deleted → Bluebird goes back to Free in the app.");
}

async function run() {
  const [price] = (await stripe.prices.list({ lookup_keys: ["recapwell_team_monthly"], limit: 1 })).data;
  if (!price) throw new Error("Price recapwell_team_monthly not found. Run `npm run stripe:setup` first.");

  const now = Math.floor(Date.now() / 1000);

  step(1, "Creating a test clock frozen at the current time…");
  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: now, name: CLOCK_NAME });
  console.log(`   ${clock.id}`);

  step(2, "Creating a customer on the clock with a working card (4242)…");
  const customer = await stripe.customers.create({
    name: "Bluebird Labs (test clock)",
    email: "bob+clock@recapwell.test",
    test_clock: clock.id,
    metadata: { org_id: ORG_ID },
  });
  const goodCard = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: goodCard.id } });
  console.log(`   ${customer.id}`);

  step(3, "Subscribing to Team monthly ($29)…");
  const sub = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: price.id }],
    metadata: { org_id: ORG_ID },
  });
  console.log(`   ${sub.id} → ${sub.status}. Bluebird should now be on Team in the app.`);
  await sleep(4000);

  step(4, "Swapping the card for one that always declines (pm_card_chargeCustomerFail)…");
  const badCard = await stripe.paymentMethods.attach("pm_card_chargeCustomerFail", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: badCard.id } });

  step(5, "Advancing the clock 32 days, past the renewal date…");
  await stripe.testHelpers.testClocks.advance(clock.id, { frozen_time: now + 32 * DAY });
  await waitForClock(clock.id);
  console.log("   Clock is ready.");

  step(6, "Waiting for Stripe to try the renewal…");
  let status = sub.status;
  for (let i = 0; i < 20 && status !== "past_due"; i++) {
    await sleep(3000);
    status = (await stripe.subscriptions.retrieve(sub.id)).status;
  }
  console.log(`   Subscription status: ${status}`);

  if (status === "past_due") {
    console.log("\n✅ Renewal failed as planned. In the app (as bob): red past-due banner + notice on Billing.");
  } else {
    console.log("\n⚠️  Not past_due yet. Check the subscription in the Stripe dashboard (Billing → Test clocks).");
  }
  console.log("   Clean up afterwards with: npm run stripe:test-clock -- --cleanup");
}

const main = process.argv.includes("--cleanup") ? cleanup : run;
main().catch((err) => {
  console.error(`\n❌ ${err.message}`);
  process.exit(1);
});
