"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import * as z from "zod/v4";
import { getOrgContext } from "@/lib/orgs";
import { createClient } from "@/lib/supabase/server";
import { dbErrorMessage } from "@/lib/db-errors";

export type ItemState = { error?: string; saved?: boolean } | undefined;

const itemPatch = z.object({
  owner: z.string().trim().max(120, "Keep the owner under 120 characters."),
  due: z.union([z.literal(""), z.iso.date("Pick a valid date.")]),
});

/**
 * Action items are changed as the signed-in user. RLS allows it only for members
 * of the workspace AND only when the Action tracker module is enabled for its plan
 * (migration 20261207120000_modules_v2). A refused update returns no rows.
 */
async function updateItem(orgSlug: string, itemId: string, patch: { done?: boolean; owner_name?: string | null; due_date?: string | null }): Promise<ItemState> {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) redirect("/app");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("action_items")
    .update(patch)
    .eq("id", itemId)
    .eq("org_id", ctx.org.id)
    .select("id");
  if (error) return { error: dbErrorMessage(error) };
  if (!data?.length) {
    return { error: "This item can't be changed. The Action tracker may be off for this workspace." };
  }

  refresh();
  return { saved: true };
}

export async function setItemDone(orgSlug: string, itemId: string, _prev: ItemState, formData: FormData) {
  return updateItem(orgSlug, itemId, { done: formData.get("done") === "true" });
}

export async function editItem(orgSlug: string, itemId: string, _prev: ItemState, formData: FormData) {
  const parsed = itemPatch.safeParse({ owner: formData.get("owner") ?? "", due: formData.get("due") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  return updateItem(orgSlug, itemId, {
    owner_name: parsed.data.owner || null,
    due_date: parsed.data.due || null,
  });
}
