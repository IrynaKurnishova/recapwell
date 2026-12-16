import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { TEAM_PRICES_USD } from "@/lib/billing/plans";
import { hasDemoLogin, publicConfig } from "@/lib/public-config";
import { getCurrentUser } from "@/lib/supabase/server";

const STEPS = [
  { title: "Paste your notes", text: "Rough bullet points, a transcript, half-finished sentences — it all works." },
  { title: "Get a clear recap", text: "Summary, decisions, open questions and action items with owners and due dates." },
  { title: "Follow up in one click", text: "A ready-to-send email in your team's tone, plus a tracker for every action item." },
];

const UNDER_THE_HOOD = [
  {
    title: "Multi-tenant workspaces",
    text: "Organizations, roles and invites. Tenant isolation is enforced in Postgres with row-level security, not only in the UI.",
  },
  {
    title: "Stripe billing per workspace",
    text: "Checkout, signed and idempotent webhooks, customer portal, cancel and resume, past-due grace period.",
  },
  {
    title: "Claude with validated output",
    text: "Structured JSON checked against a schema, one repair round on bad output, monthly quotas reserved atomically.",
  },
  {
    title: "Feature modules",
    text: "Follow-up email, action tracker and export can be switched on per workspace and are gated by plan down to RLS.",
  },
  {
    title: "Dashboards and audit log",
    text: "Usage chart, due-soon items and activity per workspace, plus a super-admin console with MRR and AI cost.",
  },
  {
    title: "MCP server and tests",
    text: "Use Recapwell from Claude Desktop or Claude Code. 63 pgTAP database tests, Vitest and CI on every push.",
  },
];

const PLANS = [
  {
    name: "Free",
    price: "$0",
    note: "forever",
    features: ["1 workspace you own", "Up to 3 members", "10 recaps per month", "Summary and action items"],
  },
  {
    name: "Team",
    price: `$${TEAM_PRICES_USD.month}`,
    note: `per month, or $${TEAM_PRICES_USD.year} per year`,
    highlight: true,
    features: [
      "Up to 15 members",
      "300 recaps per month",
      "Follow-up emails with tone presets",
      "Action tracker with owners and due dates",
      "Markdown and PDF export",
    ],
  },
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-5 text-sm">
          <a href="#how" className="hidden text-ink-muted hover:text-ink sm:inline">How it works</a>
          <a href="#pricing" className="hidden text-ink-muted hover:text-ink sm:inline">Pricing</a>
          <Suspense fallback={<Link href="/login" className="btn-secondary">Sign in</Link>}>
            <HeaderAuthLink />
          </Suspense>
        </nav>
      </header>

      <main className="flex flex-col">
        <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 px-6 pb-16 pt-16 text-center sm:pt-24">
          <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand">
            Concept demo
          </span>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Meeting notes in. <span className="text-brand">Clear recap</span> out.
          </h1>
          <p className="max-w-xl text-lg text-ink-muted">
            Paste your notes and Recapwell writes the summary, action items with owners, and a ready-to-send
            follow-up email.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Suspense fallback={<Link href="/login" className="btn-primary px-6 py-3 text-base">Try the live demo</Link>}>
              <HeroCta />
            </Suspense>
            <a href={publicConfig.githubUrl} className="btn-secondary px-6 py-3 text-base">
              View the code
            </a>
          </div>
          {hasDemoLogin() && <DemoLogin />}
        </section>

        <section aria-label="Example recap" className="mx-auto w-full max-w-3xl px-6 pb-20">
          <RecapPreview />
        </section>

        <section id="how" className="border-y border-line bg-surface">
          <div className="mx-auto grid w-full max-w-5xl gap-8 px-6 py-16 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <div key={step.title} className="flex flex-col gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-brand text-sm font-semibold text-white">
                  {i + 1}
                </span>
                <h2 className="font-semibold">{step.title}</h2>
                <p className="text-sm text-ink-muted">{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-6 py-20">
          <h2 className="text-center text-2xl font-semibold tracking-tight">Built like a real SaaS</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-ink-muted">
            Next.js, Supabase, Stripe and the Claude API, with the parts clients usually ask about done properly.
          </p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {UNDER_THE_HOOD.map((item) => (
              <div key={item.title} className="rounded-2xl border border-line p-5">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-1.5 text-sm text-ink-muted">{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="border-t border-line bg-surface">
          <div className="mx-auto w-full max-w-4xl px-6 py-20">
            <h2 className="text-center text-2xl font-semibold tracking-tight">Simple pricing per workspace</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-ink-muted">
              Payments run in Stripe test mode. Upgrade with the card 4242 4242 4242 4242, any future date and CVC.
            </p>
            <div className="mt-10 grid gap-6 sm:grid-cols-2">
              {PLANS.map((plan) => (
                <div
                  key={plan.name}
                  className={`flex flex-col rounded-2xl border bg-white p-6 ${
                    plan.highlight ? "border-brand shadow-sm ring-1 ring-brand/20" : "border-line"
                  }`}
                >
                  <h3 className="font-semibold">{plan.name}</h3>
                  <p className="mt-3">
                    <span className="text-3xl font-semibold">{plan.price}</span>{" "}
                    <span className="text-sm text-ink-muted">{plan.note}</span>
                  </p>
                  <ul className="mt-5 flex flex-1 flex-col gap-2 text-sm">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-2">
                        <span aria-hidden className="text-brand">✓</span>
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <Link href="/login" className={`mt-6 ${plan.highlight ? "btn-primary" : "btn-secondary"}`}>
                    {plan.highlight ? "Start free, upgrade anytime" : "Start free"}
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="flex flex-col items-center gap-1 py-8 text-center text-xs text-ink-muted">
        <p>Recapwell is a fictional product built as a portfolio demo.</p>
        <a href={publicConfig.githubUrl} className="hover:text-ink hover:underline">
          Source code on GitHub
        </a>
      </footer>
    </div>
  );
}

function DemoLogin() {
  return (
    <p className="rounded-lg border border-line bg-surface px-4 py-2 text-sm text-ink-muted">
      Demo login: <span className="font-mono text-ink">{publicConfig.demoEmail}</span> /{" "}
      <span className="font-mono text-ink">{publicConfig.demoPassword}</span>
    </p>
  );
}

/** Static example of what a recap looks like, so visitors see the product before signing in. */
function RecapPreview() {
  const items = [
    { text: "Share the moodboard with the client", owner: "Leo", due: "Fri" },
    { text: "Estimate the CMS migration (about 120 pages)", owner: "Sam", due: "Tue" },
    { text: "Send the timeline draft and book a review call", owner: "Maya", due: "Tomorrow" },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white text-left shadow-sm">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <p className="text-sm font-semibold">Website relaunch kickoff</p>
        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Recap ready</span>
      </div>
      <div className="grid gap-6 p-5 sm:grid-cols-2">
        <div className="flex flex-col gap-4 text-sm">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Summary</p>
            <p className="mt-1">
              The client wants the new site live before the spring campaign on March 2. The team will build on
              Next.js with a headless CMS.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Open question</p>
            <p className="mt-1">Who writes the new product copy — the client or the team?</p>
          </div>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Action items</p>
          <ul className="mt-2 flex flex-col gap-2 text-sm">
            {items.map((item) => (
              <li key={item.text} className="flex items-start gap-2 rounded-lg border border-line px-3 py-2">
                <span aria-hidden className="mt-0.5 size-3.5 shrink-0 rounded border border-ink-muted/40" />
                <span className="flex-1">{item.text}</span>
                <span className="shrink-0 text-xs text-ink-muted">
                  {item.owner} · {item.due}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// Session-dependent bits stream in; the rest of the page is a static shell.
async function HeaderAuthLink() {
  const user = await getCurrentUser();
  return (
    <Link href={user ? "/app" : "/login"} className="btn-secondary">
      {user ? "Open app" : "Sign in"}
    </Link>
  );
}

async function HeroCta() {
  const user = await getCurrentUser();
  return (
    <Link href={user ? "/app" : "/login"} className="btn-primary px-6 py-3 text-base">
      {user ? "Go to dashboard" : "Try the live demo"}
    </Link>
  );
}
