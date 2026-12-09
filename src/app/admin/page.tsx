import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { isSuperAdmin } from "@/lib/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { TEAM_PRICE_LOOKUP_KEYS } from "@/lib/billing/plans";
import { PLAN_LABELS, type PlanTier } from "@/lib/orgs-shared";
import { estimateCostUsd } from "@/lib/dashboard";
import { currentPeriodStart } from "@/lib/usage";

export const metadata: Metadata = { title: "Super admin · Recapwell", robots: { index: false } };

export default function AdminPage() {
  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold">All workspaces</h1>
        <p className="mt-1 text-sm text-ink-muted">Platform-wide plans, usage and AI cost. Visible to super admins only.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <Overview />
      </Suspense>
    </div>
  );
}

const usd = (n: number, digits = 0) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: digits, minimumFractionDigits: digits });

/** Monthly value of each Team price, read from Stripe by lookup key. */
async function monthlyValueByPriceId(): Promise<Map<string, number> | null> {
  try {
    const prices = await getStripe().prices.list({ lookup_keys: Object.values(TEAM_PRICE_LOOKUP_KEYS), limit: 10 });
    return new Map(
      prices.data.map((p) => {
        const amount = (p.unit_amount ?? 0) / 100;
        const months = p.recurring?.interval === "year" ? 12 * (p.recurring.interval_count ?? 1) : (p.recurring?.interval_count ?? 1);
        return [p.id, amount / months];
      }),
    );
  } catch (err) {
    console.error("[admin] couldn't load Stripe prices", err);
    return null;
  }
}

async function Overview() {
  // 1) Who is asking — with the user's own session.
  if (!(await isSuperAdmin())) notFound();

  // 2) Only now read across tenants with the secret key (bypasses RLS).
  const admin = createAdminClient();
  const period = currentPeriodStart();

  const [orgs, subs, memberships, usage, monthRecaps, totals, limits, users, priceMap] = await Promise.all([
    admin.from("organizations").select("id, name, slug, created_at").order("created_at").limit(500),
    admin.from("subscriptions").select("org_id, plan, status, stripe_price_id, cancel_at_period_end"),
    admin.from("memberships").select("org_id, user_id, role"),
    admin.from("usage_counters").select("org_id, recaps_count").eq("period_start", period),
    admin
      .from("recaps")
      .select("org_id, model, input_tokens, output_tokens")
      .gte("created_at", `${period}T00:00:00Z`)
      .limit(10000),
    admin.from("recaps").select("org_id").limit(10000),
    admin.from("plan_limits").select("plan, monthly_recaps, max_members"),
    admin.from("profiles").select("id, email", { count: "exact" }),
    monthlyValueByPriceId(),
  ]);

  const subBy = new Map((subs.data ?? []).map((s) => [s.org_id, s]));
  const usageBy = new Map((usage.data ?? []).map((u) => [u.org_id, u.recaps_count]));
  const limitBy = new Map((limits.data ?? []).map((l) => [l.plan, l]));
  const emailBy = new Map((users.data ?? []).map((u) => [u.id, u.email]));
  const count = <T extends { org_id: string }>(rows: T[] | null, orgId: string) =>
    (rows ?? []).filter((r) => r.org_id === orgId).length;

  const PAYING = ["active", "trialing", "past_due"];
  const rows = (orgs.data ?? []).map((o) => {
    const sub = subBy.get(o.id);
    const plan = (sub?.plan ?? "free") as PlanTier;
    const owner = (memberships.data ?? []).find((m) => m.org_id === o.id && m.role === "owner");
    const limit = limitBy.get(plan)?.monthly_recaps ?? 0;
    const used = usageBy.get(o.id) ?? 0;
    return {
      ...o,
      plan,
      status: sub?.status ?? "active",
      ending: sub?.cancel_at_period_end ?? false,
      paying: plan === "team" && PAYING.includes(sub?.status ?? ""),
      mrr: plan === "team" && sub?.stripe_price_id ? (priceMap?.get(sub.stripe_price_id) ?? null) : null,
      owner: owner ? (emailBy.get(owner.user_id) ?? "—") : "—",
      members: count(memberships.data, o.id),
      maxMembers: limitBy.get(plan)?.max_members ?? 0,
      used,
      limit,
      total: count(totals.data, o.id),
    };
  });
  rows.sort((a, b) => b.used / Math.max(b.limit, 1) - a.used / Math.max(a.limit, 1));

  const paying = rows.filter((r) => r.paying);
  const mrr = paying.reduce((sum, r) => sum + (r.mrr ?? 0), 0);
  const recapsThisMonth = monthRecaps.data?.length ?? 0;
  const tokens = (monthRecaps.data ?? []).reduce((s, r) => s + (r.input_tokens ?? 0) + (r.output_tokens ?? 0), 0);
  const cost = estimateCostUsd(monthRecaps.data ?? []);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Workspaces" value={String(rows.length)} hint={`${users.count ?? 0} users`} />
        <Stat label="Paying (Team)" value={String(paying.length)} hint={`of ${rows.length}`} />
        <Stat
          label="MRR"
          value={priceMap ? usd(mrr) : "—"}
          hint={priceMap ? "yearly ÷ 12" : "Stripe unavailable"}
        />
        <Stat
          label="Recaps this month"
          value={String(recapsThisMonth)}
          hint={`${tokens.toLocaleString("en-US")} tokens ≈ ${usd(cost.usd, 2)}${cost.unpriced ? "*" : ""}`}
        />
      </div>
      {cost.unpriced > 0 && (
        <p className="-mt-4 text-xs text-ink-muted">* {cost.unpriced} recaps used a model without a known price.</p>
      )}

      <section className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-ink-muted">
              <th className="px-4 py-3 font-medium">Workspace</th>
              <th className="px-4 py-3 font-medium">Owner</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 text-right font-medium">Members</th>
              <th className="px-4 py-3 font-medium">Recaps this month</th>
              <th className="px-4 py-3 text-right font-medium">All recaps</th>
              <th className="px-4 py-3 text-right font-medium">MRR</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const pct = r.limit ? Math.min(100, Math.round((r.used / r.limit) * 100)) : 0;
              return (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.name}</p>
                    <p className="text-xs text-ink-muted">/{r.slug}</p>
                  </td>
                  <td className="max-w-48 truncate px-4 py-3 text-ink-muted">{r.owner}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        r.plan === "team" ? "bg-brand/10 text-brand" : "bg-surface text-ink-muted"
                      }`}
                    >
                      {PLAN_LABELS[r.plan]}
                    </span>
                    {r.status !== "active" && (
                      <span className="ml-1.5 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
                        ⚠ {r.status.replace("_", " ")}
                      </span>
                    )}
                    {r.ending && <span className="ml-1.5 text-xs text-ink-muted">ending</span>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {r.members}
                    <span className="text-ink-muted"> / {r.maxMembers}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface" aria-hidden>
                        <div
                          className={`h-full rounded-full ${pct >= 100 ? "bg-red-500" : "bg-brand"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="tabular-nums">
                        {r.used}
                        <span className="text-ink-muted"> / {r.limit}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.total}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.mrr != null ? usd(r.mrr, 2) : "—"}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <p className="text-xs text-ink-muted">
        Read on the server with the secret key after <code>is_super_admin()</code> returned true for your session. There
        are no super-admin RLS policies: regular users can&apos;t reach this data through the API. Workspace pages stay
        private — open them only via <Link href="/app" className="underline">your own workspaces</Link>.
      </p>
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <p className="text-sm text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}
