import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { signOut } from "@/app/auth/actions";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { decideAuthorization } from "./actions";

export const metadata: Metadata = { title: "Connect an app · Recapwell", robots: { index: false } };

/**
 * OAuth 2.1 consent screen. Supabase Auth sends the user here (Authorization Path in the
 * OAuth Server settings) when an MCP client such as Claude asks to connect to Recapwell.
 */
export default function ConsentPage({ searchParams }: PageProps<"/oauth/consent">) {
  return (
    <main className="flex flex-1 items-center justify-center bg-surface px-6 py-16">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <div className="rounded-2xl border border-line bg-white p-6 shadow-sm">
          <Suspense fallback={<p className="text-center text-sm text-ink-muted">Loading the request…</p>}>
            <Consent searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

const ABILITIES = [
  "See the workspaces you belong to, with your role and plan",
  "Read recaps and action items in those workspaces",
  "Mark action items as done (Team workspaces with the Action tracker)",
];

async function Consent({ searchParams }: Pick<PageProps<"/oauth/consent">, "searchParams">) {
  const params = await searchParams;
  const authorizationId = typeof params.authorization_id === "string" ? params.authorization_id : "";
  const actionError = typeof params.error === "string" ? params.error : null;

  if (!authorizationId) {
    return <Message title="Nothing to approve" text="This page opens when an app such as Claude asks to connect to Recapwell." />;
  }

  const consentPath = `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(consentPath)}`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !data) {
    return (
      <Message
        title="This request can't be used"
        text={`${error?.message ?? "The request was not found."} Start connecting again from the app.`}
      />
    );
  }
  // Already approved earlier: Supabase gives us the redirect straight away.
  if (!("authorization_id" in data)) redirect(data.redirect_url);

  const clientName = data.client.name || "An app";
  const returnHost = safeHost(data.redirect_uri);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-xl font-semibold">Connect {clientName} to Recapwell</h1>
        <p className="mt-2 text-sm text-ink-muted">
          {clientName} wants to use Recapwell as <strong className="text-ink">{data.user.email}</strong>.
        </p>
      </div>

      <div>
        <p className="text-sm font-medium">It will be able to:</p>
        <ul className="mt-2 flex flex-col gap-1.5 text-sm text-ink-muted">
          {ABILITIES.map((a) => (
            <li key={a} className="flex gap-2">
              <span aria-hidden className="text-brand">
                ✓
              </span>
              {a}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-muted">
          It can&apos;t see workspaces you&apos;re not in, and it can&apos;t change members, settings or billing.
        </p>
      </div>

      {returnHost && (
        <p className="text-xs text-ink-muted">
          After you decide, you&apos;ll go back to <strong className="text-ink">{returnHost}</strong>.
        </p>
      )}

      {actionError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      )}

      <form action={decideAuthorization} className="flex flex-col gap-2 sm:flex-row-reverse">
        <input type="hidden" name="authorization_id" value={authorizationId} />
        <button type="submit" name="decision" value="approve" className="btn-primary flex-1">
          Allow access
        </button>
        <button type="submit" name="decision" value="deny" className="btn-secondary flex-1">
          Deny
        </button>
      </form>

      <form action={signOut} className="text-center text-xs text-ink-muted">
        <input type="hidden" name="next" value={consentPath} />
        Not you?{" "}
        <button type="submit" className="font-medium text-ink underline underline-offset-2">
          Switch account
        </button>
      </form>
    </div>
  );
}

function safeHost(uri: string) {
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-ink-muted">{text}</p>
      {children}
    </div>
  );
}
