import { ArrowLeft, Printer, Undo2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSale, getSubmissions } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatCzk, formatPragueDisplay } from "@/lib/time";
import {
  Alert,
  Card,
  CardHeader,
  DescList,
  EnvBadge,
  PAYMENT_LABEL,
  REFUND_LABEL,
  StatusBadge,
  StornoBadge,
  btn,
} from "../../../ui";
import { CustomerCard } from "./customer-card";
import { ResendButton } from "./resend-button";

export const metadata: Metadata = { title: "Detail tržby" };

export default async function SaleDetailPage({ params }: PageProps<"/sales/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const sale = await getSale(user.id, id);
  if (!sale) notFound();
  const submissions = await getSubmissions(user.id, sale.id);
  const isStorno = !!sale.stornoOfSaleId;
  const refunded = sale.stornos.reduce((s, x) => s + Number(x.totalCzk), 0);

  return (
    <div>
      <Link href="/sales" className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200">
        <ArrowLeft className="h-4 w-4" /> Tržby
      </Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {isStorno ? "Storno" : "Účtenka"} {sale.receiptNo}
          </h1>
          <StatusBadge status={sale.eetStatus} />
          <EnvBadge env={sale.eetEnvironment} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/receipt/${sale.id}`} className={btn.secondary}>
            <Printer className="h-4 w-4" /> Účtenka
          </Link>
          {sale.refundable && (
            <Link href={`/sales/${sale.id}/storno`} className={btn.danger}>
              <Undo2 className="h-4 w-4" /> Storno / vrácení
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-6">
          {isStorno && sale.original && (
            <Alert tone="info">
              Toto je storno k účtence{" "}
              <Link href={`/sales/${sale.original.id}`} className="font-semibold underline">
                {sale.original.receiptNo}
              </Link>
              .{sale.note && <> Důvod: {sale.note}</>}
            </Alert>
          )}
          {sale.stornos.length > 0 && (
            <Alert tone="warn">
              {refunded + Number(sale.totalCzk) <= 0 ? "Tržba byla celá stornována" : `Vráceno ${formatCzk(-refunded)}`}:{" "}
              {sale.stornos.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && ", "}
                  <Link href={`/sales/${s.id}`} className="font-semibold underline">
                    {s.receiptNo}
                  </Link>{" "}
                  ({formatCzk(s.totalCzk)})
                </span>
              ))}
            </Alert>
          )}

          <Card>
            <CardHeader title="Položky" />
            <table className="w-full text-sm">
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {sale.items.map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium">{i.nameSnapshot}</div>
                      {i.refundedQty > 0 && <div className="text-xs text-rose-700">vráceno {i.refundedQty} ks</div>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right text-zinc-500 tabular-nums">
                      {i.qty} × {formatCzk(i.unitPriceCzk)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-medium tabular-nums">{formatCzk(Number(i.unitPriceCzk) * i.qty)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-zinc-200 dark:border-zinc-800">
                  <td className="px-5 py-3 font-semibold" colSpan={2}>
                    Celkem
                  </td>
                  <td className={`px-5 py-3 text-right text-lg font-bold tabular-nums ${isStorno ? "text-rose-700" : ""}`}>{formatCzk(sale.totalCzk)}</td>
                </tr>
              </tfoot>
            </table>
          </Card>

          <Card>
            <CardHeader title="Historie odeslání do EET" description="Každý pokus o odeslání včetně odpovědi Finanční správy." />
            {submissions.length === 0 ? (
              <p className="px-5 py-4 text-sm text-zinc-500">Zatím neodesláno.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
                {submissions.map((s) => (
                  <li key={s.id} className="px-5 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {formatPragueDisplay(s.sentAt)} · {s.firstSend ? "první odeslání" : "opakované odeslání"}
                      </span>
                      <Link href={`/submissions/${s.id}`} className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400">
                        Zobrazit XML
                      </Link>
                    </div>
                    <div className="mt-0.5 text-zinc-600 dark:text-zinc-400">
                      {s.responseKind === "ok"
                        ? `POK ${s.pok}${s.signatureValid ? " · podpis FS ověřen" : ""}`
                        : s.responseKind === "error"
                          ? `Chyba ${s.errorCode}: ${s.errorText}`
                          : s.errorText}
                    </div>
                    {s.responseKind === "ok" && !s.signatureValid && s.errorText && <div className="text-red-700">{s.errorText}</div>}
                    <div className="mt-0.5 text-xs text-zinc-400">
                      HTTP {s.httpStatus ?? "–"} · {s.durationMs} ms · X-Global-Transaction-Id {s.xGlobalTransactionId ?? "–"}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Souhrn" />
            <div className="px-5 py-2">
              <DescList
                items={[
                  ["Datum", formatPragueDisplay(sale.soldAt)],
                  [isStorno ? "Vráceno" : "Platba", (isStorno ? REFUND_LABEL : PAYMENT_LABEL)[sale.paymentMethod]],
                  ["DIČ", sale.eic],
                  ["Provozovna / pokladna", `${sale.idJednotky} / ${sale.idPokl}`],
                  ...(sale.eetConfirmedAt ? [["Zaevidováno", formatPragueDisplay(sale.eetConfirmedAt)] as [string, string]] : []),
                  ...(!isStorno && sale.note ? [["Poznámka", sale.note] as [string, string]] : []),
                ]}
              />
              {sale.pok && (
                <div className="border-t border-zinc-100 py-3 dark:border-zinc-800">
                  <div className="text-xs uppercase tracking-wide text-zinc-500">POK</div>
                  <div className="break-all font-mono text-xs">{sale.pok}</div>
                </div>
              )}
            </div>
          </Card>

          <CustomerCard saleId={sale.id} name={sale.customerName} id={sale.customerId} />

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
                <div className="mt-1 text-xs">Další automatický pokus: {formatPragueDisplay(sale.eetNextAttemptAt)}</div>
              )}
            </Alert>
          )}
          {sale.eetStatus === "pending" && <ResendButton saleId={sale.id} />}
          {isStorno && <StornoBadge>Záporná tržba – evidována jako storno</StornoBadge>}
        </div>
      </div>
    </div>
  );
}
