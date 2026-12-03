"use client";

import { Printer } from "lucide-react";
import { useState } from "react";
import { btn } from "../ui";

/**
 * Prints a receipt without leaving the current screen: the receipt page is loaded into
 * a hidden iframe and its print dialog is opened (the page's print CSS gives the A5 layout).
 */
export function PrintReceiptButton({ saleId, label = "Tisk účtenky", className = btn.secondary }: { saleId: string; label?: string; className?: string }) {
  const [busy, setBusy] = useState(false);

  function print() {
    if (busy) return;
    setBusy(true);
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.src = `/receipt/${saleId}`;
    const cleanup = () => {
      setBusy(false);
      setTimeout(() => frame.remove(), 1000);
    };
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) return cleanup();
      win.addEventListener("afterprint", cleanup, { once: true });
      // Let fonts finish loading so the first print isn't rendered with a fallback font.
      win.document.fonts.ready.then(() => {
        win.focus();
        win.print();
        // Browsers that don't fire afterprint for iframes: release the button after the dialog closes.
        setTimeout(() => setBusy(false), 500);
      });
    };
    document.body.appendChild(frame);
  }

  return (
    <button type="button" className={className} onClick={print} disabled={busy}>
      <Printer className="h-4 w-4" /> {busy ? "Připravuji…" : label}
    </button>
  );
}
