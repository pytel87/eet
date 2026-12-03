import type { Metadata } from "next";
import Link from "next/link";
import { getProfile, productionAllowed } from "@/lib/server/eet-service";
import { lastTestSubmissions } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatPragueDisplay } from "@/lib/time";
import { Card, PageTitle } from "../../ui";
import { CertificateForm, SettingsForm, TestConnection } from "./settings-forms";

export const metadata: Metadata = { title: "Nastavení" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [profile, tests] = await Promise.all([getProfile(user.id), lastTestSubmissions(user.id)]);
  const playgroundCert = profile?.certSubject?.includes("playground") ?? false;

  return (
    <div className="space-y-4">
      <PageTitle>Nastavení EET</PageTitle>

      <Card>
        <h2 className="mb-3 font-semibold">1. Údaje poplatníka</h2>
        <SettingsForm
          profile={{
            eic: profile?.eic ?? "",
            idJednotky: profile?.idJednotky ?? "",
            idPokl: profile?.idPokl ?? "HYG1",
            environment: profile?.environment ?? "playground",
            receiptHeader: profile?.receiptHeader ?? "",
            receiptShowPok: profile?.receiptShowPok ?? true,
          }}
          productionAllowed={productionAllowed()}
        />
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">2. Pokladní certifikát</h2>
        <p className="mb-3 text-sm text-zinc-500">
          Soubor .p12 vygenerujete v portálu MOJE daně → DIS+. Ukládá se zašifrovaný.
        </p>
        {profile?.hasCertificate && profile.certValidTo && (
          <div className="mb-3 rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800">
            <div className="font-medium">Nahraný certifikát</div>
            <div className="break-words text-zinc-600 dark:text-zinc-400">{profile.certSubject}</div>
            <div className="mt-1">
              Platný {profile.certValidFrom?.toLocaleDateString("cs-CZ")} – {profile.certValidTo.toLocaleDateString("cs-CZ")}
            </div>
            {profile.environment === "production" && playgroundCert && (
              <p className="mt-2 font-medium text-red-700 dark:text-red-400">
                Toto je testovací certifikát, produkční EET jej odmítne. Nahrajte produkční certifikát.
              </p>
            )}
          </div>
        )}
        {profile ? <CertificateForm /> : <p className="text-sm text-zinc-500">Nejdřív uložte údaje poplatníka.</p>}
      </Card>

      {profile?.hasCertificate && (
        <Card>
          <h2 className="mb-1 font-semibold">3. Test spojení</h2>
          <p className="mb-3 text-sm text-zinc-500">
            Odešle zprávu v ověřovacím režimu – EET ji zkontroluje, ale nezaeviduje.
          </p>
          <TestConnection />
          {tests.length > 0 && (
            <ul className="mt-4 space-y-1 text-sm">
              {tests.map((t) => (
                <li key={t.id} className="flex flex-wrap gap-x-2 text-zinc-600 dark:text-zinc-400">
                  <span>{formatPragueDisplay(t.sentAt)}</span>
                  <span>{t.environment === "playground" ? "Playground" : "Produkce"}</span>
                  <span className={t.errorCode === 0 ? "text-emerald-700" : "text-red-700"}>
                    {t.errorCode === 0 ? "OK" : (t.errorText ?? t.responseKind)}
                  </span>
                  <Link className="underline" href={`/submissions/${t.id}`}>
                    detail
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
