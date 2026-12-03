"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { Card, CardHeader, btn, input } from "../../../ui";
import { updateCustomerAction } from "../../actions";

export function CustomerCard({ saleId, name, id }: { saleId: string; name: string | null; id: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState({ name: name ?? "", id: id ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const r = await updateCustomerAction(saleId, { name: value.name.trim(), id: value.id.trim() });
      if (r?.error) setError(r.error);
      else {
        setError(null);
        setEditing(false);
      }
    });
  }

  return (
    <Card>
      <CardHeader
        title="Pacient"
        description="Pro proplacení pojišťovnou. Do EET se neodesílá."
        action={
          !editing && (
            <button className={`${btn.icon} h-8 w-8`} onClick={() => setEditing(true)} aria-label="Upravit pacienta">
              <Pencil className="h-4 w-4" />
            </button>
          )
        }
      />
      <div className="px-5 py-4 text-sm">
        {editing ? (
          <div className="space-y-2">
            <input className={input} placeholder="Jméno a příjmení" value={value.name} maxLength={100} autoFocus onChange={(e) => setValue((v) => ({ ...v, name: e.target.value }))} />
            <input
              className={input}
              placeholder="Datum narození / číslo pojištěnce"
              value={value.id}
              maxLength={40}
              onChange={(e) => setValue((v) => ({ ...v, id: e.target.value }))}
            />
            {error && <p className="text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button className={btn.primary} disabled={pending} onClick={save}>
                Uložit
              </button>
              <button className={btn.ghost} onClick={() => setEditing(false)}>
                Zrušit
              </button>
            </div>
          </div>
        ) : name || id ? (
          <>
            <div className="font-medium">{name}</div>
            {id && <div className="text-zinc-500">{id}</div>}
          </>
        ) : (
          <button className="text-teal-700 hover:underline dark:text-teal-400" onClick={() => setEditing(true)}>
            Doplnit údaje pacienta
          </button>
        )}
      </div>
    </Card>
  );
}
