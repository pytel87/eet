"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { btn, input } from "../../ui";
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
    <form ref={formRef} action={action} className="space-y-2">
      <div className="flex gap-2">
        <input className={`${input} flex-1`} name="name" placeholder="Název, např. Dentální hygiena" required maxLength={80} />
        <input className={`${input} !w-28 shrink-0`} name="price" placeholder="Cena Kč" inputMode="decimal" required />
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className={btn.primary} disabled={pending}>
        Přidat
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
      <li className="rounded-2xl border border-teal-600 bg-white p-3 dark:bg-zinc-900">
        <form action={action} className="space-y-2">
          <input type="hidden" name="id" value={service.id} />
          <div className="flex gap-2">
            <input className={`${input} flex-1`} name="name" defaultValue={service.name} required maxLength={80} />
            <input className={`${input} !w-28 shrink-0`} name="price" defaultValue={service.price} inputMode="decimal" required />
          </div>
          {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
          <div className="flex gap-2">
            <button className={btn.primary} disabled={saving}>
              Uložit
            </button>
            <button type="button" className={btn.secondary} onClick={() => setEditing(false)}>
              Zrušit
            </button>
          </div>
        </form>
      </li>
    );

  return (
    <li
      className={`flex items-center gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 ${
        service.active ? "" : "opacity-60"
      }`}
    >
      <div className="flex flex-col gap-1">
        <button className={btn.small} disabled={first || busy} onClick={() => startTransition(() => moveServiceAction(service.id, "up"))} aria-label="Posunout nahoru">
          ↑
        </button>
        <button className={btn.small} disabled={last || busy} onClick={() => startTransition(() => moveServiceAction(service.id, "down"))} aria-label="Posunout dolů">
          ↓
        </button>
      </div>
      <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(true)}>
        <div className="truncate font-medium">{service.name}</div>
        <div className="text-sm text-zinc-500">
          {service.price} Kč{!service.active && " · skryto"}
        </div>
      </button>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5 accent-teal-700"
          checked={service.active}
          disabled={busy}
          onChange={(e) => startTransition(() => toggleServiceAction(service.id, e.target.checked))}
        />
        Aktivní
      </label>
      <button
        className={btn.small}
        disabled={busy}
        onClick={() => {
          if (confirm(`Smazat „${service.name}“? Minulé tržby zůstanou beze změny.`)) startTransition(() => deleteServiceAction(service.id));
        }}
        aria-label="Smazat"
      >
        ✕
      </button>
    </li>
  );
}
