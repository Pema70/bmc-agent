import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/register-form";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Rejestracja" };

export default async function RegisterPage() {
  if (await getSession()) {
    redirect("/projekty");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
      <Card className="flex flex-col gap-6 p-6 shadow-lg shadow-black/30 sm:p-8">
        <h1 className="text-gradient-title w-fit pb-1 text-3xl leading-tight font-bold">Załóż konto</h1>
        <RegisterForm />
      </Card>
    </main>
  );
}
