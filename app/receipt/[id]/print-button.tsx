"use client";

import { btn } from "../../ui";

export function PrintButton() {
  return (
    <button className={btn.small} onClick={() => window.print()}>
      Tisk / PDF
    </button>
  );
}
