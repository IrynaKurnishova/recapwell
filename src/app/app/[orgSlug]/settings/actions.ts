"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getOrgContext } from "@/lib/orgs";
import { canManageMembers } from "@/lib/orgs-shared";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbErrorMessage } from "@/lib/db-errors";
import { isTone, type ModuleKey } from "@/lib/modules-shared";
import type { Json } from "@/lib/database.types";

export type SettingsState = { error?: string; saved?: boolean } | undefined;

const TOGGLEABLE: ModuleKey[] = ["followup_email", "action_tracker", "export"];

/**
 * Settings are changed as the signed-in user: RLS lets only owners/admins update
 * the workspace name and its modules, and column grants limit what they can touch.
 * The role check here only gives a clearer message; Postgres has the last word.
 */
async function requireManager(orgSlug: string) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) redirect("/app");
  if (!canManageMembers(ctx.org.role)) return { ctx, error: "Only owners and admins can change settings." };
  return { ctx, error: null };
}

async function audit(orgId: string, actorId: string, action: string, meta: { [key: string]: Json }) {
  // audit_log is server-only (no insert grant for users).
  await createAdminClient().from("audit_log").insert({ org_id: orgId, actor_id: actorId, action, meta });
}

export async function renameWorkspace(orgSlug: string, _prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { ctx, error } = await requireManager(orgSlug);
  if (error) return { error };

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) return { error: "Use 2–80 characters." };
  if (name === ctx.org.name) return { saved: true };

  const supabase = await createClient();
  const { data, error: dbError } = await supabase
    .from("organizations")
    .update({ name })
    .eq("id", ctx.org.id)
    .select("id");
  if (dbError) return { error: dbErrorMessage(dbError) };
  if (!data?.length) return { error: "You don't have permission to do that." };

  await audit(ctx.org.id, ctx.userId, "org.renamed", { from: ctx.org.name, to: name });
  refresh();
  return { saved: true };
}

export async function setModuleEnabled(
  orgSlug: string,
  key: ModuleKey,
  _prev: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const enabled = formData.get("enabled") === "true";
  const { ctx, error } = await requireManager(orgSlug);
  if (error) return { error };
  if (!TOGGLEABLE.includes(key)) return { error: "This module can't be switched off." };

  const supabase = await createClient();
  const { data, error: dbError } = await supabase
    .from("org_modules")
    .update({ enabled })
    .eq("org_id", ctx.org.id)
    .eq("module_key", key)
    .select("module_key");
  if (dbError) return { error: dbErrorMessage(dbError) };
  if (!data?.length) return { error: "You don't have permission to do that." };

  await audit(ctx.org.id, ctx.userId, enabled ? "module.enabled" : "module.disabled", { module: key });
  refresh();
  return { saved: true };
}

export async function setFollowupTone(orgSlug: string, _prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const { ctx, error } = await requireManager(orgSlug);
  if (error) return { error };

  const tone = formData.get("tone");
  if (!isTone(tone)) return { error: "Choose a tone." };

  const supabase = await createClient();
  const { data, error: dbError } = await supabase
    .from("org_modules")
    .update({ settings: { tone } })
    .eq("org_id", ctx.org.id)
    .eq("module_key", "followup_email")
    .select("module_key");
  if (dbError) return { error: dbErrorMessage(dbError) };
  if (!data?.length) return { error: "You don't have permission to do that." };

  await audit(ctx.org.id, ctx.userId, "module.settings_changed", { module: "followup_email", tone });
  refresh();
  return { saved: true };
}
