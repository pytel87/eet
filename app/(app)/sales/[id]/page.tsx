import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSale, getSubmissions } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatCzk, formatPragueDisplay } from "@/lib/time";
import { Alert, Card, EnvBadge, PAYMENT_LABEL, PageTitle, StatusBadge, btn } from "../../../ui";
import { ResendButton } from "./resend-button";

export const metadata: Metadata = { title: "Detail tržby" };

export default async function SaleDetailPage({ params }: PageProps<"/sales/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sale = await getSale(user.id, id);
  if (!sale) notFound();
  const submissions = await getSubmissions(user.id, sale.id);

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          <Link href={`/receipt/${sale.id}`} className={btn.small}>
            Účtenka
          </Link>
        }
      >
        {sale.receiptNo}
      </PageTitle>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <StatusBadge status={sale.eetStatus} />
            <EnvBadge env={sale.eetEnvironment} />
          </div>
          <span className="text-2xl font-bold tabular-nums">{formatCzk(sale.totalCzk)}</span>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-500">Datum</dt>
          <dd>{formatPragueDisplay(sale.soldAt)}</dd>
          <dt className="text-zinc-500">Platba</dt>
          <dd>{PAYMENT_LABEL[sale.paymentMethod]}</dd>
          <dt className="text-zinc-500">EIČ / provozovna / pokladna</dt>
          <dd>
            {sale.eic} / {sale.idJednotky} / {sale.idPokl}
          </dd>
          {sale.pok && (
            <>
              <dt className="text-zinc-500">POK</dt>
              <dd className="break-all font-mono text-xs">{sale.pok}</dd>
            </>
          )}
          {sale.eetConfirmedAt && (
            <>
              <dt className="text-zinc-500">Zaevidováno</dt>
              <dd>{formatPragueDisplay(sale.eetConfirmedAt)}</dd>
            </>
          )}
        </dl>
        {sale.eetWarnings && sale.eetWarnings.length > 0 && (
          <Alert tone="warn">
            {sale.eetWarnings.map((w) => (
              <div key={w.code}>
                Varování {w.code}: {w.text}
              </div>
            ))}
          </Alert>
        )}
        {sale.eetStatus !== "confirmed" && sale.eetLastError && (
          <Alert tone={sale.eetStatus === "failed_permanent" ? "error" : "warn"}>
            {sale.eetLastError}
            {sale.eetStatus === "pending" && sale.eetNextAttemptAt && (
              <div className="mt-1 text-xs">Další pokus: {formatPragueDisplay(sale.eetNextAttemptAt)}</div>
            )}
          </Alert>
        )}
        {sale.eetStatus === "pending" && <ResendButton saleId={sale.id} />}
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Položky</h2>
        <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
          {sale.items.map((i) => (
            <li key={i.id} className="flex justify-between gap-2 py-1.5">
              <span>
                {i.qty} × {i.nameSnapshot}
              </span>
              <span className="tabular-nums">{formatCzk(Number(i.unitPriceCzk) * i.qty)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Historie odeslání do EET</h2>
        {submissions.length === 0 ? (
          <p className="text-sm text-zinc-500">Zatím neodesláno.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {submissions.map((s) => (
              <li key={s.id} className="rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {formatPragueDisplay(s.sentAt)} · {s.firstSend ? "první odeslání" : "opakované"}
                  </span>
                  <Link href={`/submissions/${s.id}`} className="text-teal-700 underline dark:text-teal-400">
                    XML
                  </Link>
                </div>
                <div className="text-zinc-600 dark:text-zinc-400">
                  {s.responseKind === "ok"
                    ? `POK ${s.pok}${s.signatureValid ? " (podpis FS ověřen)" : ""}`
                    : s.responseKind === "error"
                      ? `Chyba ${s.errorCode}: ${s.errorText}`
                      : s.errorText}
                  {s.responseKind === "ok" && !s.signatureValid && s.errorText && <div className="text-red-700">{s.errorText}</div>}
                </div>
                <div className="text-xs text-zinc-500">
                  HTTP {s.httpStatus ?? "–"} · {s.durationMs} ms · X-Global-Transaction-Id {s.xGlobalTransactionId ?? "–"}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
