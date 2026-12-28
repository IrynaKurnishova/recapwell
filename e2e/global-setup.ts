import { loadEnvConfig } from "@next/env";
import { startClaudeMock } from "./claude-mock";

/**
 * Safety net: the suite signs in as seed users, accepts invites and creates workspaces.
 * Refuse to run unless the app points at a local Supabase.
 * Then start the Claude API mock (see claude-mock.ts) for the whole run.
 */
export default async function globalSetup() {
  loadEnvConfig(process.cwd());
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(url);
  if (!isLocal) {
    throw new Error(
      `E2E tests only run against local Supabase (npm run db:start). NEXT_PUBLIC_SUPABASE_URL is "${url || "not set"}".`,
    );
  }

  const mock = await startClaudeMock();
  return () => new Promise<void>((resolve) => mock.close(() => resolve()));
}
