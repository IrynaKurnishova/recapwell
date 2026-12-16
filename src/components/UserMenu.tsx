import Link from "next/link";
import { signOut } from "@/app/auth/actions";

export function UserMenu({ email, isSuperAdmin = false }: { email: string; isSuperAdmin?: boolean }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      {isSuperAdmin && (
        <Link href="/admin" className="rounded-md bg-ink px-2 py-1 text-xs font-medium text-white hover:bg-ink/80">
          Admin
        </Link>
      )}
      {/* Only on very wide screens: with six nav items the email would push the menu onto a second row. */}
      <span className="hidden max-w-48 truncate text-ink-muted 2xl:inline">{email}</span>
      <form action={signOut}>
        <button type="submit" className="btn-secondary" title={`Signed in as ${email}`}>
          Sign out
        </button>
      </form>
    </div>
  );
}
