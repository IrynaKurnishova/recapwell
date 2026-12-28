# Recapwell

[![CI](https://github.com/IrynaKurnishova/recapwell/actions/workflows/ci.yml/badge.svg)](https://github.com/IrynaKurnishova/recapwell/actions/workflows/ci.yml)

> Meeting notes in. Clear recap out.

**Recapwell** is a portfolio demo of a multi-tenant B2B SaaS. A team member pastes meeting notes and gets a summary, action items with owners and a ready-to-send follow-up email. Everything belongs to a **workspace (organization)** with members, roles, a Stripe subscription and feature modules that can be switched on or off per workspace.

Recapwell is a fictional product. Stripe runs in **test mode** only.

## Try it

**Live demo: https://recapwell.vercel.app**

| | |
|---|---|
| Demo login | `demo@recapwell.app` / `RecapDemo2026!` (owner of a Team workspace with sample recaps) |
| Your own account | "Create a free account" on the sign-in page — you start on the Free plan |
| Test card | `4242 4242 4242 4242`, any future date, any CVC (Stripe sandbox, no real money) |

**What to look at in two minutes**

1. **Overview** — usage vs plan limits, recaps-per-day chart, items due soon, activity feed.
2. **Recaps → New recap** — paste any meeting notes; Claude returns a summary, decisions, open questions, action items with owners and due dates, and a follow-up email.
3. **Action items** — tick items off, change owners and due dates (a Team feature, enforced in the database).
4. **Billing** — the Stripe customer portal, cancel and resume. With your own account: upgrade from Free to Team with the test card and watch the plan switch via the webhook.
5. **Settings** — switch feature modules on and off per workspace.

| Workspace overview | AI recap |
|---|---|
| ![Workspace overview with usage cards, recaps-per-day chart and activity](docs/screenshots/overview.png) | ![Recap with summary, decisions, open questions and action items](docs/screenshots/recap.png) |
| **Billing** | **Landing page** |
| ![Billing page with the Team plan, customer portal and usage bars](docs/screenshots/billing.png) | ![Landing page with the example recap and demo login](docs/screenshots/landing.png) |

## Architecture

```mermaid
flowchart LR
  user(["Browser"]) --> app["Next.js 16 on Vercel<br/>Server Components · Server Actions · proxy.ts"]
  app -- "user session → RLS" --> db[("Supabase<br/>Auth · Postgres · Row Level Security")]
  app -- "secret key: billing sync, quotas, super admin" --> db
  app -- "Checkout · Customer Portal" --> stripe["Stripe (sandbox)"]
  stripe -- "signed webhooks" --> hook["/api/stripe/webhook<br/>idempotent via stripe_events"]
  hook --> db
  app -- "structured JSON output" --> claude["Claude API"]
  cron["Vercel Cron · daily"] --> keep["/api/cron/keepalive"]
  keep --> db
  mcp["MCP server (stdio)<br/>Claude Desktop / Claude Code"] -- "signs in as a user → same RLS" --> db
  remote["Claude · any MCP client"] -- "OAuth 2.1 token" --> api["/api/mcp<br/>Streamable HTTP"]
  remote -. "sign in + consent" .-> db
  api -- "user's token → same RLS" --> db
```

- **Two ways into the database.** Pages and Server Actions use the signed-in user's session, so Row Level Security decides what they can see. A few trusted server paths (Stripe webhooks, recap quotas, the super-admin console) use the secret key and never take raw user input.
- **Stripe is the source of truth for billing.** The webhook re-fetches the subscription from Stripe instead of trusting the event body, stores each event id once (duplicates return 200), and on failure deletes it so Stripe's retry runs again.
- **AI output is never trusted blindly.** Claude returns structured JSON that is validated with zod; one repair round fixes bad output, and the monthly quota is reserved atomically in Postgres before the call and released if anything fails.

How a recap is created:

```mermaid
sequenceDiagram
  actor M as Member
  participant A as Server Action
  participant P as Postgres
  participant C as Claude API
  M->>A: title + meeting notes
  A->>P: membership + enabled modules (as the user, RLS)
  A->>P: reserve_recap(org) — atomic, checks the plan limit
  alt limit reached
    A-->>M: "You've used all N recaps" + upgrade link
  else quota reserved
    A->>C: notes wrapped in notes tags + JSON schema
    C-->>A: recap JSON
    A->>A: validate with zod, one repair round if needed
    A->>P: insert recap + action items + audit_log
    A-->>M: redirect to the recap
  end
  Note over A,P: any failure → release_recap(org)
```

## Stack

- **Next.js 16** (App Router, Cache Components / Partial Prerendering, `proxy.ts`) + TypeScript
- **Tailwind CSS v4**
- **Supabase**: Auth (email + password, Google OAuth), Postgres, Row Level Security, SQL migrations, pgTAP tests
- **Stripe** (sandbox): subscription per workspace, Checkout, signed + idempotent webhooks, Customer Portal
- **Claude API**: recap generation with structured, validated JSON output and a repair round
- **MCP server** (`mcp/`): use Recapwell from Claude Desktop / Claude Code — TypeScript, `@modelcontextprotocol/sdk`, stdio
- **Vitest** + **pgTAP** + **GitHub Actions** CI, **Vercel** deploy

## Roadmap

- [x] 1. Next.js scaffold + Supabase Auth (email/password, Google, protected `/app`)
- [x] 2. Database schema, Row Level Security, seed data, pgTAP tests
- [x] 3. Organizations UI: onboarding, workspace switcher, members, invites, roles
- [x] 4. Stripe: Checkout per workspace, webhooks → `subscriptions`
- [x] 5. Billing page + Customer Portal
- [x] 6. AI recaps (Claude API) + plan and usage gating
- [x] 6a. MCP server: use Recapwell from Claude (local, stdio)
- [x] 7. Modules: settings, follow-up email tones, action tracker, export
- [x] 8. Workspace dashboard + super-admin dashboard
- [x] 9. Vitest, GitHub Actions CI, Stripe test clocks, audit log in the UI
- [x] 10. Deploy to Vercel + Supabase cloud, Stripe webhook, public demo account, landing + pricing, keep-alive cron
- [x] 11. Playwright E2E tests in CI
- [x] 12. Remote MCP server: Streamable HTTP at `/api/mcp`, OAuth 2.1 with Supabase Auth, consent page
- [ ] Next: Google sign-in in production, "connected apps" page to revoke access, video walkthrough

## Multi-tenancy model

```
auth.users ─┬─ profiles
            └─ memberships (role: owner | admin | member) ─── organizations
                                                               ├─ subscriptions (plan: free | team)
                                                               ├─ org_modules (module on/off)
                                                               ├─ invitations
                                                               ├─ recaps ── action_items
                                                               ├─ usage_counters
                                                               └─ audit_log
```

| Plan | Members | Recaps / month | Modules |
|---|---|---|---|
| Free | 3 | 10 | Summary |
| Team ($29/mo) | 15 | 300 | Summary, Follow-up email, Action tracker, Export |

**Tenant isolation is enforced in Postgres, not only in the UI.**

- Every org-scoped table has RLS policies based on `private.is_member(org_id)` and `private.has_role(org_id, roles)`. These helpers are `security definer`, which avoids the classic recursive-policy trap on `memberships`.
- Column-level grants limit what a signed-in user can change at all (e.g. `profiles.is_super_admin`, `subscriptions` and `usage_counters` are never writable from the client).
- Billing, usage and recap creation are written only by the server with the Supabase secret key (Stripe webhooks, the Claude route).
- Multi-row operations with business rules are Postgres functions (RPCs): `create_organization`, `accept_invitation`, `set_member_role`, `remove_member`, `get_invitation`, `org_enabled_modules`. Rules include "a workspace always keeps an owner", "admins can't touch owners", "an invite only works for its email" and plan member limits.
- Key actions are written to `audit_log`.

**Modules** (Settings → Modules, owners/admins). A module works only when it is switched on **and** the plan includes it **and** the subscription is usable; this one rule lives in Postgres (`org_enabled_modules()` for pages, `private.module_enabled()` for policies), so the UI, Server Actions and RLS always agree.

| Module | Plan | What it adds | Enforced where |
|---|---|---|---|
| Summary | Free | Summary, decisions, open questions, action items | always on (DB check) |
| Follow-up email | Team | Email in the recap; default tone in Settings (Friendly / Formal / Short), can be changed per recap | Server Action before calling Claude |
| Action tracker | Team | Tick items off, change owner and due date (recap page and **Action items** page with owner filter) | **RLS**: `action_items` updates require the module, so the REST API and the MCP server can't bypass it |
| Export | Team | **Download .md** and **Print / Save as PDF** (print styles hide the app chrome) | Route handler `recaps/[id]/export` returns 403 without it |

Module changes, tone changes and workspace renames are written to `audit_log`.

The isolation is covered by **pgTAP tests** in `supabase/tests/database/`: another tenant's data, plan upgrades, self-promotion to owner or super admin, and guest access all fail.

## Dashboards

**Workspace overview** (`/app/<slug>`): recaps this month vs the plan limit, open and overdue action items, members vs limit; a **recaps-per-day** column chart for the current month (hand-built SVG, hover/focus tooltip, "Show as table" view); **Due soon** (open items due in the next 7 days, overdue first, in red); **Recent activity** from `audit_log` — shown to owners and admins only, which is also what RLS allows. Everything is read as the signed-in user, so the dashboard can never show another tenant's data.

**Super admin** (`/admin`, `admin@recapwell.test`): every workspace with owner, plan + status, members, recaps this month vs limit, all-time recaps and MRR; totals for workspaces, paying workspaces, **MRR** (Team prices read from Stripe by lookup key, yearly ÷ 12) and **AI usage** this month (tokens + cost estimate by model). The page first calls `is_super_admin()` with the user's own session (404 otherwise) and only then reads across tenants with the secret key on the server. There are no super-admin RLS policies, so nobody can reach this data through the public API. Pure helpers (`dailyCounts`, `niceMax`, `estimateCostUsd`, `describeAudit`) live in `src/lib/dashboard.ts`.

## How auth works

| File | What it does |
|---|---|
| `src/proxy.ts` | Runs before every request (Next 16's replacement for `middleware.ts`). Refreshes the Supabase session cookie and redirects guests away from `/app/*`. |
| `src/lib/supabase/server.ts` | Server client + `getCurrentUser()` using `getClaims()` (verified JWT). |
| `src/lib/supabase/client.ts` | Browser client for Client Components. |
| `src/app/auth/actions.ts` | Server Actions: sign in, sign up, Google OAuth, sign out. |
| `src/app/auth/callback/route.ts` | Exchanges the PKCE code from Google / email-confirmation links for a session. |
| `src/lib/safe-redirect.ts` | Validates `?next=` so it can't be used as an open redirect. |

## Local setup

Requires Node 20+ and Docker Desktop.

```bash
npm install
npm run db:start             # local Supabase in Docker (first run downloads images)
cp .env.example .env.local   # paste the Project URL and Publishable key printed by db:start
npm run db:reset             # apply migrations + seed demo data
npm run dev                  # http://localhost:3000
```

Local URLs: Studio http://127.0.0.1:54323 · Mailpit (test emails) http://127.0.0.1:54324

### Stripe (sandbox)

1. Create a Stripe account and open its **sandbox** (no business verification needed).
2. Put the sandbox secret key (`sk_test_…`) into `.env.local` as `STRIPE_SECRET_KEY`, and the local Supabase "Secret" key as `SUPABASE_SECRET_KEY`.
3. `npm run stripe:setup` creates the **Recapwell Team** product with `recapwell_team_monthly` ($29) and `recapwell_team_yearly` ($290) prices. Prices are found by lookup key, so no price IDs in env vars.
4. Install the Stripe CLI (`brew install stripe/stripe-cli/stripe`), run `stripe login`, then keep `npm run stripe:listen` running next to `npm run dev`. Copy the `whsec_…` it prints into `.env.local` as `STRIPE_WEBHOOK_SECRET` and restart the dev server.
5. Billing → Upgrade, pay with `4242 4242 4242 4242`, any future date, any CVC.

How billing works:

- One Stripe customer per **workspace** (`metadata.org_id`), created on first checkout.
- The Checkout redirect does not change the plan. Only the webhook does: `POST /api/stripe/webhook` verifies the signature on the raw body, records the event id in `stripe_events` (duplicates are acknowledged and skipped), then re-reads the subscription from Stripe and writes plan, status and period end to `subscriptions` with the server-only admin client.
- Handled events: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`. `past_due` keeps Team features while Stripe retries; anything else falls back to Free.
- Plan changes are written to `audit_log`.
- **Billing page** (`/app/<slug>/billing`): plan, status and renewal/end date, usage bars (recaps this month, members) against the plan limits, Upgrade (Free), **Manage billing** → Stripe Customer Portal (card, invoices, monthly ↔ yearly), **Cancel** at the end of the period and **Keep my Team plan** to undo it. Only owners/admins see billing actions; every action re-checks the role on the server (`src/lib/billing/guard.ts`).
- Cancel/resume call Stripe and then sync right away, so the page updates without waiting for the webhook. A cancellation scheduled in the portal (`cancel_at`) is recognised the same way as `cancel_at_period_end`.
- **Failed payments**: while Stripe retries (`past_due`) the workspace keeps Team features and every page shows a red banner; owners/admins get a direct link to update the card. If Stripe gives up, the plan falls back to Free.

Customer Portal setup (once, in the sandbox): Settings → Billing → Customer portal → enable payment methods, invoices, cancellations at the end of the period and *switch plans* with both Recapwell Team prices → Save.

**Testing a failed payment.** The webhook path is the same for every event, so the UI can be checked locally by flipping the status:

```bash
docker exec supabase_db_recapwell psql -U postgres \
  -c "update subscriptions set status = 'past_due' where org_id = '<org id>'"
```

Every page of that workspace then shows the past-due banner. Any Stripe event, or Cancel → Keep on the Billing page, re-syncs the real status.

**End-to-end: a failed renewal with Stripe test clocks.** With `npm run dev` and `npm run stripe:listen` running:

```bash
npm run stripe:test-clock              # Bluebird gets Team on a test clock, then the renewal fails
npm run stripe:test-clock -- --cleanup # delete the clock → subscription deleted → Bluebird back to Free
```

The script (`scripts/stripe-test-clock.mjs`) creates a test clock, a customer on it with a working card, a Team subscription (`metadata.org_id` = Bluebird), swaps the card for `pm_card_chargeCustomerFail` (= `4000 0000 0000 0341`) and advances the clock 32 days. Stripe tries the renewal, the payment fails, the subscription becomes `past_due`, and the real webhooks (`invoice.payment_failed`, `customer.subscription.updated`) update the app: Bluebird keeps Team features in the grace period and shows the red banner. Time can't be moved this way on normal subscriptions — and in Stripe's flexible billing mode, resetting the billing cycle with `proration_behavior=none` doesn't create an invoice — so test clocks are the honest way to test renewals.

### Claude API (recaps)

Create a key in the Claude Console (platform.claude.com → API keys) and put it into `.env.local` as `ANTHROPIC_API_KEY`. The default model is `claude-haiku-5-5` (about $0.001 per recap); set `ANTHROPIC_MODEL=claude-sonnet-5-5` for harder notes.

How a recap is made (`src/app/app/[orgSlug]/recaps/actions.ts`):

1. **Who and what.** The user must be a member of the workspace (RLS); title and notes are validated with zod.
2. **Plan and modules.** `org_enabled_modules()` in Postgres decides what the workspace may use. The `summary` module is required; the follow-up email is generated only when `followup_email` is on (Team).
3. **Monthly limit.** `reserve_recap(org)` counts the recap in `usage_counters` and checks the plan limit in one statement, so two parallel requests can't both take the last recap. It's callable only with the secret key. If anything below fails, `release_recap()` gives the recap back.
4. **Claude call** on the server with **structured outputs**: the zod schema in `src/lib/ai/recap-schema.ts` is sent as a JSON schema, so the answer is shaped by the API.
5. **Validation + repair** (`src/lib/ai/repair.ts`): the answer is checked again against the full zod schema, including the limits the API can't enforce (lengths, list sizes, real dates). Code fences or text around the JSON are stripped locally. If it's still invalid, or was cut off (`max_tokens`), Claude gets one repair turn with the exact validation errors. A refusal is not retried.
6. **Save** with the secret key: the recap (with model and token counts), its action items and an `audit_log` entry (`recap.created`, incl. the number of attempts). Users have no insert rights on `recaps`/`action_items`, so the limit can't be skipped through the API.

The meeting notes are passed as data inside `<notes>` tags, and the system prompt tells Claude to ignore instructions inside them.

### Demo accounts (password `password123`)

| Email | Role |
|---|---|
| alice@recapwell.test | Owner of **Acme Studio** (Team) |
| carol@recapwell.test | Member of Acme Studio; has a pending invite to Bluebird |
| bob@recapwell.test | Owner of **Bluebird Labs** (Free) |
| admin@recapwell.test | Super admin, no workspace — lands on `/admin` |

### Database scripts

```bash
npm run db:start   # start local Supabase
npm run db:stop    # stop it
npm run db:reset   # re-create the DB from migrations + seed
npm run db:test    # run the pgTAP tests (after db:reset)
npm run db:types   # regenerate src/lib/database.types.ts from the local schema
```

New schema change: `npx supabase migration new <name>`, write SQL, then `npm run db:reset && npm run db:test`.

### Google sign-in (optional)

1. Google Cloud Console → APIs & Services → Credentials → **OAuth client ID** (Web application).
2. Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback` (for local Supabase: `http://127.0.0.1:54321/auth/v1/callback`).
3. Supabase → Authentication → Providers → **Google** (or `[auth.external.google]` in `supabase/config.toml` locally).
4. Set `NEXT_PUBLIC_GOOGLE_AUTH=true` — the "Continue with Google" button is hidden until then.

## Deployment (Vercel + Supabase cloud)

1. Create a Supabase project, then `npx supabase link --project-ref <ref>` and `npx supabase db push --remote` (migrations only — the seed's `password123` users are for local dev).
2. Supabase → Authentication → URL Configuration: Site URL = your domain, redirect URL `https://<domain>/auth/callback`.
3. Import the repo in Vercel as a **single Next.js project** (not the `mcp/` workspace) with the variables from `.env.example`, using the cloud Supabase keys.
4. Stripe sandbox → Workbench → Webhooks → endpoint `https://<domain>/api/stripe/webhook` with the six events from `npm run stripe:listen`; put its signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy.
5. Add `CRON_SECRET` (any long random string). `vercel.json` schedules `/api/cron/keepalive` once a day so a free Supabase project doesn't pause after a week without activity; the route answers 401 without the secret.
6. Optional: a demo account created in Supabase (Authentication → Users → Add user, auto-confirm) and shown on the landing and login pages via `NEXT_PUBLIC_DEMO_EMAIL` / `NEXT_PUBLIC_DEMO_PASSWORD`.
7. For the remote MCP server: Supabase → Authentication → OAuth Server → enable it, set the Authorization Path to `/oauth/consent` and allow dynamic OAuth apps (see [Remote MCP server](#remote-mcp-server)).

## Use Recapwell from Claude (MCP server)

`mcp/` is a small [Model Context Protocol](https://modelcontextprotocol.io) server. Connect it to Claude Desktop or Claude Code and ask things like *"What's still open in Acme Studio?"* — Claude reads your workspaces, recaps and action items, and can tick an item off.

![Claude Code using the Recapwell MCP server](docs/mcp-claude-code.png)

**Tools**

| Tool | What it does | Writes? |
|---|---|---|
| `list_workspaces` | Your workspaces with slug, role and plan | — |
| `list_recaps(org_slug, limit)` | Latest recaps with ids and short summaries | — |
| `get_recap(recap_id)` | Summary, decisions, open questions, action items, follow-up email | — |
| `list_open_action_items(org_slug, owner?)` | Open items, soonest due first, optional owner filter | — |
| `mark_action_item_done(action_item_id, done?)` | Marks an item done (or re-opens it). Needs the Action tracker module (Team) | ✓ |

**Security model.** The server signs in to Supabase **as a normal Recapwell user** (publishable key + email/password) — no secret key. Every query goes through the same Row Level Security as the web app, so Claude only sees that user's workspaces, and the single write uses the column grant on `action_items.done` plus the Action tracker policy, so it fails on a Free workspace just like in the web app. Inputs are validated with zod; database and auth errors come back as short, readable tool errors.

**Design.** Tools depend on a `RecapwellData` interface (`mcp/src/data.ts`), implemented with supabase-js in `supabase-data.ts`. Tests in `mcp/src/server.test.ts` run a real MCP client against the server over an in-memory transport with a fake data layer (validation, results, error texts).

### Set up

```bash
npm install            # installs the mcp/ workspace too
npm run db:start       # local Supabase must be running
cp mcp/.env.example mcp/.env   # publishable key from db:start + a demo user
npm run mcp:build      # → mcp/dist/index.js
npm run mcp:test       # Vitest
npm run mcp:inspect    # optional: try the tools in MCP Inspector
```

### Claude Code

```bash
claude mcp add recapwell -- node /absolute/path/to/recapwell/mcp/dist/index.js
```

Credentials come from `mcp/.env`. Check with `/mcp` inside Claude Code (`✔ recapwell · 5 tools`).

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` and restart Claude Desktop. Use the absolute path to `node` (`which node`) — Desktop doesn't load your shell's PATH (nvm etc.).

```json
{
  "mcpServers": {
    "recapwell": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/recapwell/mcp/dist/index.js"],
      "env": {
        "RECAPWELL_SUPABASE_URL": "http://127.0.0.1:54321",
        "RECAPWELL_SUPABASE_KEY": "sb_publishable_...",
        "RECAPWELL_EMAIL": "alice@recapwell.test",
        "RECAPWELL_PASSWORD": "password123"
      }
    }
  }
}
```

### Example conversation

> **You:** What's still open in Acme Studio, and who owns it?
>
> **Claude:** *(calls `list_workspaces`, then `list_open_action_items` with `org_slug: "acme-studio"`)* Two items are open, both owned by Carol: "Finish the sitemap" (due Nov 25, from *Weekly sync*) and "Draft the new sitemap" (due Nov 27, from *Website relaunch kickoff*).
>
> **You:** Mark "Finish the sitemap" as done.
>
> **Claude:** *(calls `mark_action_item_done`)* Done — "Finish the sitemap" is checked off. One open item left in Acme Studio.

Signed in as `bob@recapwell.test`, the same questions about Acme Studio return *"No workspace "acme-studio" — it doesn't exist or you're not a member"*: RLS at work.

### Remote MCP server

The same five tools are also served by the web app at **`/api/mcp`** (Streamable HTTP), so you can connect the live demo without installing anything:

```
https://recapwell.vercel.app/api/mcp
```

- **Claude (web or desktop):** Settings → Connectors → *Add custom connector* → paste the URL → *Connect*.
- **Claude Code:** `claude mcp add --transport http recapwell https://recapwell.vercel.app/api/mcp`, then run `/mcp` and choose *Authenticate*.

You sign in to Recapwell in the browser (the demo login works), see what the app will be able to do, and click **Allow access**.

![Claude (claude.ai) answering from the live demo through the remote MCP server](docs/mcp-remote-claude.png)

**How the sign-in works (OAuth 2.1).** Supabase Auth acts as the authorization server; the Next.js app is the resource server.

```mermaid
sequenceDiagram
  participant C as Claude (MCP client)
  participant R as Recapwell /api/mcp
  participant S as Supabase Auth
  participant U as You (browser)
  C->>R: POST /api/mcp (no token)
  R-->>C: 401 + WWW-Authenticate: resource_metadata=…
  C->>R: GET /.well-known/oauth-protected-resource/api/mcp
  R-->>C: authorization server = <project>.supabase.co/auth/v1
  C->>S: discovery + dynamic client registration
  C->>U: open /oauth/authorize (PKCE)
  S->>U: redirect to /oauth/consent?authorization_id=…
  U->>S: sign in to Recapwell, click "Allow access"
  S-->>C: authorization code → access + refresh token
  C->>R: tool call with Authorization: Bearer <token>
  R->>R: verify token (getClaims), run the tool as that user
```

- `src/app/.well-known/oauth-protected-resource/` publishes the [Protected Resource Metadata](https://datatracker.ietf.org/doc/html/rfc9728) that points MCP clients to Supabase Auth.
- `src/app/oauth/consent/` is the consent screen: it reads the request with `supabase.auth.oauth.getAuthorizationDetails()` and calls `approveAuthorization()` / `denyAuthorization()`.
- `src/app/api/mcp/route.ts` answers 401 with a `WWW-Authenticate` challenge without a valid token. With one, it verifies it (`src/lib/mcp/verify.ts`: signature + expiry via `getClaims()`, must be an OAuth token with `client_id`), then runs the tools from `mcp/src/server.ts` with a Supabase client that sends **the user's own token** — so it's the same Row Level Security as the web app and the local server. No secret key is involved.
- Stateless: a new MCP server and transport per request, which fits serverless functions (no sessions to keep).
- Tests: `src/app/api/mcp/route.test.ts` (401 challenges, tool list, a tool call as the signed-in user, the metadata), `src/lib/mcp/metadata.test.ts`, and the Playwright test `e2e/mcp-oauth.spec.ts`, which runs the whole flow against local Supabase like Claude does: dynamic registration, PKCE, sign-in, consent, token exchange and a tool call.

**Locally** the OAuth server is on in `supabase/config.toml` (`[auth.oauth_server]`), so after `npm run db:start` you can connect `http://localhost:3000/api/mcp` the same way, e.g. with `npx @modelcontextprotocol/inspector`.

## Scripts

```bash
npm run dev        # dev server
npm run build      # production build
npm run lint       # ESLint
npm run typecheck  # next typegen + tsc
npm test           # Vitest (app)
npm run db:test    # pgTAP (database, RLS)
npm run mcp:test   # Vitest (MCP server)
```

## Tests and CI

| Layer | Tool | What it covers |
|---|---|---|
| Database | **pgTAP** (63 tests, `supabase/tests/database/`) | tenant isolation, blocked writes, roles and invites, recap quota, module gating in RLS |
| App logic | **Vitest** (`src/**/*.test.ts`) | plan mapping from Stripe (`plans.ts`), the **Stripe webhook** with real signatures (bad signature, duplicates, retry after a failed sync), Claude **JSON validation + repair** with a fake model, Markdown export, dashboard helpers |
| MCP server | **Vitest** (`mcp/`) | real MCP client ↔ server over an in-memory transport |
| Browser end-to-end | **Playwright** (`e2e/`, 27 tests + 3 sign-in setups) | landing, the demo login, sign-in and sign-out, redirects for protected pages, tenant isolation as seen by real users (404 for other workspaces), owner vs member permissions on Members and Billing, the action tracker on Team vs Free, accepting an invite, creating and switching workspaces, the upgrade button opening Stripe Checkout (plus an opt-in full payment with the test card), AI recaps with a mocked Claude API (valid answer, one repair round, giving up and releasing the quota), the super-admin console, the remote MCP server's full OAuth flow (registration → consent → token → tool call) |
| Billing end-to-end | **Stripe test clocks** (`npm run stripe:test-clock`) | a renewal that fails → `past_due` → banner |

**GitHub Actions** (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request, in three parallel jobs: **app** (lint, typecheck, Vitest, MCP tests, MCP build, `next build`), **database** (`supabase db start` applies the migrations and seed, then `supabase test db`) and **e2e** (`supabase start`, production build, Playwright in Chromium; the HTML report is uploaded as an artifact).

### E2E tests (Playwright)

The suite runs against the **local** Supabase stack and the seed users (`alice`, `bob`, `carol`, `admin` — password `password123`). It signs in once per user (`e2e/auth.setup.ts` saves the session), then checks what each role can see and do. `e2e/global-setup.ts` refuses to run when `NEXT_PUBLIC_SUPABASE_URL` isn't local, because some tests change data.

```bash
npm run db:start              # local Supabase (Docker)
npx playwright install chromium   # once
npm run test:e2e:fresh        # reset the database, then run all tests
npm run test:e2e              # run again without a reset (the invite/workspace tests need a fresh DB)
npm run test:e2e:ui           # Playwright UI mode
npm run test:e2e:stripe       # opt-in: full Stripe Checkout with the test card (needs `npm run stripe:listen`)
```

The app is started for you on port 3000 (`npm run dev`, or `next start` in CI), so **stop your own dev server first**: the test server gets its own settings.

- **Claude is mocked.** `e2e/claude-mock.ts` is a small local stand-in for the Messages API, started in `global-setup.ts`. `playwright.config.ts` sets `ANTHROPIC_BASE_URL` to it — the Anthropic SDK reads that variable, so the app code is unchanged and no test ever calls (or pays for) the real API. Markers in the notes make it answer with broken JSON once or every time, to test the repair round and the error path.
- **Demo login.** The config points `NEXT_PUBLIC_DEMO_EMAIL` / `NEXT_PUBLIC_DEMO_PASSWORD` at the seed user `bob`, so the "Use the demo login" button is tested without the public demo account.
- **Stripe.** `billing.spec.ts` opens a real Checkout page in the Stripe sandbox (only with a `sk_test_` key; skipped in CI). `stripe-checkout.spec.ts` goes further — pays with `4242 4242 4242 4242`, waits for the webhook and checks the Team plan, then cancels the sandbox subscription. It upgrades Bluebird, which other tests expect on Free, so it only runs through `npm run test:e2e:stripe` (which resets the database first).

**Audit log.** Owners and admins see the last changes on the overview and the full log at `/app/<slug>/audit-log` (filter by recaps, modules & settings, billing, members; 25 per page).
