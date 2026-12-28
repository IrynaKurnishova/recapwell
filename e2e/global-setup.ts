import { loadEnvConfig } from "@next/env";

/**
 * Safety net: the suite signs in as seed users, accepts invites and creates workspaces.
 * Refuse to run unless the app points at a local Supabase.
 */
export default function globalSetup() {
  loadEnvConfig(process.cwd());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
  if (!isLocal) {
    throw new Error(
      `E2E tests only run against local Supabase (npm run db:start). NEXT_PUBLIC_SUPABASE_URL is "${url || "not set"}".`,
    );
  }
}
