import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/app-info";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-6 px-4 py-16 sm:px-6 sm:py-24">
      <h1 className="text-gradient-title w-fit max-w-full pb-1 text-4xl leading-tight font-bold break-words sm:text-6xl">
        {APP_NAME}
      </h1>
      <p className="max-w-2xl text-lg text-muted sm:text-xl">{APP_DESCRIPTION}</p>
      <div className="flex flex-wrap gap-3">
        <Link href="/rejestracja" className={`${buttonClass("primary")} min-h-11`}>
          Załóż konto
        </Link>
        <Link href="/logowanie" className={`${buttonClass("secondary")} min-h-11`}>
          Zaloguj się
        </Link>
      </div>
    </main>
  );
}
