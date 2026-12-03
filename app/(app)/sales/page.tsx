import { Download, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { effectiveEnvironment, resolveFilter } from "@/lib/sales-filter";
import { getProfile } from "@/lib/server/eet-service";
import { listSales, salesCountByEnvironment, salesTotals } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatCzk, formatDay, formatPragueDisplay } from "@/lib/time";
import { EnvBadge, PAYMENT_LABEL, PageHeader, REFUND_LABEL, Select, Stat, StatusBadge, StornoBadge, btn, input } from "../../ui";

export const metadata: Metadata = { title: "Tržby" };

const RANGE_LABEL = { today: "Dnes", yesterday: "Včera", month: "Tento měsíc", prevmonth: "Minulý měsíc", all: "Vše" } as const;
const STATUS_OPTIONS = [
  ["", "Všechny stavy"],
  ["confirmed", "Zaevidováno"],
  ["pending", "Čeká na odeslání"],
  ["failed_permanent", "Odmítnuto"],
] as const;

const plural = (n: number) => (n === 1 ? "tržba" : n >= 2 && n <= 4 ? "tržby" : "tržeb");

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const user = await requireUser();
  const resolved = resolveFilter(await searchParams);
  const [profile, counts] = await Promise.all([getProfile(user.id), salesCountByEnvironment(user.id)]);
  const currentEnv = profile?.environment ?? "playground";
  const f = { ...resolved, environment: effectiveEnvironment(resolved, currentEnv) };
  const [rows, totals] = await Promise.all([listSales(user.id, f), salesTotals(user.id, f)]);
  const showEnvFilter = counts.playground > 0 && counts.production > 0;
  const link = (range: string) =>
    `/sales?${new URLSearchParams({
      range,
      ...(f.status ? { status: f.status } : {}),
      ...(f.qRaw ? { q: f.qRaw } : {}),
      ...(resolved.env ? { env: resolved.env } : {}),
    })}`;
  const period = f.fromDay === f.toDay ? formatDay(f.fromDay) : `${formatDay(f.fromDay)} – ${formatDay(f.toDay)}`;
  const stornoTotal = rows.filter((r) => r.stornoOfSaleId).reduce((s, r) => s + Number(r.totalCzk), 0);

  return (
    <div>
      <PageHeader
        title="Tržby"
        description={
          <>
            {period}
            {f.environment === "playground" && currentEnv === "production" && " · testovací tržby"}
            {!f.environment && " · produkční i testovací tržby"}
          </>
        }
        actions={
          <a href={`/api/export?${f.query}`} className={btn.secondary}>
            <Download className="h-4 w-4" /> Export CSV
          </a>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Celkem" value={formatCzk(totals.total)} sub={`${totals.count} ${plural(totals.count)}`} tone="accent" />
        <Stat label="Hotově" value={formatCzk(totals.byMethod.cash.total)} sub={`${totals.byMethod.cash.count}×`} />
        <Stat label="QR platby" value={formatCzk(totals.byMethod.qr.total)} sub={`${totals.byMethod.qr.count}×`} />
        <Stat
          label="Storna"
          value={formatCzk(stornoTotal)}
          sub={totals.byMethod.card.count ? `Kartou: ${formatCzk(totals.byMethod.card.total)}` : "v součtech již odečtena"}
        />
      </div>

      <div className="mb-4 flex flex-col gap-3">
        <div className="flex max-w-full gap-1 self-start overflow-x-auto rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
          {Object.entries(RANGE_LABEL).map(([r, label]) => (
            <Link
              key={r}
              href={link(r)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${
                f.range === r ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"
              }`}
            >
              {label}
            </Link>
          ))}
        </div>
        <form className="grid grid-cols-2 gap-2 sm:flex sm:items-center" action="/sales">
          <div className="relative col-span-2 sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input className={`${input} pl-9`} name="q" defaultValue={f.qRaw} placeholder="Odběratel nebo č. účtenky" aria-label="Hledat" />
          </div>
          <input type="hidden" name="range" value="custom" />
          <input className={`${input} sm:w-40!`} type="date" name="from" defaultValue={f.fromDay} aria-label="Od" />
          <input className={`${input} sm:w-40!`} type="date" name="to" defaultValue={f.toDay} aria-label="Do" />
          <Select className="sm:w-48" name="status" defaultValue={f.status ?? ""} aria-label="Stav">
            {STATUS_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          {showEnvFilter && (
            <Select className="sm:w-44" name="env" defaultValue={resolved.env ?? currentEnv} aria-label="Prostředí">
              <option value="production">Produkční tržby</option>
              <option value="playground">Testovací tržby</option>
              <option value="all">Produkční i testovací</option>
            </Select>
          )}
          <button className={btn.secondary}>Filtrovat</button>
        </form>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 py-16 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Za zvolené období nejsou žádné tržby.
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs md:block dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950">
                <tr>
                  <th className="px-4 py-3">Účtenka</th>
                  <th className="px-4 py-3">Datum</th>
                  <th className="px-4 py-3">Položky</th>
                  <th className="px-4 py-3">Platba</th>
                  <th className="px-4 py-3 text-right">Částka</th>
                  <th className="px-4 py-3">EET</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {rows.map((s) => (
                  <tr key={s.id} className="group relative hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                    <td className="whitespace-nowrap px-4 py-3 font-medium">
                      <Link href={`/sales/${s.id}`} className="after:absolute after:inset-0">
                        {s.receiptNo}
                      </Link>{" "}
                      <EnvBadge env={s.eetEnvironment} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-400">{formatPragueDisplay(s.soldAt)}</td>
                    <td className="max-w-xs px-4 py-3">
                      {s.stornoOfSaleId && (
                        <div className="mb-0.5">
                          <StornoBadge>Storno k {s.originalReceiptNo}</StornoBadge>
                        </div>
                      )}
                      <div className="truncate text-zinc-600 dark:text-zinc-400">{s.itemsSummary}</div>
                      {s.customer && <div className="truncate text-xs text-zinc-500">Odběratel: {s.customer.replace(/\s*\n\s*/g, ", ")}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{(s.stornoOfSaleId ? REFUND_LABEL : PAYMENT_LABEL)[s.paymentMethod]}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      <span className={`font-semibold ${s.stornoOfSaleId ? "text-rose-700 dark:text-rose-400" : ""}`}>{formatCzk(s.totalCzk)}</span>
                      {s.refundedCzk && <div className="text-xs text-rose-700 dark:text-rose-400">vráceno {formatCzk(s.refundedCzk)}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.eetStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone list */}
          <ul className="divide-y divide-zinc-200 overflow-hidden rounded-xl border border-zinc-200 bg-white md:hidden dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {rows.map((s) => (
              <li key={s.id}>
                <Link href={`/sales/${s.id}`} className="flex items-center gap-3 px-4 py-3 active:bg-zinc-50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-medium">
                      {s.receiptNo} {s.stornoOfSaleId && <StornoBadge />}
                    </div>
                    <div className="truncate text-xs text-zinc-500">
                      {formatPragueDisplay(s.soldAt)} · {(s.stornoOfSaleId ? REFUND_LABEL : PAYMENT_LABEL)[s.paymentMethod]}
                      {s.customer && ` · ${s.customer.split("\n")[0]}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-semibold tabular-nums ${s.stornoOfSaleId ? "text-rose-700" : ""}`}>{formatCzk(s.totalCzk)}</div>
                    <StatusBadge status={s.eetStatus} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
