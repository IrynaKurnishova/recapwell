import { Suspense } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { UserMenu } from "@/components/UserMenu";
import { getCurrentUser } from "@/lib/supabase/server";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="flex flex-1 flex-col bg-surface">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3">
          <Logo />
          <span aria-hidden className="text-line">/</span>
          <span className="rounded-md bg-ink px-2 py-1 text-xs font-medium text-white">Super admin</span>
          <Link href="/app" className="text-sm text-ink-muted hover:text-ink">
            My workspaces
          </Link>
          <div className="ml-auto">
            <Suspense>
              <Account />
            </Suspense>
          </div>
        </div>
      </header>
      <div className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</div>
    </div>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return user?.email ? <UserMenu email={user.email} /> : null;
}
