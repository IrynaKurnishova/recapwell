import path from "node:path";

/** Seed users from supabase/seed.sql (local only, password123). */
export const USERS = {
  alice: { email: "alice@recapwell.test", name: "Alice Moreau" }, // owner, Acme Studio (Team)
  bob: { email: "bob@recapwell.test", name: "Bob Lindqvist" }, // owner, Bluebird Labs (Free)
  carol: { email: "carol@recapwell.test", name: "Carol Rossi" }, // member of Acme, invited to Bluebird
  admin: { email: "admin@recapwell.test", name: "Recapwell Admin" }, // super admin, no workspace
} as const;

/** Users whose session is saved once in auth.setup.ts and reused by the specs. */
export const SAVED_SESSIONS = ["alice", "bob", "carol"] as const;
export type UserKey = (typeof SAVED_SESSIONS)[number];

export const SEED_PASSWORD = "password123";

/** What the "Use the demo login" button fills in during E2E runs (set in playwright.config.ts). */
export const DEMO_LOGIN = { email: "bob@recapwell.test", password: SEED_PASSWORD } as const;

export const storageStateFor = (user: UserKey) => path.join(__dirname, ".auth", `${user}.json`);

export const WORKSPACES = {
  acme: { name: "Acme Studio", slug: "acme-studio" },
  bluebird: { name: "Bluebird Labs", slug: "bluebird-labs" },
} as const;
