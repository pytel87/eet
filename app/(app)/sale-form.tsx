"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatHalere, parseCzkInput } from "@/lib/money";
import { btn, input } from "../ui";
import { createSaleAction, type CreateSaleResult } from "./actions";

type Service = { id: string; name: string; priceHalere: number };
type Line = { key: string; serviceId: string | null; name: string; unitPriceHalere: number; qty: number };
type Method = "cash" | "card" | "qr";

const METHODS: { value: Method; label: string }[] = [
  { value: "cash", label: "Hotově" },
  { value: "card", label: "Kartou" },
  { value: "qr", label: "QR" },
];

export function SaleForm({ services, environment }: { services: Service[]; environment: "playground" | "production" }) {
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<Method>("cash");
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateSaleResult | null>(null);
  const [pending, startTransition] = useTransition();

  const total = lines.reduce((s, l) => s + l.unitPriceHalere * l.qty, 0);

  function addService(s: Service) {
    setLines((prev) => {
      const existing = prev.find((l) => l.serviceId === s.id);
      if (existing) return prev.map((l) => (l === existing ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
      return [...prev, { key: s.id, serviceId: s.id, name: s.name, unitPriceHalere: s.priceHalere, qty: 1 }];
    });
  }

  function addCustom(e: React.FormEvent) {
    e.preventDefault();
    const price = parseCzkInput(customPrice);
    if (price === null || price === 0) return setCustomError("Zadejte částku, např. 450 nebo 450,50");
    setCustomError(null);
    setLines((prev) => [
      ...prev,
      { key: crypto.randomUUID(), serviceId: null, name: customName.trim() || "Ostatní", unitPriceHalere: price, qty: 1 },
    ]);
    setCustomName("");
    setCustomPrice("");
  }

  function changeQty(key: string, delta: number) {
    setLines((prev) =>
      prev.flatMap((l) => (l.key !== key ? [l] : l.qty + delta <= 0 ? [] : [{ ...l, qty: Math.min(99, l.qty + delta) }])),
    );
  }

  function confirm() {
    startTransition(async () => {
      const r = await createSaleAction({
        items: lines.map(({ serviceId, name, unitPriceHalere, qty }) => ({ serviceId, name, unitPriceHalere, qty })),
        paymentMethod: method,
      });
      setResult(r);
    });
  }

  function reset() {
    setLines([]);
    setMethod("cash");
    setResult(null);
  }

  if (result?.ok) return <SaleResult result={result} total={total} onNew={reset} />;

  return (
    <div className="space-y-5 pb-28">
      {environment === "playground" && (
        <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-800 dark:bg-violet-950 dark:text-violet-300">
          Testovací režim (Playground) – tržby se neevidují naostro.
        </p>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Služby</h2>
        {services.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Ceník je prázdný.{" "}
            <Link href="/services" className="font-medium text-teal-700 underline">
              Přidat služby
            </Link>
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {services.map((s) => {
              const qty = lines.find((l) => l.serviceId === s.id)?.qty;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addService(s)}
                  className="relative flex min-h-20 flex-col items-start justify-between rounded-2xl border border-zinc-200 bg-white p-3 text-left shadow-sm active:scale-[0.98] active:bg-teal-50 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <span className="text-[15px] font-medium leading-snug">{s.name}</span>
                  <span className="text-sm text-zinc-500">{formatHalere(s.priceHalere)}</span>
                  {qty && (
                    <span className="absolute right-2 top-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-teal-700 px-1.5 text-xs font-bold text-white">
                      {qty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Vlastní položka</h2>
        <form onSubmit={addCustom} className="flex gap-2">
          <input className={`${input} flex-1`} placeholder="Název (nepovinné)" value={customName} onChange={(e) => setCustomName(e.target.value)} maxLength={80} />
          <input
            className={`${input} !w-28 shrink-0`}
            placeholder="Kč"
            inputMode="decimal"
            value={customPrice}
            onChange={(e) => setCustomPrice(e.target.value)}
          />
          <button className={btn.secondary} aria-label="Přidat vlastní položku">
            +
          </button>
        </form>
        {customError && <p className="mt-1 text-sm text-red-600">{customError}</p>}
      </section>

      {lines.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Účet</h2>
          <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{l.name}</div>
                  <div className="text-xs text-zinc-500">{formatHalere(l.unitPriceHalere)} / ks</div>
                </div>
                <div className="flex items-center gap-1">
                  <button type="button" className={`${btn.small} h-10 w-10 text-lg`} onClick={() => changeQty(l.key, -1)} aria-label="Ubrat">
                    −
                  </button>
                  <span className="w-7 text-center font-semibold tabular-nums">{l.qty}</span>
                  <button type="button" className={`${btn.small} h-10 w-10 text-lg`} onClick={() => changeQty(l.key, 1)} aria-label="Přidat">
                    +
                  </button>
                </div>
                <div className="w-24 text-right font-semibold tabular-nums">{formatHalere(l.unitPriceHalere * l.qty)}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Platba</h2>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {METHODS.map((m) => (
            <button
              key={m.value}
              type="button"
              role="radio"
              aria-checked={method === m.value}
              onClick={() => setMethod(m.value)}
              className={`rounded-xl border px-3 py-3 text-base font-semibold ${
                method === m.value
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </section>

      {result && !result.ok && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{result.error}</p>}

      <div className="fixed inset-x-0 bottom-0 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <div className="flex-1">
            <div className="text-xs text-zinc-500">Celkem</div>
            <div className="text-2xl font-bold tabular-nums">{formatHalere(total)}</div>
          </div>
          <button type="button" className={`${btn.primary} min-w-44 py-4 text-lg`} disabled={lines.length === 0 || pending} onClick={confirm}>
            {pending ? "Ukládám…" : "Potvrdit platbu"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SaleResult({ result, total, onNew }: { result: Extract<CreateSaleResult, { ok: true }>; total: number; onNew: () => void }) {
  const { eet } = result;
  const tone =
    eet.status === "confirmed"
      ? { box: "border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950", title: "Zaevidováno v EET", icon: "✓", iconCls: "bg-emerald-600" }
      : eet.status === "failed_permanent"
        ? { box: "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950", title: "EET tržbu odmítlo", icon: "!", iconCls: "bg-red-600" }
        : { box: "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950", title: "Uloženo, odešle se automaticky", icon: "…", iconCls: "bg-amber-500" };

  return (
    <div className="space-y-4 py-2">
      <div className={`rounded-2xl border p-5 ${tone.box}`}>
        <div className="flex items-center gap-3">
          <span className={`flex h-10 w-10 items-center justify-center rounded-full text-xl font-bold text-white ${tone.iconCls}`}>{tone.icon}</span>
          <div>
            <div className="text-lg font-semibold">{tone.title}</div>
            <div className="text-sm text-zinc-600 dark:text-zinc-400">
              Účtenka {result.receiptNo} · {formatHalere(total)}
            </div>
          </div>
        </div>
        {eet.status === "confirmed" && (
          <>
            <div className="mt-4 text-xs uppercase tracking-wide text-zinc-500">POK</div>
            <div className="break-all font-mono text-sm">{eet.pok}</div>
            {eet.warnings.length > 0 && (
              <ul className="mt-3 list-disc pl-5 text-sm text-amber-800 dark:text-amber-300">
                {eet.warnings.map((w) => (
                  <li key={w.code}>
                    Varování {w.code}: {w.text}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {(eet.status === "pending" || eet.status === "failed_permanent") && <p className="mt-3 text-sm">{eet.message}</p>}
        {eet.status === "busy" && <p className="mt-3 text-sm">Tržba se právě odesílá.</p>}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Link href={`/receipt/${result.saleId}`} className={btn.secondary}>
          Účtenka
        </Link>
        <Link href={`/sales/${result.saleId}`} className={btn.secondary}>
          Detail
        </Link>
      </div>
      <button type="button" className={`${btn.primary} w-full py-4 text-lg`} onClick={onNew}>
        Nový prodej
      </button>
    </div>
  );
}
