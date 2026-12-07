import { NextResponse } from "next/server";
import { getOrgContext } from "@/lib/orgs";
import { getEnabledModules } from "@/lib/modules";
import { readStoredOutput } from "@/lib/ai/recap-schema";
import { fileSlug, recapToMarkdown } from "@/lib/recap-markdown";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /app/<slug>/recaps/<id>/export → Markdown download. Needs the Export module. */
export async function GET(_req: Request, ctx: RouteContext<"/app/[orgSlug]/recaps/[recapId]/export">) {
  const { orgSlug, recapId } = await ctx.params;
  if (!UUID.test(recapId)) return new NextResponse("Not found", { status: 404 });

  // Same 404 for "not a member" and "no such workspace" (as on the pages).
  const org = await getOrgContext(orgSlug);
  if (!org) return new NextResponse("Not found", { status: 404 });

  const modules = await getEnabledModules(org.org.id);
  if (!modules.has("export")) {
    return new NextResponse("Export is not enabled for this workspace.", { status: 403 });
  }

  const supabase = await createClient();
  const { data: recap } = await supabase
    .from("recaps")
    .select("title, created_at, output, action_items (text, owner_name, due_date, done, created_at)")
    .eq("id", recapId)
    .eq("org_id", org.org.id)
    .order("created_at", { referencedTable: "action_items" })
    .maybeSingle();
  if (!recap) return new NextResponse("Not found", { status: 404 });

  const markdown = recapToMarkdown({
    title: recap.title,
    createdAt: recap.created_at,
    workspace: org.org.name,
    output: readStoredOutput(recap.output),
    items: recap.action_items,
  });

  return new NextResponse(markdown, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileSlug(recap.title)}.md"`,
      "Cache-Control": "private, no-store",
    },
  });
}
