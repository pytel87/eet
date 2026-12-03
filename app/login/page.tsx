import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/server/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Přihlášení" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-10">
      <h1 className="mb-1 text-2xl font-semibold">Pokladna EET</h1>
      <p className="mb-6 text-sm text-zinc-500">Přihlaste se svým e-mailem a heslem.</p>
      <LoginForm />
    </main>
  );
}
