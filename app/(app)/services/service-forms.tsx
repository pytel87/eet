"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Field, btn, input } from "../../ui";
import {
  createServiceAction,
  deleteServiceAction,
  moveServiceAction,
  toggleServiceAction,
  updateServiceAction,
  type FormState,
} from "../actions";

export function NewServiceForm() {
  const [state, action, pending] = useActionState(createServiceAction, null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="space-y-3">
      <Field label="Název">
        <input className={input} name="name" placeholder="např. Dentální hygiena" required maxLength={80} />
      </Field>
      <Field label="Cena (Kč)">
        <input className={input} name="price" placeholder="1200" inputMode="decimal" required />
      </Field>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className={`${btn.primary} w-full`} disabled={pending}>
        Přidat do ceníku
      </button>
    </form>
  );
}

type Service = { id: string; name: string; price: string; active: boolean };

export function ServiceRow({ service, first, last }: { service: Service; first: boolean; last: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action, saving] = useActionState(async (prev: FormState, form: FormData) => {
    const next = await updateServiceAction(prev, form);
    if (next?.ok) setEditing(false);
    return next;
  }, null);
  const [busy, startTransition] = useTransition();

  if (editing)
    return (
      <li className="bg-teal-50/50 px-5 py-3 dark:bg-teal-950/30">
        <form action={action} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={service.id} />
          <input className={`${input} min-w-48 flex-1`} name="name" defaultValue={service.name} required maxLength={80} autoFocus />
          <input className={`${input} w-28! shrink-0`} name="price" defaultValue={service.price} inputMode="decimal" required />
          <button className={btn.primary} disabled={saving}>
            Uložit
          </button>
          <button type="button" className={btn.ghost} onClick={() => setEditing(false)}>
            Zrušit
          </button>
          {state?.error && <p className="w-full text-sm text-red-600">{state.error}</p>}
        </form>
      </li>
    );

  return (
    <li className={`flex items-center gap-3 px-5 py-3 ${service.active ? "" : "bg-zinc-50 dark:bg-zinc-950"}`}>
      <div className="flex gap-1">
        <button className={`${btn.icon} h-8 w-8`} disabled={first || busy} onClick={() => startTransition(() => moveServiceAction(service.id, "up"))} aria-label="Posunout nahoru">
          <ArrowUp className="h-4 w-4" />
        </button>
        <button className={`${btn.icon} h-8 w-8`} disabled={last || busy} onClick={() => startTransition(() => moveServiceAction(service.id, "down"))} aria-label="Posunout dolů">
          <ArrowDown className="h-4 w-4" />
        </button>
      </div>
      <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(true)}>
        <div className={`truncate font-medium ${service.active ? "" : "text-zinc-400"}`}>{service.name}</div>
        {!service.active && <div className="text-xs text-zinc-400">skryto v prodeji</div>}
      </button>
      <div className={`w-24 text-right font-semibold tabular-nums ${service.active ? "" : "text-zinc-400"}`}>{service.price} Kč</div>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400" title="Zobrazit na obrazovce prodeje">
        <input
          type="checkbox"
          className="h-4 w-4 accent-teal-700"
          checked={service.active}
          disabled={busy}
          onChange={(e) => startTransition(() => toggleServiceAction(service.id, e.target.checked))}
        />
        <span className="hidden sm:inline">Aktivní</span>
      </label>
      <button className={`${btn.icon} h-8 w-8`} onClick={() => setEditing(true)} aria-label="Upravit">
        <Pencil className="h-4 w-4" />
      </button>
      <button
        className={`${btn.icon} h-8 w-8 hover:text-red-600`}
        disabled={busy}
        onClick={() => {
          if (confirm(`Smazat „${service.name}“? Minulé tržby zůstanou beze změny.`)) startTransition(() => deleteServiceAction(service.id));
        }}
        aria-label="Smazat"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </li>
  );
}
