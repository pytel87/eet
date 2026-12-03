"use client";

import { Banknote, Minus, Plus, QrCode, Search, Trash2, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { formatHalere, parseCzkInput } from "@/lib/money";
import { btn, input } from "../ui";
import { createSaleAction, type CreateSaleResult } from "./actions";
import { SaleResult } from "./sale-result";

type Service = { id: string; name: string; priceHalere: number };
type Line = { key: string; serviceId: string | null; name: string; unitPriceHalere: number; qty: number };
type Method = "cash" | "qr";

const METHODS = [
  { value: "cash", label: "Hotově", icon: Banknote },
  { value: "qr", label: "QR platba", icon: QrCode },
] as const;

export function SaleForm({
  services,
  environment,
  hasBankAccount,
}: {
  services: Service[];
  environment: "playground" | "production";
  hasBankAccount: boolean;
}) {
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<Method>("cash");
  const [query, setQuery] = useState("");
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [customError, setCustomError] = useState<string | null>(null);
  const [customer, setCustomer] = useState({ name: "", id: "" });
  const [showCustomer, setShowCustomer] = useState(false);
  const [result, setResult] = useState<CreateSaleResult | null>(null);
  const [pending, startTransition] = useTransition();
  const searchRef = useRef<HTMLInputElement>(null);

  const total = lines.reduce((s, l) => s + l.unitPriceHalere * l.qty, 0);
  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("cs");
    return q ? services.filter((s) => s.name.toLocaleLowerCase("cs").includes(q)) : services;
  }, [services, query]);
  const qrBlocked = method === "qr" && !hasBankAccount;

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
    if (!lines.length || pending || qrBlocked) return;
    startTransition(async () => {
      const r = await createSaleAction({
        items: lines.map(({ serviceId, name, unitPriceHalere, qty }) => ({ serviceId, name, unitPriceHalere, qty })),
        paymentMethod: method,
        customer: customer.name.trim() || customer.id.trim() ? { name: customer.name.trim(), id: customer.id.trim() } : undefined,
      });
      setResult(r);
    });
  }

  function reset() {
    setLines([]);
    setMethod("cash");
    setResult(null);
    setQuery("");
    setCustomer({ name: "", id: "" });
    setShowCustomer(false);
    setTimeout(() => searchRef.current?.focus(), 0);
  }

  if (result?.ok) return <SaleResult result={result} onNew={reset} />;

  const confirmLabel = pending ? "Ukládám…" : method === "qr" ? "Vytvořit QR a zaevidovat" : "Přijato hotově – zaevidovat";

  return (
    <div className="grid gap-6 pb-28 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_420px]">
      {/* Left: catalogue */}
      <div className="min-w-0 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Nový prodej</h1>
            {environment === "playground" && (
              <p className="mt-1 text-sm text-violet-700 dark:text-violet-300">Testovací režim – tržby se neevidují naostro.</p>
            )}
          </div>
          {services.length > 0 && (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input
                ref={searchRef}
                autoFocus
                className={`${input} pl-9`}
                placeholder="Hledat službu… (Enter přidá)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filtered[0]) {
                    addService(filtered[0]);
                    setQuery("");
                  }
                  if (e.key === "Escape") setQuery("");
                }}
              />
            </div>
          )}
        </div>

        {services.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
            Ceník je prázdný.{" "}
            <Link href="/services" className="font-medium text-teal-700 underline">
              Přidat služby
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {filtered.map((s) => {
              const qty = lines.find((l) => l.serviceId === s.id)?.qty;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addService(s)}
                  className={`group relative flex min-h-24 flex-col justify-between rounded-xl border bg-white p-4 text-left shadow-xs transition hover:border-teal-600 hover:shadow-sm active:scale-[0.98] dark:bg-zinc-900 ${
                    qty ? "border-teal-600 ring-1 ring-teal-600" : "border-zinc-200 dark:border-zinc-800"
                  }`}
                >
                  <span className="pr-6 text-[15px] font-medium leading-snug">{s.name}</span>
                  <span className="mt-2 text-sm font-semibold tabular-nums text-teal-800 dark:text-teal-300">{formatHalere(s.priceHalere)}</span>
                  {qty ? (
                    <span className="absolute right-3 top-3 flex h-6 min-w-6 items-center justify-center rounded-full bg-teal-700 px-1.5 text-xs font-bold text-white">
                      {qty}
                    </span>
                  ) : (
                    <Plus className="absolute right-3 top-3 h-5 w-5 text-zinc-300 group-hover:text-teal-600" />
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && <p className="col-span-full text-sm text-zinc-500">Nic nenalezeno.</p>}
          </div>
        )}

        <div>
          <h2 className="mb-2 text-sm font-medium text-zinc-500">Vlastní položka</h2>
          <form onSubmit={addCustom} className="flex gap-2">
            <input className={`${input} flex-1`} placeholder="Název (nepovinné)" value={customName} onChange={(e) => setCustomName(e.target.value)} maxLength={80} />
            <input className={`${input} w-32! shrink-0`} placeholder="Částka Kč" inputMode="decimal" value={customPrice} onChange={(e) => setCustomPrice(e.target.value)} />
            <button className={btn.secondary}>
              <Plus className="h-4 w-4" /> <span className="hidden sm:inline">Přidat</span>
            </button>
          </form>
          {customError && <p className="mt-1 text-sm text-red-600">{customError}</p>}
        </div>
      </div>

      {/* Right: bill */}
      <aside className="lg:sticky lg:top-8 lg:self-start">
        <div className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
            <h2 className="font-semibold">Účet</h2>
            {lines.length > 0 && (
              <button type="button" className="flex items-center gap-1 text-xs text-zinc-500 hover:text-red-600" onClick={() => setLines([])}>
                <Trash2 className="h-3.5 w-3.5" /> Vyprázdnit
              </button>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-zinc-400">Klikněte na službu v ceníku.</p>
          ) : (
            <ul className="max-h-[45vh] divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{l.name}</div>
                    <div className="text-xs text-zinc-500 tabular-nums">{formatHalere(l.unitPriceHalere)} / ks</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" className={`${btn.icon} h-8 w-8`} onClick={() => changeQty(l.key, -1)} aria-label="Ubrat">
                      {l.qty === 1 ? <X className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                    </button>
                    <span className="w-6 text-center text-sm font-semibold tabular-nums">{l.qty}</span>
                    <button type="button" className={`${btn.icon} h-8 w-8`} onClick={() => changeQty(l.key, 1)} aria-label="Přidat">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="w-20 text-right text-sm font-semibold tabular-nums">{formatHalere(l.unitPriceHalere * l.qty)}</div>
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-4 border-t border-zinc-100 px-5 py-4 dark:border-zinc-800">
            {showCustomer ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Pacient (pro pojišťovnu)</span>
                  <button
                    type="button"
                    className="text-xs text-zinc-500 hover:text-zinc-900"
                    onClick={() => {
                      setCustomer({ name: "", id: "" });
                      setShowCustomer(false);
                    }}
                  >
                    Odebrat
                  </button>
                </div>
                <input
                  className={input}
                  placeholder="Jméno a příjmení"
                  value={customer.name}
                  maxLength={100}
                  autoFocus
                  onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))}
                />
                <input
                  className={input}
                  placeholder="Datum narození / číslo pojištěnce"
                  value={customer.id}
                  maxLength={40}
                  onChange={(e) => setCustomer((c) => ({ ...c, id: e.target.value }))}
                />
              </div>
            ) : (
              <button
                type="button"
                className="flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline dark:text-teal-400"
                onClick={() => setShowCustomer(true)}
              >
                <UserRound className="h-4 w-4" /> Přidat údaje pacienta pro pojišťovnu
              </button>
            )}

            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Způsob platby">
              {METHODS.map(({ value, label, icon: Icon }) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={method === value}
                  onClick={() => setMethod(value)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${
                    method === value
                      ? "border-teal-700 bg-teal-50 text-teal-800 ring-1 ring-teal-700 dark:bg-teal-950 dark:text-teal-200"
                      : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                  }`}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
            {qrBlocked && (
              <p className="text-sm text-amber-700">
                Pro QR platby nejdřív{" "}
                <Link href="/settings" className="font-medium underline">
                  vyplňte bankovní účet
                </Link>
                .
              </p>
            )}

            <div className="flex items-baseline justify-between">
              <span className="text-sm text-zinc-500">Celkem</span>
              <span className="text-3xl font-bold tracking-tight tabular-nums">{formatHalere(total)}</span>
            </div>

            {result && !result.ok && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{result.error}</p>}

            <div className="hidden lg:block">
              <button type="button" className={`${btn.primaryLg} w-full`} disabled={!lines.length || pending || qrBlocked} onClick={confirm}>
                {confirmLabel}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Phone: total + confirm pinned to the bottom */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <div className="text-xs text-zinc-500">Celkem</div>
            <div className="text-2xl font-bold tabular-nums">{formatHalere(total)}</div>
          </div>
          <button type="button" className={`${btn.primaryLg} min-w-40`} disabled={!lines.length || pending || qrBlocked} onClick={confirm}>
            {pending ? "Ukládám…" : "Zaevidovat"}
          </button>
        </div>
      </div>
    </div>
  );
}
