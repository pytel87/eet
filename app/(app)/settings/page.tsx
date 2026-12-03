import type { Metadata } from "next";
import Link from "next/link";
import { formatAccount } from "@/lib/qr-platba";
import { getProfile, productionAllowed } from "@/lib/server/eet-service";
import { lastTestSubmissions, salesCountByEnvironment } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatPragueDisplay } from "@/lib/time";
import { Card, PageHeader, SettingsSection as Section } from "../../ui";
import { CertificateForm, DeletePlaygroundData, SettingsForm, TestConnection } from "./settings-forms";

export const metadata: Metadata = { title: "Nastavení" };

export default async function SettingsPage() {
  const user = await requireUser();
  const [profile, tests, counts] = await Promise.all([getProfile(user.id), lastTestSubmissions(user.id), salesCountByEnvironment(user.id)]);
  const playgroundCert = profile?.certSubject?.includes("playground") ?? false;

  return (
    <div className="max-w-5xl">
      <PageHeader title="Nastavení" description="Údaje pro evidenci tržeb, účtenku a QR platby." />

      <SettingsForm
        profile={{
          eic: profile?.eic ?? "",
          idJednotky: profile?.idJednotky ?? "",
          idPokl: profile?.idPokl ?? "HYG1",
          environment: profile?.environment ?? "playground",
          receiptHeader: profile?.receiptHeader ?? "",
          receiptShowPok: profile?.receiptShowPok ?? true,
          bankAccount: profile?.bankIban ? formatAccount(profile.bankIban) : "",
        }}
        productionAllowed={productionAllowed()}
      />

      <Section
        title="Pokladní certifikát"
        description={<>Soubor .p12 vygenerujete v portálu MOJE daně → DIS+. Ukládá se zašifrovaný, heslo se nikde nezobrazuje.</>}
      >
        <Card className="p-5">
          {profile?.hasCertificate && profile.certValidTo && (
            <div className="mb-5 rounded-lg bg-zinc-50 p-4 text-sm dark:bg-zinc-800">
              <div className="font-medium">Nahraný certifikát</div>
              <div className="mt-1 break-words text-zinc-600 dark:text-zinc-400">{profile.certSubject}</div>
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
          {profile ? <CertificateForm /> : <p className="text-sm text-zinc-500">Nejdřív uložte údaje poplatníka výše.</p>}
        </Card>
      </Section>

      {profile?.hasCertificate && (
        <Section title="Test spojení" description="Odešle zprávu v ověřovacím režimu – EET ji zkontroluje, ale nezaeviduje.">
          <Card className="p-5">
            <TestConnection />
            {tests.length > 0 && (
              <table className="mt-5 w-full text-sm">
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {tests.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 pr-3 text-zinc-500">{formatPragueDisplay(t.sentAt)}</td>
                      <td className="py-2 pr-3">{t.environment === "playground" ? "Testovací" : "Produkce"}</td>
                      <td className={`py-2 pr-3 ${t.errorCode === 0 ? "text-emerald-700" : "text-red-700"}`}>
                        {t.errorCode === 0 ? "OK" : (t.errorText ?? t.responseKind)}
                      </td>
                      <td className="py-2 text-right">
                        <Link className="text-teal-700 hover:underline dark:text-teal-400" href={`/submissions/${t.id}`}>
                          XML
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </Section>
      )}

      <Section
        title="Testovací data"
        description="Tržby z testovacího prostředí (Playground) nejsou skutečně zaevidované. Před přechodem do produkce je můžete smazat."
      >
        <Card className="space-y-3 p-5">
          <p className="text-sm">
            {counts.playground > 0 ? (
              <>
                Testovacích tržeb: <strong>{counts.playground}</strong>
              </>
            ) : (
              "Žádné testovací tržby."
            )}
            {counts.production > 0 && <> · produkčních: {counts.production} (zůstanou zachované)</>}
          </p>
          <p className="text-sm text-zinc-500">
            Smaže testovací tržby, jejich storna a zprávy EET. Pokud v daném roce ještě nemáte produkční tržbu, číslování účtenek začne
            znovu od …/0001.
          </p>
          <DeletePlaygroundData count={counts.playground} />
        </Card>
      </Section>
    </div>
  );
}
