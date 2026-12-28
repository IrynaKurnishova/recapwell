// CI helper: reads the keys of the local Supabase stack started by `npx supabase start`
// and writes them to .env.local, which `next build` / `next start` and Playwright load.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const raw = execFileSync("npx", ["supabase", "status", "-o", "json"], { encoding: "utf8" });
const status = JSON.parse(raw.slice(raw.indexOf("{")));

const pick = (...keys) => keys.map((k) => status[k]).find(Boolean);
const env = {
  NEXT_PUBLIC_SUPABASE_URL: pick("API_URL"),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: pick("PUBLISHABLE_KEY", "ANON_KEY"),
  SUPABASE_SECRET_KEY: pick("SECRET_KEY", "SERVICE_ROLE_KEY"),
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  // NEXT_PUBLIC_* are inlined by `next build`, so the demo login must be known at build time
  // (same values as DEMO_LOGIN in e2e/users.ts).
  NEXT_PUBLIC_DEMO_EMAIL: "bob@recapwell.test",
  NEXT_PUBLIC_DEMO_PASSWORD: "password123",
};

const missing = Object.entries(env).filter(([, v]) => !v).map(([k]) => k);
if (missing.length) throw new Error(`supabase status is missing: ${missing.join(", ")}`);

writeFileSync(".env.local", Object.entries(env).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
console.log(`Wrote .env.local for ${env.NEXT_PUBLIC_SUPABASE_URL}`);
