"use client";

import { useState, useTransition } from "react";
import { btn } from "../../../ui";
import { resendSaleAction } from "../../actions";

export function ResendButton({ saleId }: { saleId: string }) {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="space-y-1">
      <button
        className={btn.secondary}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const r = await resendSaleAction(saleId);
            setMsg(
              r.status === "confirmed"
                ? "Zaevidováno."
                : r.status === "busy"
                  ? "Tržba se právě odesílá, zkuste to za chvíli."
                  : "message" in r
                    ? r.message
                    : null,
            );
          })
        }
      >
        {pending ? "Odesílám…" : "Odeslat znovu teď"}
      </button>
      {msg && <p className="text-sm">{msg}</p>}
    </div>
  );
}
