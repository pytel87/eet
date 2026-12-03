import type { Metadata } from "next";
import Link from "next/link";
import { resolveFilter } from "@/lib/sales-filter";
import { listSales, salesTotals } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatCzk, formatDay, formatPragueDisplay } from "@/lib/time";
import { Card, EnvBadge, PAYMENT_LABEL, PageTitle, StatusBadge, btn, input } from "../../ui";

export const metadata: Metadata = { title: "Tržby" };

const RANGE_LABEL = { today: "Dnes", yesterday: "Včera", month: "Tento měsíc", prevmonth: "Minulý měsíc", all: "Vše" } as const;
const STATUS_OPTIONS = [
  ["", "Všechny stavy"],
  ["confirmed", "Zaevidováno"],
  ["pending", "Čeká na odeslání"],
  ["failed_permanent", "Chyba"],
] as const;

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const user = await requireUser();
  const f = resolveFilter(await searchParams);
  const [rows, totals] = await Promise.all([listSales(user.id, f), salesTotals(user.id, f)]);
  const link = (range: string) => `/sales?${new URLSearchParams({ range, ...(f.status ? { status: f.status } : {}) })}`;

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          <a href={`/api/export?${f.query}`} className={btn.small}>
            Export CSV
          </a>
        }
      >
        Tržby
      </PageTitle>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {Object.entries(RANGE_LABEL).map(([r, label]) => (
          <Link
            key={r}
            href={link(r)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ${
              f.range === r ? "bg-teal-700 text-white" : "bg-white text-zinc-700 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <form className="grid grid-cols-2 gap-2 sm:grid-cols-4" action="/sales">
        <input type="hidden" name="range" value="custom" />
        <input className={input} type="date" name="from" defaultValue={f.fromDay} aria-label="Od" />
        <input className={input} type="date" name="to" defaultValue={f.toDay} aria-label="Do" />
        <select className={input} name="status" defaultValue={f.status ?? ""} aria-label="Stav">
          {STATUS_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button className={btn.secondary}>Filtrovat</button>
      </form>

      <Card>
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-zinc-500">
            {f.fromDay === f.toDay ? formatDay(f.fromDay) : `${formatDay(f.fromDay)} – ${formatDay(f.toDay)}`}
            {" · "}
            {totals.count} {totals.count === 1 ? "tržba" : totals.count >= 2 && totals.count <= 4 ? "tržby" : "tržeb"}
          </span>
          <span className="text-2xl font-bold tabular-nums">{formatCzk(totals.total)}</span>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
          {(["cash", "card", "qr"] as const).map((m) => (
            <div key={m} className="rounded-xl bg-zinc-50 p-2 dark:bg-zinc-800">
              <dt className="text-zinc-500">{PAYMENT_LABEL[m]}</dt>
              <dd className="font-semibold tabular-nums">{formatCzk(totals.byMethod[m].total)}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-zinc-500">Žádné tržby.</p>
      ) : (
        <ul className="divide-y divide-zinc-200 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {rows.map((s) => (
            <li key={s.id}>
              <Link href={`/sales/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    {s.receiptNo} <EnvBadge env={s.eetEnvironment} />
                  </div>
                  <div className="text-xs text-zinc-500">
                    {formatPragueDisplay(s.soldAt)} · {PAYMENT_LABEL[s.paymentMethod]}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-semibold tabular-nums">{formatCzk(s.totalCzk)}</div>
                  <StatusBadge status={s.eetStatus} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
