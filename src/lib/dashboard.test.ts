import { describe, expect, it } from "vitest";
import { dailyCounts, describeAudit, estimateCostUsd, niceMax } from "./dashboard";

describe("dailyCounts", () => {
  it("covers every day of the month and counts by UTC day", () => {
    const days = dailyCounts(
      ["2026-12-01T10:00:00Z", "2026-12-07T00:00:00Z", "2026-12-07T23:59:59Z", "2026-11-30T23:00:00Z"],
      new Date("2026-12-07T12:00:00Z"),
    );
    expect(days).toHaveLength(31);
    expect(days[0]).toEqual({ date: "2026-12-01", count: 1 });
    expect(days[6]).toEqual({ date: "2026-12-07", count: 2 });
    expect(days.reduce((s, d) => s + d.count, 0)).toBe(3); // November is outside the month
  });

  it("knows February", () => {
    expect(dailyCounts([], new Date("2027-02-10T00:00:00Z"))).toHaveLength(28);
  });
});

describe("niceMax", () => {
  it("rounds up to an even, readable axis maximum", () => {
    expect([0, 3, 5, 7, 9, 11, 23, 48, 300].map(niceMax)).toEqual([4, 4, 6, 8, 10, 20, 40, 60, 400]);
  });
});

describe("estimateCostUsd", () => {
  it("prices known models and counts the rest as unpriced", () => {
    const result = estimateCostUsd([
      { model: "claude-haiku-5-5", input_tokens: 1_000_000, output_tokens: 1_000_000 },
      { model: "claude-sonnet-5-5", input_tokens: 1000, output_tokens: 0 },
      { model: "mystery-model", input_tokens: 10, output_tokens: 10 },
      { model: null, input_tokens: null, output_tokens: null },
    ]);
    expect(result.usd).toBeCloseTo(0.6 + 0.002, 6);
    expect(result.unpriced).toBe(1);
  });
});

describe("describeAudit", () => {
  it("turns audit actions into text", () => {
    expect(describeAudit("module.enabled", { module: "action_tracker" })).toBe("turned on Action tracker");
    expect(describeAudit("billing.plan_changed", { from: "free", to: "team" })).toBe("changed the plan from free to team");
    expect(describeAudit("org.renamed", { to: "Acme" })).toBe("renamed the workspace to “Acme”");
    expect(describeAudit("something.new", {})).toBe("something new");
  });
});
