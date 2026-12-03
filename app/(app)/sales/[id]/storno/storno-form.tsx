"use client";

import { Banknote, Landmark, Minus, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { formatHalere } from "@/lib/money";
import { Card, Field, btn, input } from "../../../../ui";
import { createStornoAction, type CreateSaleResult } from "../../../actions";
import { SaleResult } from "../../../sale-result";

type Item = { id: string; name: string; unitPriceHalere: number; remaining: number; refunded: number };

const METHODS = [
  { value: "cash", label: "Vráceno hotově", icon: Banknote },
  { value: "qr", label: "Vráceno na účet", icon: Landmark },
] as const;

export function StornoForm({ saleId, items, defaultMethod }: { saleId: string; items: Item[]; defaultMethod: "cash" | "qr" }) {
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(items.map((i) => [i.id, i.remaining])));
  const [method, setMethod] = useState<"cash" | "qr">(defaultMethod);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<CreateSaleResult | null>(null);
  const [pending, startTransition] = useTransition();

  const total = items.reduce((s, i) => s + i.unitPriceHalere * (qty[i.id] ?? 0), 0);
  const all = items.every((i) => qty[i.id] === i.remaining);
  const set = (id: string, v: number, max: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(max, v)) }));

  if (result?.ok) return <SaleResult result={result} storno />;

  function submit() {
    if (!window.confirm(`Opravdu stornovat ${formatHalere(total)}? Storno se ihned zaeviduje v EET.`)) return;
    startTransition(async () => {
      setResult(
        await createStornoAction(saleId, {
          items: items.filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ itemId: i.id, qty: qty[i.id] })),
          paymentMethod: method,
          note: note.trim() || undefined,
        }),
      );
    });
  }

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
          <h2 className="font-semibold">Co se vrací</h2>
          <button
            type="button"
            className="text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
            onClick={() => setQty(Object.fromEntries(items.map((i) => [i.id, all ? 0 : i.remaining])))}
          >
            {all ? "Zrušit výběr" : "Vybrat vše"}
          </button>
        </div>
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-4 px-5 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{i.name}</div>
                <div className="text-xs text-zinc-500">
                  {formatHalere(i.unitPriceHalere)} / ks · lze vrátit {i.remaining} ks{i.refunded > 0 && ` (už vráceno ${i.refunded})`}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" className={btn.icon} onClick={() => set(i.id, (qty[i.id] ?? 0) - 1, i.remaining)} aria-label="Ubrat">
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-8 text-center font-semibold tabular-nums">{qty[i.id] ?? 0}</span>
                <button type="button" className={btn.icon} onClick={() => set(i.id, (qty[i.id] ?? 0) + 1, i.remaining)} aria-label="Přidat">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="w-24 text-right font-semibold tabular-nums text-rose-700">
                {qty[i.id] ? formatHalere(-i.unitPriceHalere * qty[i.id]) : "–"}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <span className="mb-1.5 block text-sm font-medium text-zinc-700 dark:text-zinc-300">Jak se peníze vrací</span>
          <div className="grid grid-cols-2 gap-2">
            {METHODS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setMethod(value)}
                aria-pressed={method === value}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold ${
                  method === value
                    ? "border-teal-700 bg-teal-50 text-teal-800 ring-1 ring-teal-700 dark:bg-teal-950 dark:text-teal-200"
                    : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                }`}
              >
                <Icon className="h-4 w-4" /> {label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Důvod (nepovinné)">
          <input className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="např. chybně zadaná částka" />
        </Field>
      </div>

      {result && !result.ok && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{result.error}</p>}

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 border-t border-zinc-200 pt-5 sm:flex-row sm:items-center dark:border-zinc-800">
        <p className="text-sm text-zinc-500">Pokud byla částka jen špatně zadaná, po stornu vytvořte novou správnou tržbu.</p>
        <button type="button" className={btn.dangerSolid} disabled={total === 0 || pending} onClick={submit}>
          {pending ? "Stornuji…" : `Stornovat ${formatHalere(-total)}`}
        </button>
      </div>
    </div>
  );
}
