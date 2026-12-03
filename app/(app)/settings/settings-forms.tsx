"use client";

import { useActionState, useState, useTransition } from "react";
import { Field, btn, input } from "../../ui";
import { saveSettingsAction, testConnectionAction, uploadCertificateAction, type FormState } from "../actions";

function Result({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p className="whitespace-pre-line text-sm text-red-600">{state.error}</p>;
  if (state.message) return <p className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>;
  return null;
}

type Profile = {
  eic: string;
  idJednotky: string;
  idPokl: string;
  environment: "playground" | "production";
  receiptHeader: string;
  receiptShowPok: boolean;
};

export function SettingsForm({ profile, productionAllowed }: { profile: Profile; productionAllowed: boolean }) {
  const [state, action, pending] = useActionState(saveSettingsAction, null);
  return (
    <form action={action} className="space-y-3">
      <Field label="DIČ / EIČ" hint="Např. CZ1234567890 – musí odpovídat certifikátu.">
        <input className={input} name="eic" defaultValue={profile.eic} required autoCapitalize="characters" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Číslo provozovny" hint="Přidělené v DIS+">
          <input className={input} name="idJednotky" defaultValue={profile.idJednotky} required inputMode="numeric" />
        </Field>
        <Field label="Označení pokladny" hint="Libovolné, např. HYG1">
          <input className={input} name="idPokl" defaultValue={profile.idPokl} required maxLength={20} />
        </Field>
      </div>
      <Field
        label="Prostředí"
        hint={productionAllowed ? "Testovací prostředí nic neeviduje naostro." : "Produkce je v tomto nasazení vypnutá (EET_ENV)."}
      >
        <select className={input} name="environment" defaultValue={profile.environment}>
          <option value="playground">Testovací (Playground)</option>
          <option value="production" disabled={!productionAllowed}>
            Produkce
          </option>
        </select>
      </Field>
      <Field label="Hlavička účtenky" hint="Jméno, adresa provozovny, IČO – tiskne se na účtenku.">
        <textarea className={`${input} min-h-24`} name="receiptHeader" defaultValue={profile.receiptHeader} maxLength={500} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="receiptShowPok" defaultChecked={profile.receiptShowPok} className="h-5 w-5 accent-teal-700" />
        Tisknout na účtenku kód POK
      </label>
      <Result state={state} />
      <button className={btn.primary} disabled={pending}>
        Uložit
      </button>
    </form>
  );
}

export function CertificateForm() {
  const [state, action, pending] = useActionState(uploadCertificateAction, null);
  return (
    <form action={action} className="space-y-3">
      <Field label="Soubor certifikátu (.p12)">
        <input className={`${input} py-2`} type="file" name="certificate" accept=".p12,.pfx,application/x-pkcs12" required />
      </Field>
      <Field label="Heslo k certifikátu">
        <input className={input} type="password" name="password" autoComplete="off" required />
      </Field>
      <Result state={state} />
      <button className={btn.primary} disabled={pending}>
        {pending ? "Kontroluji…" : "Nahrát a ověřit"}
      </button>
    </form>
  );
}

export function TestConnection() {
  const [state, setState] = useState<Awaited<ReturnType<typeof testConnectionAction>> | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <button className={btn.secondary} disabled={pending} onClick={() => startTransition(async () => setState(await testConnectionAction()))}>
        {pending ? "Odesílám…" : "Otestovat spojení"}
      </button>
      <Result state={state} />
      {state?.details && <pre className="whitespace-pre-wrap text-xs text-zinc-500">{state.details}</pre>}
    </div>
  );
}
