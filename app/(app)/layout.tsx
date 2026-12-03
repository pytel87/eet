import Link from "next/link";
import { getProfile } from "@/lib/server/eet-service";
import { failedCount, overduePending } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { daysUntil, formatPragueDisplay } from "@/lib/time";
import { Alert } from "../ui";
import { signOutAction } from "./actions";
import { MobileNav, SidebarNav } from "./nav-links";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const profile = await getProfile(user.id);
  // Alerts only concern the environment the user currently works in.
  const [overdue, failed] = await Promise.all([overduePending(user.id, profile?.environment), failedCount(user.id, profile?.environment)]);
  const certDaysLeft = profile?.certValidTo ? daysUntil(profile.certValidTo) : null;
  const env = profile?.environment ?? "playground";

  const alerts = (
    <>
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
          {overdue.oldest && <> (nejstarší z {formatPragueDisplay(overdue.oldest)})</>}. Zákon vyžaduje dodatečné odeslání nejpozději do
          48 hodin.{" "}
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
    </>
  );

  return (
    <div className="flex min-h-screen flex-1 flex-col lg:flex-row">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-zinc-200 bg-white lg:flex dark:border-zinc-800 dark:bg-zinc-950">
        <div className="flex items-center gap-2.5 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-8 w-8" />
          <div>
            <div className="text-[15px] font-semibold leading-tight">Pokladna EET</div>
            <div className="text-xs text-zinc-500">Dentální hygiena</div>
          </div>
        </div>
        <SidebarNav />
        <div className="mt-auto border-t border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-zinc-500">{user.email}</div>
          <div className="mt-3 flex items-center justify-between">
            <EnvPill env={env} />
            <form action={signOutAction}>
              <button className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200">Odhlásit</button>
            </form>
          </div>
        </div>
      </aside>

      <header className="no-print sticky top-0 z-20 border-b border-zinc-200 bg-white/95 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="flex items-center justify-between px-4 pt-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="font-semibold">{user.name}</span>
            <EnvPill env={env} />
          </div>
          <form action={signOutAction}>
            <button className="text-sm text-zinc-500">Odhlásit</button>
          </form>
        </div>
        <MobileNav />
      </header>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print mx-auto w-full max-w-6xl space-y-2 px-4 pt-4 empty:hidden lg:px-8 lg:pt-6">{alerts}</div>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}

function EnvPill({ env }: { env: string }) {
  return env === "playground" ? (
    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300">
      Testovací režim
    </span>
  ) : (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
      Produkce
    </span>
  );
}
