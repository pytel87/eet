// Calendar helpers in Europe/Prague (receipt years, day/month ranges, display).
import { formatDateTime } from "./eet/format";

/** "YYYY-MM-DD" of the instant in Prague. */
export function pragueDate(d: Date): string {
  return formatDateTime(d).slice(0, 10);
}

export function pragueYear(d: Date): number {
  return Number(formatDateTime(d).slice(0, 4));
}

/** The instant at which the given Prague calendar day ("YYYY-MM-DD") starts. */
export function startOfPragueDay(day: string): Date {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) throw new RangeError(`Invalid day: ${day}`);
  for (const off of ["+01:00", "+02:00"]) {
    const d = new Date(`${day}T00:00:00${off}`);
    if (formatDateTime(d) === `${day}T00:00:00${off}`) return d;
  }
  // Midnight never falls in a DST gap in Prague (switches happen at 02:00/03:00).
  throw new RangeError(`Cannot resolve midnight for ${day}`);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function firstDayOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function addMonths(day: string, n: number): string {
  const d = new Date(`${day.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

const display = new Intl.DateTimeFormat("cs-CZ", {
  timeZone: "Europe/Prague",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatPragueDisplay(d: Date): string {
  return display.format(d);
}

const czkFormat = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", minimumFractionDigits: 2 });

/** Display a numeric(10,2) string or haléře count as "1 234,50 Kč". */
export function formatCzk(value: string | number, unit: "czk" | "halere" = "czk"): string {
  const n = unit === "halere" ? Number(value) / 100 : Number(value);
  return czkFormat.format(n);
}

/** "2026-12-03" → "3. 12. 2026" */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d}. ${m}. ${y}`;
}

/** Whole days from now until `d` (negative if in the past). */
export function daysUntil(d: Date, now = new Date()): number {
  return Math.floor((d.getTime() - now.getTime()) / 86_400_000);
}
