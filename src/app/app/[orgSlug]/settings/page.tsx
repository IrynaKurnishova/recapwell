import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getOrgContext } from "@/lib/orgs";
import { canManageMembers, PLAN_LABELS } from "@/lib/orgs-shared";
import { getModuleSettings } from "@/lib/modules";
import { TONES } from "@/lib/modules-shared";
import { ModuleSwitch, RenameForm, ToneForm } from "./SettingsForms";

export const metadata: Metadata = { title: "Settings · Recapwell" };

type Props = PageProps<"/app/[orgSlug]/settings">;

export default function SettingsPage({ params }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-white" />}>
        <Settings params={params} />
      </Suspense>
    </div>
  );
}

async function Settings({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) notFound();

  const canManage = canManageMembers(ctx.org.role);
  const { modules, tone } = await getModuleSettings(ctx.org.id, ctx.plan);
  const emailModule = modules.find((m) => m.key === "followup_email");

  return (
    <>
      {!canManage && (
        <p className="rounded-lg bg-surface px-4 py-3 text-sm text-ink-muted">
          Only owners and admins can change these settings.
        </p>
      )}

      <section className="rounded-2xl border border-line bg-white p-6">
        <h2 className="font-semibold">Workspace</h2>
        <div className="mt-4">
          {canManage ? (
            <RenameForm slug={ctx.org.slug} name={ctx.org.name} />
          ) : (
            <p className="text-sm">
              <span className="text-ink-muted">Name:</span> {ctx.org.name}
            </p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Modules</h2>
          <p className="text-sm text-ink-muted">{PLAN_LABELS[ctx.plan]} plan</p>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Switch features on or off for everyone in this workspace. Access is checked on the server and in the
          database, not only here.
        </p>

        <ul className="mt-4 divide-y divide-line">
          {modules.map((m) => (
            <li key={m.key} className="flex items-start justify-between gap-6 py-4">
              <div>
                <p className="flex items-center gap-2 font-medium">
                  {m.name}
                  {!m.inPlan && (
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-ink-muted">
                      {PLAN_LABELS[m.minPlan]}
                    </span>
                  )}
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">{m.description}</p>
                {!m.inPlan && canManage && (
                  <Link href={`/app/${ctx.org.slug}/billing`} className="mt-1 inline-block text-sm font-medium text-brand">
                    Upgrade to use it
                  </Link>
                )}
              </div>
              {m.key === "summary" ? (
                <span className="text-sm text-ink-muted">Always on</span>
              ) : canManage && m.inPlan ? (
                <ModuleSwitch slug={ctx.org.slug} moduleKey={m.key} name={m.name} on={m.switchedOn} />
              ) : (
                <span className="text-sm text-ink-muted">{m.active ? "On" : "Off"}</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {emailModule?.active && (
        <section className="rounded-2xl border border-line bg-white p-6">
          <h2 className="font-semibold">Follow-up email</h2>
          <div className="mt-4">
            {canManage ? (
              <ToneForm slug={ctx.org.slug} tone={tone} />
            ) : (
              <p className="text-sm">
                <span className="text-ink-muted">Default tone:</span> {TONES.find((t) => t.value === tone)?.label}
              </p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
