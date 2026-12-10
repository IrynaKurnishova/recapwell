import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/orgs";
import { canManageMembers } from "@/lib/orgs-shared";
import { describeAudit } from "@/lib/dashboard";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit log · Recapwell" };

type Props = PageProps<"/app/[orgSlug]/audit-log">;

const PAGE_SIZE = 25;

/** Filter chips → action prefixes in audit_log. */
const CATEGORIES = {
  all: { label: "All", prefixes: [] },
  recaps: { label: "Recaps", prefixes: ["recap"] },
  modules: { label: "Modules & settings", prefixes: ["module", "org"] },
  billing: { label: "Billing", prefixes: ["billing"] },
  members: { label: "Members", prefixes: ["member", "organization"] },
} as const;
type Category = keyof typeof CATEGORIES;

export default function AuditLogPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Audit log</h1>
        <p className="mt-1 text-sm text-ink-muted">Who changed what in this workspace. Newest first.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <Log params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Log({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();

  // RLS lets only owners/admins read audit_log; say so instead of showing an empty list.
  if (!canManageMembers(ctx.org.role)) {
    return (
      <p className="rounded-2xl border border-line bg-white p-6 text-sm text-ink-muted">
        Only owners and admins can see the audit log.
      </p>
    );
  }

  const category: Category = typeof query.type === "string" && query.type in CATEGORIES ? (query.type as Category) : "all";
  const page = Math.max(1, Math.min(1000, Number(query.page) || 1));
  const from = (page - 1) * PAGE_SIZE;

  const supabase = await createClient();
  let request = supabase
    .from("audit_log")
    .select("id, action, meta, created_at, actor_id", { count: "exact" })
    .eq("org_id", ctx.org.id)
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  const prefixes = CATEGORIES[category].prefixes;
  if (prefixes.length) request = request.or(prefixes.map((p) => `action.like.${p}.*`).join(","));
  const { data: rows, count } = await request;

  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_id).filter((id): id is string => !!id))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] };
  const actorOf = (id: string | null) => {
    if (!id) return { name: "Stripe", email: "webhook" };
    const p = actors?.find((a) => a.id === id);
    return { name: p?.full_name || p?.email.split("@")[0] || "Former member", email: p?.email ?? "" };
  };

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const base = `/app/${ctx.org.slug}/audit-log`;
  const href = (c: Category, p = 1) => {
    const qs = new URLSearchParams();
    if (c !== "all") qs.set("type", c);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <>
      <nav aria-label="Filter by type" className="flex flex-wrap gap-2">
        {(Object.keys(CATEGORIES) as Category[]).map((c) => (
          <Link
            key={c}
            href={href(c)}
            aria-current={c === category ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              c === category ? "border-brand bg-brand text-white" : "border-line bg-white text-ink-muted hover:text-ink"
            }`}
          >
            {CATEGORIES[c].label}
          </Link>
        ))}
      </nav>

      {rows && rows.length > 0 ? (
        <section className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-ink-muted">
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">What</th>
                <th className="px-4 py-3 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const actor = actorOf(r.actor_id);
                return (
                  <tr key={r.id} className="border-b border-line align-top last:border-0">
                    <td className="whitespace-nowrap px-4 py-3 text-ink-muted">
                      <time dateTime={r.created_at}>
                        {new Date(r.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                      </time>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{actor.name}</p>
                      <p className="text-xs text-ink-muted">{actor.email}</p>
                    </td>
                    <td className="px-4 py-3">{describeAudit(r.action, (r.meta ?? {}) as Record<string, unknown>)}</td>
                    <td className="px-4 py-3">
                      <code className="rounded bg-surface px-1.5 py-0.5 text-xs text-ink-muted">{r.action}</code>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-sm text-ink-muted">
          No entries{category !== "all" ? " of this type" : ""} yet.
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={href(category, page - 1)} className="btn-secondary">
              ← Newer
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-muted">
            Page {page} of {pages} · {total} entries
          </span>
          {page < pages ? (
            <Link href={href(category, page + 1)} className="btn-secondary">
              Older →
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
