import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ActionItemRow } from "@/components/ActionItemRow";
import { getOrgContext } from "@/lib/orgs";
import { canManageMembers } from "@/lib/orgs-shared";
import { getEnabledModules } from "@/lib/modules";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Action items · Recapwell" };

type Props = PageProps<"/app/[orgSlug]/action-items">;

export default function ActionItemsPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Action items</h1>
        <p className="mt-1 text-sm text-ink-muted">Everything your recaps assigned, in one list.</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-white" />}>
        <Items params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function likeEscape(value: string) {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function Items({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();

  const owner = typeof query.owner === "string" ? query.owner.trim().slice(0, 120) : "";
  const showDone = query.show === "all";

  const supabase = await createClient();
  let request = supabase
    .from("action_items")
    .select("id, text, owner_name, due_date, done, recaps (id, title)")
    .eq("org_id", ctx.org.id)
    .order("done")
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(200);
  if (!showDone) request = request.eq("done", false);
  if (owner) request = request.ilike("owner_name", `%${likeEscape(owner)}%`);

  const [{ data: items }, modules] = await Promise.all([request, getEnabledModules(ctx.org.id)]);
  const tracker = modules.has("action_tracker");
  const base = `/app/${ctx.org.slug}/action-items`;

  return (
    <>
      {!tracker && (
        <div className="rounded-2xl border border-line bg-white p-5 text-sm">
          <p className="font-medium">The Action tracker is off</p>
          <p className="mt-1 text-ink-muted">
            You can see the items, but ticking them off and changing owners or dates needs the Action tracker
            {ctx.plan === "free" ? " (Team plan)." : ". An owner or admin can turn it on in Settings."}
          </p>
          {canManageMembers(ctx.org.role) && (
            <Link
              href={`/app/${ctx.org.slug}/${ctx.plan === "free" ? "billing" : "settings"}`}
              className="mt-2 inline-block font-medium text-brand"
            >
              {ctx.plan === "free" ? "Upgrade to Team" : "Open Settings"}
            </Link>
          )}
        </div>
      )}

      <form className="flex flex-wrap items-end gap-3" action={base}>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Owner</span>
          <input name="owner" defaultValue={owner} placeholder="Anyone" className="input w-48" />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" name="show" value="all" defaultChecked={showDone} />
          Show done
        </label>
        <button type="submit" className="btn-secondary">
          Filter
        </button>
        {(owner || showDone) && (
          <Link href={base} className="pb-2 text-sm text-ink-muted hover:text-ink">
            Reset
          </Link>
        )}
      </form>

      {items && items.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white p-5">
          {items.map(({ recaps, ...item }) => (
            <ActionItemRow
              key={item.id}
              slug={ctx.org.slug}
              item={item}
              editable={tracker}
              recap={recaps ? { id: recaps.id, title: recaps.title } : undefined}
            />
          ))}
        </ul>
      ) : (
        <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-sm text-ink-muted">
          {owner ? `No ${showDone ? "" : "open "}items for “${owner}”.` : "No open action items. Nice."}
        </div>
      )}
    </>
  );
}
