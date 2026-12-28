import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation files.
    // Stripe webhooks, Vercel Cron and the MCP endpoint (bearer tokens + its OAuth metadata)
    // don't use the session cookie, so skip them too.
    "/((?!_next/static|_next/image|api/stripe|api/cron|api/mcp|\\.well-known|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
