import { parseAmount } from "./eet/format";

/** Parses user input like "1 200,50" or "850" into haléře; null if invalid. */
export function parseCzkInput(value: string): number | null {
  const v = value.replace(/[\s ]/g, "").replace(/Kč$/i, "").replace(",", ".");
  try {
    return parseAmount(v);
  } catch {
    return null;
  }
}

const whole = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", minimumFractionDigits: 2 });

/** "1 200 Kč" / "1 200,50 Kč" */
export function formatHalere(halere: number): string {
  return (halere % 100 === 0 ? whole : cents).format(halere / 100);
}

/** Czech plural: plural(1, ["tržba", "tržby", "tržeb"]) → "1 tržba". */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}
