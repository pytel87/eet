"use client";

import { useActionState, useState, useTransition } from "react";
import { plural } from "@/lib/money";
import { Card, Field, Select, SettingsSection, btn, input } from "../../ui";
import {
  deletePlaygroundDataAction,
  saveSettingsAction,
  testConnectionAction,
  uploadCertificateAction,
  type FormState,
} from "../actions";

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
  bankAccount: string;
};

export function SettingsForm({ profile, productionAllowed }: { profile: Profile; productionAllowed: boolean }) {
  const [state, action, pending] = useActionState(saveSettingsAction, null);
  return (
    <form action={action}>
      <SettingsSection title="Údaje pro EET" description="Musí odpovídat registraci v portálu MOJE daně (DIS+) a certifikátu.">
        <Card className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="DIČ / EIČ" hint="Např. CZ1234567890">
              <input className={input} name="eic" defaultValue={profile.eic} required autoCapitalize="characters" />
            </Field>
            <Field label="Číslo provozovny" hint="Přidělené v DIS+">
              <input className={input} name="idJednotky" defaultValue={profile.idJednotky} required inputMode="numeric" />
            </Field>
            <Field label="Označení pokladny" hint="Libovolné, např. HYG1">
              <input className={input} name="idPokl" defaultValue={profile.idPokl} required maxLength={20} />
            </Field>
          </div>
          <Field
            label="Prostředí"
            hint={productionAllowed ? "Testovací prostředí nic neeviduje naostro." : "Produkce je v tomto nasazení zatím vypnutá."}
          >
            <Select className="sm:w-80" name="environment" defaultValue={profile.environment}>
              <option value="playground">Testovací (Playground)</option>
              <option value="production" disabled={!productionAllowed}>
                Produkce
              </option>
            </Select>
          </Field>
        </Card>
      </SettingsSection>

      <SettingsSection title="Účtenka a QR platby" description="Hlavička se tiskne na každou účtenku. Bankovní účet se použije v QR kódu pro platbu.">
        <Card className="space-y-4 p-5">
          <Field label="Hlavička účtenky" hint="Jméno, adresa provozovny, IČO. První řádek se použije i jako příjemce QR platby.">
            <textarea className={`${input} min-h-28`} name="receiptHeader" defaultValue={profile.receiptHeader} maxLength={500} />
          </Field>
          <Field label="Bankovní účet pro QR platby" hint="Např. 19-2000145399/0800 nebo IBAN">
            <input className={`${input} sm:w-96!`} name="bankAccount" defaultValue={profile.bankAccount} maxLength={50} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="receiptShowPok" defaultChecked={profile.receiptShowPok} className="h-4 w-4 accent-teal-700" />
            Tisknout na účtenku kód POK
          </label>
        </Card>
        <div className="mt-4 flex items-center gap-4">
          <button className={btn.primary} disabled={pending}>
            {pending ? "Ukládám…" : "Uložit nastavení"}
          </button>
          <Result state={state} />
        </div>
      </SettingsSection>
    </form>
  );
}

export function CertificateForm() {
  const [state, action, pending] = useActionState(uploadCertificateAction, null);
  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Soubor certifikátu (.p12)">
          <input
            className={`${input} py-1.5 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:py-1 file:text-sm file:font-medium dark:file:bg-zinc-800 dark:file:text-zinc-200`}
            type="file"
            name="certificate"
            accept=".p12,.pfx,application/x-pkcs12"
            required
          />
        </Field>
        <Field label="Heslo k certifikátu">
          <input className={input} type="password" name="password" autoComplete="off" required />
        </Field>
      </div>
      <div className="flex items-center gap-4">
        <button className={btn.primary} disabled={pending}>
          {pending ? "Kontroluji…" : "Nahrát a ověřit"}
        </button>
        <Result state={state} />
      </div>
    </form>
  );
}

export function TestConnection() {
  const [state, setState] = useState<Awaited<ReturnType<typeof testConnectionAction>> | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-4">
        <button className={btn.secondary} disabled={pending} onClick={() => startTransition(async () => setState(await testConnectionAction()))}>
          {pending ? "Odesílám…" : "Otestovat spojení"}
        </button>
        <Result state={state} />
      </div>
      {state?.details && <pre className="whitespace-pre-wrap text-xs text-zinc-500">{state.details}</pre>}
    </div>
  );
}

export function DeletePlaygroundData({ count }: { count: number }) {
  const [state, setState] = useState<FormState>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-4">
      <button
        className={btn.danger}
        disabled={pending || count === 0}
        onClick={() => {
          if (
            window.confirm(
              `Smazat ${plural(count, ["testovací tržbu", "testovací tržby", "testovacích tržeb"])} včetně storen a zpráv EET? Produkční tržby zůstanou beze změny. Akci nelze vrátit.`,
            )
          )
            startTransition(async () => setState(await deletePlaygroundDataAction()));
        }}
      >
        {pending ? "Mažu…" : "Smazat testovací data"}
      </button>
      <Result state={state} />
    </div>
  );
}
