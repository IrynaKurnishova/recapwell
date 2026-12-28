import { loadEnvConfig } from "@next/env";
import { defineConfig, devices } from "@playwright/test";
import { CLAUDE_MOCK_URL } from "./e2e/claude-mock";
import { DEMO_LOGIN } from "./e2e/users";

// Same env files as Next.js (.env.local), so specs can see e.g. STRIPE_SECRET_KEY.
loadEnvConfig(process.cwd());

// The web server inherits these (process.env wins over .env files):
// - recaps go to the Claude API mock, never to the real API (no cost, deterministic answers);
// - the "Use the demo login" button is shown, pointing at a seed user.
process.env.ANTHROPIC_BASE_URL = CLAUDE_MOCK_URL;
process.env.ANTHROPIC_API_KEY ??= "sk-ant-e2e-mock";
process.env.NEXT_PUBLIC_DEMO_EMAIL = DEMO_LOGIN.email;
process.env.NEXT_PUBLIC_DEMO_PASSWORD = DEMO_LOGIN.password;

// E2E tests run against the LOCAL Supabase stack (`npm run db:start`) with the seed users.
// They create and change data, so they never point at the cloud project — see e2e/global-setup.ts.
const PORT = Number(process.env.E2E_PORT ?? 3000);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: false, // tests share one seeded database
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 60_000, // the first request to `next dev` compiles the page
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "on-failure" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    // CI tests the production build, locally `npm run dev`. Always a fresh server, so it gets
    // the env above — stop your own `npm run dev` before running the tests.
    command: process.env.CI ? `npm run start -- --port ${PORT}` : `npm run dev -- --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
