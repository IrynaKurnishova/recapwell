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
      {/* No email next to the button: the header is max-w-5xl at every screen size, and with six nav
          items the email pushes the menu onto a second row. It's in the button's tooltip instead. */}
      <form action={signOut}>
        <button type="submit" className="btn-secondary" title={`Signed in as ${email}`}>
          Sign out
        </button>
      </form>
    </div>
  );
}
