import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PlanTier } from "@/lib/orgs-shared";
import { DEFAULT_TONE, isTone, type ModuleKey, type Tone } from "@/lib/modules-shared";

const PLAN_RANK: Record<PlanTier, number> = { free: 0, team: 1 };

export type ModuleInfo = {
  key: ModuleKey;
  name: string;
  description: string;
  minPlan: PlanTier;
  /** Switched on in this workspace's settings. */
  switchedOn: boolean;
  /** The plan includes it. */
  inPlan: boolean;
  /** Usable right now: switched on, in the plan and the subscription is usable (decided in Postgres). */
  active: boolean;
};

/**
 * Modules a workspace can use right now. The rule lives in Postgres
 * (`org_enabled_modules`), so pages, actions and RLS agree.
 */
export const getEnabledModules = cache(async (orgId: string): Promise<Set<ModuleKey>> => {
  const supabase = await createClient();
  const { data } = await supabase.rpc("org_enabled_modules", { p_org: orgId });
  return new Set((data ?? []) as ModuleKey[]);
});

/** All modules with their state in this workspace, for the Settings page. */
export async function getModuleSettings(orgId: string, plan: PlanTier): Promise<{ modules: ModuleInfo[]; tone: Tone }> {
  const supabase = await createClient();
  const [{ data: catalog }, { data: rows }, enabled] = await Promise.all([
    supabase.from("modules").select("key, name, description, min_plan, sort_order").order("sort_order"),
    supabase.from("org_modules").select("module_key, enabled, settings").eq("org_id", orgId),
    getEnabledModules(orgId),
  ]);

  const byKey = new Map((rows ?? []).map((r) => [r.module_key, r]));
  const modules = (catalog ?? []).map((m) => ({
    key: m.key as ModuleKey,
    name: m.name,
    description: m.description,
    minPlan: m.min_plan,
    switchedOn: byKey.get(m.key)?.enabled ?? false,
    inPlan: PLAN_RANK[plan] >= PLAN_RANK[m.min_plan],
    active: enabled.has(m.key as ModuleKey),
  }));

  return { modules, tone: await getFollowupTone(orgId, rows) };
}

/** The workspace's default tone for follow-up emails. */
export async function getFollowupTone(
  orgId: string,
  rows?: { module_key: string; settings: unknown }[] | null,
): Promise<Tone> {
  let settings: unknown;
  if (rows) {
    settings = rows.find((r) => r.module_key === "followup_email")?.settings;
  } else {
    const supabase = await createClient();
    const { data } = await supabase
      .from("org_modules")
      .select("settings")
      .eq("org_id", orgId)
      .eq("module_key", "followup_email")
      .maybeSingle();
    settings = data?.settings;
  }
  const tone = (settings as { tone?: unknown } | null | undefined)?.tone;
  return isTone(tone) ? tone : DEFAULT_TONE;
}
