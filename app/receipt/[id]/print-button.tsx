"use client";

import { btn } from "../../ui";

export function PrintButton() {
  return (
    <button className={btn.secondary} onClick={() => window.print()}>
      Tisk / PDF
    </button>
  );
}
