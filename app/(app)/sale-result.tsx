"use client";

import { AlertTriangle, CheckCircle2, Clock, Printer } from "lucide-react";
import Link from "next/link";
import { formatIban } from "@/lib/qr-platba";
import { formatCzk } from "@/lib/time";
import { btn } from "../ui";
import type { CreateSaleResult } from "./actions";

export function SaleResult({
  result,
  onNew,
  storno = false,
}: {
  result: Extract<CreateSaleResult, { ok: true }>;
  onNew?: () => void;
  storno?: boolean;
}) {
  const { eet, qr } = result;
  const tone =
    eet.status === "confirmed"
      ? { box: "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950", title: "Zaevidováno v EET", Icon: CheckCircle2, icon: "text-emerald-600" }
      : eet.status === "failed_permanent"
        ? { box: "border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950", title: "EET tržbu odmítlo", Icon: AlertTriangle, icon: "text-red-600" }
        : { box: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950", title: "Uloženo, do EET se odešle automaticky", Icon: Clock, icon: "text-amber-600" };

  const status = (
    <div className={`rounded-xl border p-5 ${tone.box}`}>
      <div className="flex items-start gap-3">
        <tone.Icon className={`mt-0.5 h-7 w-7 shrink-0 ${tone.icon}`} />
        <div className="min-w-0">
          <div className="text-lg font-semibold">
            {storno ? "Storno: " : ""}
            {tone.title}
          </div>
          <div className="text-sm text-zinc-600 dark:text-zinc-400">
            {storno ? "Storno účtenka" : "Účtenka"} {result.receiptNo} · <span className="tabular-nums">{formatCzk(result.totalCzk)}</span>
          </div>
          {eet.status === "confirmed" && (
            <div className="mt-3">
              <div className="text-xs uppercase tracking-wide text-zinc-500">POK</div>
              <div className="break-all font-mono text-sm">{eet.pok}</div>
            </div>
          )}
          {eet.status === "confirmed" && eet.warnings.length > 0 && (
            <ul className="mt-3 list-disc pl-5 text-sm text-amber-800 dark:text-amber-300">
              {eet.warnings.map((w) => (
                <li key={w.code}>
                  Varování {w.code}: {w.text}
                </li>
              ))}
            </ul>
          )}
          {(eet.status === "pending" || eet.status === "failed_permanent") && <p className="mt-2 text-sm">{eet.message}</p>}
          {eet.status === "busy" && <p className="mt-2 text-sm">Tržba se právě odesílá.</p>}
        </div>
      </div>
    </div>
  );

  const actions = (
    <div className="flex flex-wrap gap-2">
      <Link href={`/receipt/${result.saleId}`} className={btn.secondary}>
        <Printer className="h-4 w-4" /> Účtenka
      </Link>
      <Link href={`/sales/${result.saleId}`} className={btn.secondary}>
        Detail
      </Link>
      {onNew && (
        <button type="button" autoFocus className={`${btn.primary} flex-1 sm:flex-none`} onClick={onNew}>
          Nový prodej
        </button>
      )}
    </div>
  );

  if (!qr)
    return (
      <div className="mx-auto max-w-xl space-y-4 py-4">
        {status}
        {actions}
      </div>
    );

  return (
    <div className="mx-auto grid max-w-4xl gap-6 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="text-sm font-medium text-zinc-500">Naskenujte v bankovní aplikaci</div>
        <div className="mt-1 text-3xl font-bold tabular-nums">{formatCzk(qr.amountCzk)}</div>
        <div
          className="mx-auto my-5 aspect-square w-full max-w-72 rounded-lg bg-white p-3 [&>svg]:h-full [&>svg]:w-full"
          dangerouslySetInnerHTML={{ __html: qr.svg }}
        />
        <div className="space-y-0.5 text-xs text-zinc-500">
          <div className="font-mono">{formatIban(qr.iban)}</div>
          {qr.vs && <div>VS {qr.vs}</div>}
        </div>
      </div>
      <div className="space-y-4">
        {status}
        {actions}
      </div>
    </div>
  );
}
