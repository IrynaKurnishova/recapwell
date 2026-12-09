/** Pure helpers for dashboards (no Next.js / Supabase imports, easy to unit-test). */

export type DayCount = { date: string; count: number };

/** Every day of the month that contains `today` (UTC), with how many timestamps fall on it. */
export function dailyCounts(timestamps: string[], today = new Date()): DayCount[] {
  const year = today.getUTCFullYear();
  const month = today.getUTCMonth();
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const counts = new Map<string, number>();
  for (const ts of timestamps) {
    const day = new Date(ts).toISOString().slice(0, 10);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  return Array.from({ length: days }, (_, i) => {
    const date = new Date(Date.UTC(year, month, i + 1)).toISOString().slice(0, 10);
    return { date, count: counts.get(date) ?? 0 };
  });
}

/** A clean, even axis maximum (4, 6, 8, 10, 20, 40…) at or above `value`, so the mid tick is a whole number. */
export function niceMax(value: number) {
  if (value <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 4, 6, 8, 10]) {
    if (step * pow >= value) return step * pow;
  }
  return 10 * pow;
}

/** "2026-12-07" → "Mon 7 Dec" */
export function dayLabel(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** Cost estimate per million tokens (USD, list prices, standard tier). Unknown models → null. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
};

export function estimateCostUsd(rows: { model: string | null; input_tokens: number | null; output_tokens: number | null }[]) {
  let usd = 0;
  let unpriced = 0;
  for (const r of rows) {
    const price = r.model ? PRICES[r.model] : undefined;
    if (!price) {
      if (r.input_tokens || r.output_tokens) unpriced++;
      continue;
    }
    usd += ((r.input_tokens ?? 0) * price.input + (r.output_tokens ?? 0) * price.output) / 1_000_000;
  }
  return { usd, unpriced };
}

/** Human text for an audit_log action. */
export function describeAudit(action: string, meta: Record<string, unknown>): string {
  const str = (key: string) => (typeof meta[key] === "string" ? (meta[key] as string) : "");
  const moduleName = (key: string) =>
    ({ followup_email: "Follow-up email", action_tracker: "Action tracker", export: "Export", summary: "Summary" })[
      key
    ] ?? key;

  switch (action) {
    case "recap.created":
      return "created a recap";
    case "module.enabled":
      return `turned on ${moduleName(str("module"))}`;
    case "module.disabled":
      return `turned off ${moduleName(str("module"))}`;
    case "module.settings_changed":
      return str("tone") ? `set the follow-up tone to ${str("tone")}` : "changed module settings";
    case "org.renamed":
      return `renamed the workspace to “${str("to")}”`;
    case "organization.created":
      return "created the workspace";
    case "billing.plan_changed":
      return `changed the plan from ${str("from") || "?"} to ${str("to") || "?"}`;
    case "billing.cancel_scheduled":
      return "scheduled the subscription to end";
    case "billing.resumed":
      return "kept the subscription";
    case "member.joined":
      return `joined as ${str("role") || "member"}`;
    case "member.role_changed":
      return `changed a member's role to ${str("role") || str("to") || "a new role"}`;
    case "member.removed":
      return "removed a member";
    case "member.left":
      return "left the workspace";
    default:
      return action.replace(/[._]/g, " ");
  }
}
