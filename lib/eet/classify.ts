import type { ParsedResponse } from "./parse";
import type { RawResponse } from "./send";
import { parseResponse } from "./parse";

export type EetResult = ParsedResponse | { kind: "network"; text: string };

/**
 * - confirmed: POK received (and its FS signature verified)
 * - verified:  verification-mode message accepted (kod 0)
 * - retry:     temporary problem; resend later with a new UUID and prvni_zaslani=false
 * - permanent: our message is wrong; resending the same data won't help
 */
export type Outcome = "confirmed" | "verified" | "retry" | "permanent";

export function toResult(raw: RawResponse, now?: Date): EetResult {
  if (raw.networkError) return { kind: "network", text: raw.networkError };
  if (!raw.body) return { kind: "network", text: `Prázdná odpověď (HTTP ${raw.httpStatus})` };
  const parsed = parseResponse(raw.body, { now });
  if (parsed.kind === "invalid" && raw.httpStatus && raw.httpStatus >= 400)
    return { kind: "invalid", text: `HTTP ${raw.httpStatus}: ${parsed.text}` };
  return parsed;
}

export interface ClassifyOptions {
  /** UUID we sent; a response for a different message is not trusted. */
  expectedUuid?: string;
  /** Treat a POK as confirmed only if the FS signature verifies (default true). */
  requireValidSignature?: boolean;
}

export function classify(result: EetResult, opts: ClassifyOptions = {}): Outcome {
  const { expectedUuid, requireValidSignature = true } = opts;
  switch (result.kind) {
    case "network":
    case "invalid":
      return "retry";
    case "ok":
      if (expectedUuid && result.uuid && result.uuid.toLowerCase() !== expectedUuid.toLowerCase()) return "retry";
      if (requireValidSignature && !result.signature.valid) return "retry";
      return "confirmed";
    case "error":
      if (result.code === 0) return "verified";
      // -1 is a temporary FS failure; other negatives are reserved, treat them as temporary too.
      if (result.code < 0) return "retry";
      return "permanent";
  }
}

/** Short human-readable (Czech) description of a result for the UI and audit log. */
export function describe(result: EetResult): string {
  switch (result.kind) {
    case "network":
      return `Nepodařilo se spojit s EET: ${result.text}`;
    case "invalid":
      return `Neočekávaná odpověď EET: ${result.text}`;
    case "ok":
      return result.signature.valid
        ? `Zaevidováno, POK ${result.pok}`
        : `POK ${result.pok} přijat, ale podpis FS nebyl ověřen: ${result.signature.problem}`;
    case "error":
      return `Chyba EET ${result.code}: ${result.text}`;
  }
}
