import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Daily ping from Vercel Cron (see vercel.json). Free Supabase projects pause after a week
 * without database activity; one tiny read a day keeps the demo online.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { count, error } = await createAdminClient()
    .from("plan_limits")
    .select("plan", { count: "exact", head: true });

  if (error) {
    console.error("[cron] keepalive failed:", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true, plans: count, at: new Date().toISOString() });
}
