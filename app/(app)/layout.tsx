import Link from "next/link";
import { getProfile } from "@/lib/server/eet-service";
import { failedCount, overduePending } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { daysUntil, formatPragueDisplay } from "@/lib/time";
import { Alert, EnvBadge } from "../ui";
import { signOutAction } from "./actions";
import { NavLinks } from "./nav-links";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const [profile, overdue, failed] = await Promise.all([getProfile(user.id), overduePending(user.id), failedCount(user.id)]);
  const certDaysLeft = profile?.certValidTo ? daysUntil(profile.certValidTo) : null;

  return (
    <div className="flex flex-1 flex-col">
      <header className="no-print sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 pt-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold">{user.name}</span>
            {profile && <EnvBadge env={profile.environment} />}
          </div>
          <form action={signOutAction}>
            <button className="text-sm text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">Odhlásit</button>
          </form>
        </div>
        <NavLinks />
      </header>

      <div className="no-print mx-auto w-full max-w-3xl space-y-2 px-4 pt-3 empty:hidden">
        {!profile?.hasCertificate && (
          <Alert tone="info">
            Pro evidenci tržeb vyplňte údaje a nahrajte certifikát v{" "}
            <Link href="/settings" className="font-semibold underline">
              Nastavení
            </Link>
            .
          </Alert>
        )}
        {overdue.count > 0 && (
          <Alert tone="error">
            <strong>{overdue.count}</strong> {overdue.count === 1 ? "tržba čeká" : "tržeb čeká"} na odeslání do EET déle než 24 hodin
            {overdue.oldest && <> (nejstarší z {formatPragueDisplay(overdue.oldest)})</>}. Zákon vyžaduje dodatečné odeslání
            nejpozději do 48 hodin.{" "}
            <Link href="/sales?status=pending&range=all" className="font-semibold underline">
              Zobrazit
            </Link>
          </Alert>
        )}
        {failed > 0 && (
          <Alert tone="error">
            {failed === 1 ? "1 tržbu" : `${failed} tržeb`} EET odmítlo.{" "}
            <Link href="/sales?status=failed_permanent&range=all" className="font-semibold underline">
              Zobrazit
            </Link>
          </Alert>
        )}
        {certDaysLeft !== null && certDaysLeft <= 30 && (
          <Alert tone={certDaysLeft < 0 ? "error" : "warn"}>
            {certDaysLeft < 0
              ? "Platnost certifikátu pro EET skončila. Tržby nelze odesílat."
              : `Certifikát pro EET vyprší za ${certDaysLeft} ${certDaysLeft === 1 ? "den" : certDaysLeft < 5 ? "dny" : "dní"}.`}{" "}
            Nový vygenerujete v portálu MOJE daně (DIS+) a nahrajete v{" "}
            <Link href="/settings" className="font-semibold underline">
              Nastavení
            </Link>
            .
          </Alert>
        )}
      </div>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-4">{children}</main>
    </div>
  );
}
