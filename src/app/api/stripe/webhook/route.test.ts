import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The webhook handler with a real Stripe signature check (stripe-node signs the
 * test payloads) and fakes for the database and the subscription sync.
 */
const SECRET = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");

const db = vi.hoisted(() => ({
  seen: new Set<string>(),
  deleted: [] as string[],
  failInsert: false,
}));
const syncSubscription = vi.hoisted(() => vi.fn());

vi.mock("@/lib/env", () => ({ env: { stripeWebhookSecret: () => SECRET } }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => stripe }));
vi.mock("@/lib/billing/sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/sync")>()),
  syncSubscription,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      // upsert(..., { ignoreDuplicates: true }).select() returns only newly inserted rows.
      upsert: (row: { event_id: string }) => ({
        select: async () => {
          if (db.failInsert) return { data: null, error: { message: "db down" } };
          if (db.seen.has(row.event_id)) return { data: [], error: null };
          db.seen.add(row.event_id);
          return { data: [{ event_id: row.event_id }], error: null };
        },
      }),
      delete: () => ({
        eq: async (_col: string, id: string) => {
          db.seen.delete(id);
          db.deleted.push(id);
          return { error: null };
        },
      }),
    }),
  }),
}));

const { POST } = await import("./route");

function event(id: string, type: string, object: Record<string, unknown>) {
  return JSON.stringify({ id, object: "event", type, data: { object } });
}

function signedRequest(payload: string, secret = SECRET) {
  const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return new Request("http://localhost/api/stripe/webhook", {
    method: "POST",
    headers: { "stripe-signature": header },
    body: payload,
  });
}

const subUpdated = (id = "evt_1") => event(id, "customer.subscription.updated", { id: "sub_123", object: "subscription" });

beforeEach(() => {
  db.seen.clear();
  db.deleted = [];
  db.failInsert = false;
  syncSubscription.mockReset();
});

describe("POST /api/stripe/webhook", () => {
  it("rejects requests without a signature", async () => {
    const res = await POST(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: subUpdated() }));
    expect(res.status).toBe(400);
  });

  it("rejects a payload signed with another secret", async () => {
    const res = await POST(signedRequest(subUpdated(), "whsec_someone_else"));
    expect(res.status).toBe(400);
    expect(syncSubscription).not.toHaveBeenCalled();
  });

  it("syncs the subscription for a valid event", async () => {
    const res = await POST(signedRequest(subUpdated()));
    expect(res.status).toBe(200);
    expect(syncSubscription).toHaveBeenCalledWith("sub_123");
  });

  it("finds the subscription on invoice events", async () => {
    const payload = event("evt_inv", "invoice.payment_failed", {
      object: "invoice",
      parent: { subscription_details: { subscription: "sub_456" } },
    });
    await POST(signedRequest(payload));
    expect(syncSubscription).toHaveBeenCalledWith("sub_456");
  });

  it("acknowledges a duplicate delivery without syncing again", async () => {
    await POST(signedRequest(subUpdated("evt_dup")));
    const res = await POST(signedRequest(subUpdated("evt_dup")));
    expect(await res.json()).toEqual({ received: true, duplicate: true });
    expect(syncSubscription).toHaveBeenCalledTimes(1);
  });

  it("ignores event types it doesn't handle", async () => {
    const res = await POST(signedRequest(event("evt_x", "customer.created", { id: "cus_1", object: "customer" })));
    expect(await res.json()).toEqual({ received: true, ignored: "customer.created" });
    expect(syncSubscription).not.toHaveBeenCalled();
  });

  it("forgets the event and returns 500 when the sync fails, so Stripe retries", async () => {
    syncSubscription.mockRejectedValueOnce(new Error("Stripe API down"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await POST(signedRequest(subUpdated("evt_retry")));
    expect(res.status).toBe(500);
    expect(db.deleted).toEqual(["evt_retry"]);

    // Stripe's retry is processed normally.
    const retry = await POST(signedRequest(subUpdated("evt_retry")));
    expect(retry.status).toBe(200);
    expect(syncSubscription).toHaveBeenCalledTimes(2);
  });

  it("returns 500 when the event can't be recorded", async () => {
    db.failInsert = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await POST(signedRequest(subUpdated()));
    expect(res.status).toBe(500);
    expect(syncSubscription).not.toHaveBeenCalled();
  });
});
