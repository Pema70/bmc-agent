"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState, useTransition, type FormEvent } from "react";
import { FormField } from "@/components/auth/form-field";
import { Button } from "@/components/ui/button";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await signIn("credentials", {
        email: formData.get("email"),
        password: formData.get("password"),
        redirect: false,
      });
      if (!result?.ok) {
        setError("Nieprawidłowy e-mail lub hasło.");
        return;
      }
      router.push("/projekty");
      router.refresh();
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
      <FormField label="E-mail" name="email" type="email" autoComplete="email" required />
      <FormField label="Hasło" name="password" type="password" autoComplete="current-password" required />

      {error ? (
        <p role="alert" className="rounded-xl border border-high-border bg-high-bg px-3 py-2 text-sm text-high-fg">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={pending} className="min-h-11">
        {pending ? "Logowanie…" : "Zaloguj się"}
      </Button>

      <p className="text-sm text-muted">
        Nie masz konta?{" "}
        <Link href="/rejestracja" className="font-bold underline">
          Zarejestruj się
        </Link>
      </p>
    </form>
  );
}
