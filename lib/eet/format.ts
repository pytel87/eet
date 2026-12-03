// Field formatting per spec §3.3.3.

export const PATTERNS = {
  uuid: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$/,
  dateTime: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(Z|[+-]\d\d:\d\d)$/,
  eic: /^CZ[0-9]{8,10}$/,
  idJednotky: /^[1-9][0-9]{0,8}$/,
  idPokl: /^[0-9a-zA-Z.,:;/#\-_ ]{1,20}$/,
  poradCis: /^[0-9a-zA-Z.,:;/#\-_ ]{1,25}$/,
  castka: /^((0|-?[1-9]\d{0,7})\.\d\d|-0\.(0[1-9]|[1-9]\d))$/,
  pok: /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}-[0-9a-fA-F]{2}$/,
} as const;

const MAX_ABS_HALERE = 100_000_000 * 100; // |amount| < 100 000 000 CZK

/**
 * Formats an amount given in haléře (integer hundredths of CZK) as the spec's
 * CastkaType: exactly two decimals, no leading zeros, never "-0.00".
 */
export function formatAmount(halere: number): string {
  if (!Number.isSafeInteger(halere)) throw new RangeError(`Amount must be an integer in haléře: ${halere}`);
  if (Math.abs(halere) >= MAX_ABS_HALERE) throw new RangeError(`Amount out of range: ${halere}`);
  const abs = Math.abs(halere);
  return `${halere < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Parses "123.45" / "-0.50" / "12" into haléře without floating-point rounding. */
export function parseAmount(value: string): number {
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!m) throw new RangeError(`Invalid amount: ${value}`);
  const halere = Number(m[2]) * 100 + Number((m[3] ?? "0").padEnd(2, "0"));
  return m[1] && halere !== 0 ? -halere : halere;
}

const pragueParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/**
 * Formats an instant as Europe/Prague local time with its UTC offset,
 * e.g. 2027-01-09T04:25:28+01:00 (CET) or 2027-06-09T05:25:28+02:00 (CEST).
 * Sub-second precision is truncated.
 */
export function formatDateTime(date: Date): string {
  if (Number.isNaN(date.getTime())) throw new RangeError("Invalid date");
  const p = Object.fromEntries(pragueParts.formatToParts(date).map((x) => [x.type, x.value]));
  const truncated = Math.floor(date.getTime() / 1000) * 1000;
  const localAsUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offsetMin = Math.round((localAsUtc - truncated) / 60000);
  const sign = offsetMin < 0 ? "-" : "+";
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}${off}`;
}

/** Spec §4: the string that identifies a sale; resends with equal values are the same sale. */
export function uniquenessString(d: {
  eic_popl: string;
  id_jednotky: string;
  id_pokl: string;
  porad_cis: string;
  dat_trzby: string;
  celk_trzba: string;
}): string {
  return [d.eic_popl, d.id_jednotky, d.id_pokl, d.porad_cis, d.dat_trzby, d.celk_trzba].join("|");
}

export function xmlEscapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
