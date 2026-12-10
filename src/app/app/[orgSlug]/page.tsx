import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DailyBarChart } from "@/components/DailyBarChart";
import { getOrgContext } from "@/lib/orgs";
import { canManageMembers, PLAN_LABELS } from "@/lib/orgs-shared";
import { readStoredOutput } from "@/lib/ai/recap-schema";
import { dailyCounts, describeAudit } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";
import { currentPeriodStart } from "@/lib/usage";

export default function OrgOverviewPage({ params }: PageProps<"/app/[orgSlug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview params={params} />
    </Suspense>
  );
}

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function shortDate(date: string) {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

async function Overview({ params }: Pick<PageProps<"/app/[orgSlug]">, "params">) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();

  const supabase = await createClient();
  const period = currentPeriodStart();
  const today = new Date().toISOString().slice(0, 10);
  const weekAhead = addDays(today, 7);
  const canSeeActivity = canManageMembers(ctx.org.role);

  const [recent, monthRecaps, usage, openItems, overdue, dueSoon, members, activity] = await Promise.all([
    supabase
      .from("recaps")
      .select("id, title, created_at, output")
      .eq("org_id", ctx.org.id)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("recaps")
      .select("created_at")
      .eq("org_id", ctx.org.id)
      .gte("created_at", `${period}T00:00:00Z`)
      .limit(1000),
    supabase
      .from("usage_counters")
      .select("recaps_count")
      .eq("org_id", ctx.org.id)
      .eq("period_start", period)
      .maybeSingle(),
    supabase
      .from("action_items")
      .select("id", { count: "exact", head: true })
      .eq("org_id", ctx.org.id)
      .eq("done", false),
    supabase
      .from("action_items")
      .select("id", { count: "exact", head: true })
      .eq("org_id", ctx.org.id)
      .eq("done", false)
      .lt("due_date", today),
    supabase
      .from("action_items")
      .select("id, text, owner_name, due_date, recap_id")
      .eq("org_id", ctx.org.id)
      .eq("done", false)
      .lte("due_date", weekAhead)
      .order("due_date")
      .limit(6),
    supabase.from("memberships").select("user_id", { count: "exact", head: true }).eq("org_id", ctx.org.id),
    // RLS returns audit rows only to owners/admins; members simply get none.
    canSeeActivity
      ? supabase
          .from("audit_log")
          .select("id, action, meta, created_at, actor_id")
          .eq("org_id", ctx.org.id)
          .order("created_at", { ascending: false })
          .limit(8)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  // Names for the activity feed (profiles of people sharing a workspace are readable).
  const actorIds = [...new Set((activity.data ?? []).map((a) => a.actor_id).filter((id): id is string => !!id))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] };
  const nameOf = (id: string | null) => {
    if (!id) return "Stripe";
    const p = actors?.find((a) => a.id === id);
    return p?.full_name || p?.email.split("@")[0] || "Someone";
  };

  const used = usage.data?.recaps_count ?? 0;
  const overdueCount = overdue.count ?? 0;
  const days = dailyCounts((monthRecaps.data ?? []).map((r) => r.created_at));
  const monthName = new Date().toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{ctx.org.name}</h1>
          <p className="mt-1 text-sm text-ink-muted">{PLAN_LABELS[ctx.plan]} plan</p>
        </div>
        <Link href={`/app/${ctx.org.slug}/recaps/new`} className="btn-primary">
          New recap
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Recaps this month" value={String(used)} hint={`of ${ctx.monthlyRecaps}`} />
        <Stat
          label="Open action items"
          value={String(openItems.count ?? 0)}
          href={`/app/${ctx.org.slug}/action-items`}
        />
        <Stat
          label="Overdue"
          value={String(overdueCount)}
          tone={overdueCount > 0 ? "alert" : undefined}
          hint={overdueCount > 0 ? "past due date" : "nothing late"}
        />
        <Stat
          label="Members"
          value={String(members.count ?? 0)}
          hint={`of ${ctx.maxMembers}`}
          href={`/app/${ctx.org.slug}/members`}
        />
      </div>

      <section className="rounded-2xl border border-line bg-white p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Recaps per day · {monthName}</h2>
          <p className="text-sm text-ink-muted">
            {used} of {ctx.monthlyRecaps} used
          </p>
        </div>
        <DailyBarChart data={days} today={today} />
      </section>

      <div className={`grid gap-6 ${canSeeActivity ? "lg:grid-cols-2" : ""}`}>
        <section className="rounded-2xl border border-line bg-white p-5">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">Due soon</h2>
            <Link href={`/app/${ctx.org.slug}/action-items`} className="text-sm font-medium text-brand">
              All action items
            </Link>
          </div>
          {dueSoon.data && dueSoon.data.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line">
              {dueSoon.data.map((item) => {
                const late = !!item.due_date && item.due_date < today;
                return (
                  <li key={item.id} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <Link
                      href={`/app/${ctx.org.slug}/recaps/${item.recap_id}`}
                      className="min-w-0 truncate text-sm hover:underline"
                    >
                      {item.text}
                    </Link>
                    <span className={`shrink-0 text-xs ${late ? "font-medium text-red-600" : "text-ink-muted"}`}>
                      {item.owner_name ?? "No owner"} · {late ? "overdue " : ""}
                      {item.due_date && shortDate(item.due_date)}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">Nothing due in the next 7 days.</p>
          )}
        </section>

        {canSeeActivity && (
          <section className="rounded-2xl border border-line bg-white p-5">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Recent activity</h2>
              <Link href={`/app/${ctx.org.slug}/audit-log`} className="text-sm font-medium text-brand">
                View all
              </Link>
            </div>
            {activity.data && activity.data.length > 0 ? (
              <ul className="flex flex-col gap-2.5">
                {activity.data.map((a) => (
                  <li key={a.id} className="flex items-baseline justify-between gap-3 text-sm">
                    <p className="min-w-0">
                      <span className="font-medium">{nameOf(a.actor_id)}</span>{" "}
                      <span className="text-ink-muted">
                        {describeAudit(a.action, (a.meta ?? {}) as Record<string, unknown>)}
                      </span>
                    </p>
                    <time className="shrink-0 text-xs text-ink-muted" dateTime={a.created_at}>
                      {shortDate(a.created_at)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">No activity yet.</p>
            )}
          </section>
        )}
      </div>

      <section>
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold">Recent recaps</h2>
          <Link href={`/app/${ctx.org.slug}/recaps`} className="text-sm font-medium text-brand">
            All recaps
          </Link>
        </div>
        {recent.data && recent.data.length > 0 ? (
          <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-white">
            {recent.data.map((recap) => (
              <li key={recap.id}>
                <Link
                  href={`/app/${ctx.org.slug}/recaps/${recap.id}`}
                  className="block px-5 py-4 transition hover:bg-surface"
                >
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="font-medium">{recap.title}</p>
                    <time className="shrink-0 text-xs text-ink-muted" dateTime={recap.created_at}>
                      {shortDate(recap.created_at)}
                    </time>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{readStoredOutput(recap.output).summary}</p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-line bg-white p-10 text-center">
            <p className="font-medium">No recaps yet</p>
            <p className="mt-1 text-sm text-ink-muted">Paste meeting notes and Claude turns them into a recap.</p>
            <Link href={`/app/${ctx.org.slug}/recaps/new`} className="btn-primary mt-4 inline-flex">
              New recap
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  href,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
  tone?: "alert";
}) {
  const body = (
    <>
      <p className="text-sm text-ink-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "alert" ? "text-red-600" : ""}`}>
        {tone === "alert" && <span aria-hidden>⚠ </span>}
        {value}
        {hint && <span className="ml-1.5 text-sm font-normal text-ink-muted">{hint}</span>}
      </p>
    </>
  );
  const cls = "rounded-2xl border border-line bg-white p-5";
  return href ? (
    <Link href={href} className={`${cls} transition hover:border-brand/40`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <div className="h-8 w-48 animate-pulse rounded bg-line" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-white" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-white" />
    </div>
  );
}
