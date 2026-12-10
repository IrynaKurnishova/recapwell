import { describe, expect, it } from "vitest";
import { isKnownStatus, isTeamPrice, periodEnd, planFromSubscription, scheduledEnd } from "./plans";

const T = 1_798_761_600; // 2027-01-01T00:00:00Z
const sub = (over: Partial<Parameters<typeof planFromSubscription>[0]> = {}, lookup: string | null = "recapwell_team_monthly") => ({
  status: "active",
  items: { data: [{ price: { lookup_key: lookup }, current_period_end: T }] },
  ...over,
});

describe("planFromSubscription", () => {
  it("gives Team for an active Team price", () => {
    expect(planFromSubscription(sub())).toEqual({ plan: "team", status: "active" });
  });

  it("keeps Team while a payment is past due (grace period) and while trialing", () => {
    expect(planFromSubscription(sub({ status: "past_due" }))).toEqual({ plan: "team", status: "past_due" });
    expect(planFromSubscription(sub({ status: "trialing" }))).toEqual({ plan: "team", status: "trialing" });
  });

  it.each(["canceled", "unpaid", "incomplete", "incomplete_expired", "paused"])(
    "falls back to Free (active) when the subscription is %s",
    (status) => {
      expect(planFromSubscription(sub({ status }))).toEqual({ plan: "free", status: "active" });
    },
  );

  it("ignores prices that aren't Recapwell Team prices", () => {
    expect(planFromSubscription(sub({}, "someone_elses_price"))).toEqual({ plan: "free", status: "active" });
    expect(planFromSubscription(sub({}, null))).toEqual({ plan: "free", status: "active" });
  });

  it("accepts the yearly price too", () => {
    expect(planFromSubscription(sub({}, "recapwell_team_yearly")).plan).toBe("team");
  });
});

describe("periodEnd", () => {
  it("reads the period from subscription items (API 2025-03-31+)", () => {
    expect(periodEnd(sub())).toBe("2027-01-01T00:00:00.000Z");
  });

  it("takes the latest item end and returns null without one", () => {
    const two = { status: "active", items: { data: [
      { price: { lookup_key: null }, current_period_end: T },
      { price: { lookup_key: null }, current_period_end: T + 86_400 },
    ] } };
    expect(periodEnd(two)).toBe("2027-01-02T00:00:00.000Z");
    expect(periodEnd({ status: "active", items: { data: [{ price: { lookup_key: null } }] } })).toBeNull();
  });
});

describe("scheduledEnd", () => {
  it("is not ending by default", () => {
    expect(scheduledEnd(sub())).toEqual({ cancels: false, endsAt: null });
  });

  it("uses the period end for cancel_at_period_end", () => {
    expect(scheduledEnd(sub({ cancel_at_period_end: true }))).toEqual({
      cancels: true,
      endsAt: "2027-01-01T00:00:00.000Z",
    });
  });

  it("prefers cancel_at, which the Customer Portal sets in flexible billing mode", () => {
    expect(scheduledEnd(sub({ cancel_at: T + 3600, cancel_at_period_end: false }))).toEqual({
      cancels: true,
      endsAt: "2027-01-01T01:00:00.000Z",
    });
  });
});

describe("small helpers", () => {
  it("recognises Team lookup keys and DB statuses", () => {
    expect(isTeamPrice("recapwell_team_monthly")).toBe(true);
    expect(isTeamPrice(undefined)).toBe(false);
    expect(isKnownStatus("past_due")).toBe(true);
    expect(isKnownStatus("exploded")).toBe(false);
  });
});
