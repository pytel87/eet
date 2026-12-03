"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { btn, input } from "../ui";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password"), rememberMe: true }),
    }).catch(() => null);
    if (res?.ok) {
      router.replace("/");
      router.refresh();
      return;
    }
    setBusy(false);
    setError(
      res?.status === 429
        ? "Příliš mnoho pokusů. Zkuste to za pár minut."
        : res
          ? "Nesprávný e-mail nebo heslo."
          : "Nepodařilo se spojit se serverem.",
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input className={input} name="email" type="email" autoComplete="username" placeholder="E-mail" required />
      <input className={input} name="password" type="password" autoComplete="current-password" placeholder="Heslo" required />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className={`${btn.primary} w-full`} disabled={busy}>
        {busy ? "Přihlašuji…" : "Přihlásit"}
      </button>
    </form>
  );
}
