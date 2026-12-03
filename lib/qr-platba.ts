// QR Platba (Short Payment Descriptor, SPAYD 1.0) – the Czech bank QR payment standard.

/** mod 97 of a long digit string. */
function mod97(digits: string): number {
  let r = 0;
  for (const ch of digits) r = (r * 10 + Number(ch)) % 97;
  return r;
}

function ibanToDigits(iban: string): string {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  return rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
}

export function isValidIban(iban: string): boolean {
  const v = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  if (v.startsWith("CZ") && v.length !== 24) return false;
  return mod97(ibanToDigits(v)) === 1;
}

/** Czech account number checksum (weights per ČNB decree 169/2011). */
function czechPartValid(part: string): boolean {
  const weights = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1];
  const padded = part.padStart(10, "0");
  return [...padded].reduce((s, d, i) => s + Number(d) * weights[i], 0) % 11 === 0;
}

/**
 * Accepts a Czech account ("19-2000145399/0800", "2000145399/0800") or an IBAN
 * and returns the IBAN, or null if it isn't valid.
 */
export function normalizeAccount(input: string): string | null {
  const v = input.replace(/\s+/g, "").toUpperCase();
  if (!v) return null;
  if (/^[A-Z]{2}/.test(v)) return isValidIban(v) ? v : null;

  const m = /^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/.exec(v);
  if (!m) return null;
  const [, prefix = "", number, bank] = m;
  if (prefix && !czechPartValid(prefix)) return null;
  if (!czechPartValid(number)) return null;
  const bban = bank + prefix.padStart(6, "0") + number.padStart(10, "0");
  const check = 98 - mod97(`${bban}123500`); // "CZ" = 12 35
  return `CZ${String(check).padStart(2, "0")}${bban}`;
}

/** "CZ6508000000192000145399" → "CZ65 0800 0000 1920 0014 5399" */
export function formatIban(iban: string): string {
  return iban.replace(/(.{4})/g, "$1 ").trim();
}

/** Czech IBAN → domestic format "19-2000145399/0800"; other IBANs are shown grouped. */
export function formatAccount(iban: string): string {
  const v = iban.replace(/\s+/g, "").toUpperCase();
  if (!/^CZ\d{22}$/.test(v)) return formatIban(v);
  const bank = v.slice(4, 8);
  const prefix = v.slice(8, 14).replace(/^0+/, "");
  const number = v.slice(14).replace(/^0+/, "");
  return `${prefix ? `${prefix}-` : ""}${number}/${bank}`;
}

const clean = (s: string, max: number) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\*/g, "")
    .trim()
    .slice(0, max);

/** Builds the SPAYD string encoded in the QR code. */
export function spayd(p: { iban: string; amountCzk: string; vs?: string; message?: string; recipient?: string }): string {
  const parts = ["SPD", "1.0", `ACC:${p.iban}`, `AM:${p.amountCzk}`, "CC:CZK"];
  if (p.recipient) parts.push(`RN:${clean(p.recipient, 35)}`);
  if (p.message) parts.push(`MSG:${clean(p.message, 60)}`);
  if (p.vs && /^\d{1,10}$/.test(p.vs)) parts.push(`X-VS:${p.vs}`);
  return parts.join("*");
}

/** Variable symbol from a receipt number: "2027/0042" → "20270042". */
export function variableSymbol(receiptNo: string): string | undefined {
  const digits = receiptNo.replace(/\D/g, "");
  return digits.length >= 1 && digits.length <= 10 ? digits : undefined;
}
