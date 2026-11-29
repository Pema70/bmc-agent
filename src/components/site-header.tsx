import Link from "next/link";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { APP_NAME } from "@/lib/app-info";
import { getSession } from "@/lib/auth/session";

export async function SiteHeader() {
  const session = await getSession();

  return (
    <header className="bg-glassy border-b">
      <div className="mx-auto flex w-full max-w-[120rem] items-center justify-between gap-4 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link href={session ? "/projekty" : "/"} className="font-display text-lg font-bold">
          {APP_NAME}
        </Link>
        {session ? (
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden min-w-0 truncate text-muted sm:inline">{session.user.email}</span>
            <SignOutButton />
          </div>
        ) : (
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/logowanie" className="inline-flex min-h-11 items-center font-bold hover:underline">
              Zaloguj się
            </Link>
            <Link href="/rejestracja" className="inline-flex min-h-11 items-center font-bold hover:underline">
              Zarejestruj się
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
