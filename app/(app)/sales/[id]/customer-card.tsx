"use client";

import { Pencil } from "lucide-react";
import { useState, useTransition } from "react";
import { Card, CardHeader, btn, input } from "../../../ui";
import { updateCustomerAction } from "../../actions";

export function CustomerCard({ saleId, customer }: { saleId: string; customer: string | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(customer ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const r = await updateCustomerAction(saleId, value.trim());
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
        title="Odběratel"
        description="Tiskne se na účtenku, např. pro proplacení pojišťovnou. Do EET se neodesílá."
        action={
          !editing && (
            <button className={`${btn.icon} h-8 w-8`} onClick={() => setEditing(true)} aria-label="Upravit odběratele">
              <Pencil className="h-4 w-4" />
            </button>
          )
        }
      />
      <div className="px-5 py-4 text-sm">
        {editing ? (
          <div className="space-y-2">
            <textarea
              className={`${input} min-h-24 resize-y`}
              placeholder={"Jméno a příjmení\nDatum narození, adresa nebo č. pojištěnce"}
              value={value}
              maxLength={300}
              rows={4}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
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
        ) : customer ? (
          <div className="whitespace-pre-line">{customer}</div>
        ) : (
          <button className="text-teal-700 hover:underline dark:text-teal-400" onClick={() => setEditing(true)}>
            Doplnit odběratele
          </button>
        )}
      </div>
    </Card>
  );
}
