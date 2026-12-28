import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { env } from "@/lib/env";

export type McpCaller = {
  /** Supabase client that sends the caller's token, so every query runs under RLS as that user. */
  client: SupabaseClient<Database>;
  userId: string;
  email: string;
  /** OAuth client (e.g. Claude) the token was issued to. */
  clientId: string;
};

/**
 * Checks a bearer token issued by Supabase's OAuth 2.1 server.
 * getClaims() verifies the signature (against the project's JWKS for asymmetric keys,
 * or with the Auth server for legacy HS256) and the expiry.
 * Only OAuth tokens are accepted (they carry `client_id`), not web-session tokens.
 */
export async function verifyMcpToken(token: string): Promise<McpCaller | null> {
  const client = createClient<Database>(env.supabaseUrl(), env.supabaseKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await client.auth.getClaims(token);
  const claims = data?.claims;
  if (error || !claims) return null;

  const clientId = typeof claims.client_id === "string" ? claims.client_id : null;
  if (claims.role !== "authenticated" || !clientId || !claims.sub) return null;

  let email = typeof claims.email === "string" ? claims.email : "";
  if (!email) {
    const { data: user } = await client.auth.getUser(token);
    email = user.user?.email ?? "unknown user";
  }

  return { client, userId: claims.sub, email, clientId };
}
