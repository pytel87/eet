import { randomUUID } from "node:crypto";
import { NS, WSS } from "./constants";
import { PATTERNS, formatAmount, formatDateTime, uniquenessString, xmlEscapeAttr } from "./format";

export interface TrzbaInput {
  /** Message UUID; a new one must be used for every send, including resends. */
  uuid?: string;
  /** dat_odesl; defaults to now. */
  sentAt?: Date;
  /** prvni_zaslani: true on the first attempt for this sale, false on resends. */
  firstSend: boolean;
  /** overeni: verification mode (validated, not recorded). */
  verification?: boolean;
  eic: string;
  idJednotky: string | number;
  idPokl: string;
  poradCis: string;
  soldAt: Date;
  /** celk_trzba in haléře. */
  totalHalere: number;
  urcenoCerpZuctHalere?: number;
  cerpZuctHalere?: number;
}

export interface TrzbaFields {
  hlavicka: { uuid_zpravy: string; dat_odesl: string; prvni_zaslani: string; overeni?: string };
  data: {
    eic_popl: string;
    id_jednotky: string;
    id_pokl: string;
    porad_cis: string;
    dat_trzby: string;
    celk_trzba: string;
    urceno_cerp_zuct?: string;
    cerp_zuct?: string;
  };
}

export interface BuiltTrzba {
  xml: string;
  uuid: string;
  fields: TrzbaFields;
  /** Spec §4 uniqueness string for the sale. */
  uniqueKey: string;
}

export class EetValidationError extends Error {
  constructor(public readonly issues: { field: string; message: string }[]) {
    super(`Neplatná data pro EET: ${issues.map((i) => `${i.field}: ${i.message}`).join("; ")}`);
    this.name = "EetValidationError";
  }
}

const ASCII_ONLY = /^[\x09\x0a\x0d\x20-\x7e]*$/;

/** Builds the <tns:Trzba> element after validating every field against the XSD patterns. */
export function buildTrzba(input: TrzbaInput): BuiltTrzba {
  const issues: { field: string; message: string }[] = [];
  const check = (field: string, value: string, pattern: RegExp) => {
    if (!ASCII_ONLY.test(value)) issues.push({ field, message: "obsahuje jiné než ASCII znaky" });
    else if (!pattern.test(value)) issues.push({ field, message: `"${value}" neodpovídá formátu` });
  };
  const amount = (field: string, halere: number | undefined) => {
    if (halere === undefined) return undefined;
    try {
      return formatAmount(halere);
    } catch (e) {
      issues.push({ field, message: (e as Error).message });
      return undefined;
    }
  };
  const dateTime = (field: string, d: Date) => {
    try {
      return formatDateTime(d);
    } catch {
      issues.push({ field, message: "neplatné datum" });
      return "";
    }
  };

  const uuid = input.uuid ?? randomUUID();
  const hlavicka: TrzbaFields["hlavicka"] = {
    uuid_zpravy: uuid,
    dat_odesl: dateTime("dat_odesl", input.sentAt ?? new Date()),
    prvni_zaslani: input.firstSend ? "true" : "false",
    ...(input.verification ? { overeni: "true" } : {}),
  };
  const data: TrzbaFields["data"] = {
    eic_popl: input.eic,
    id_jednotky: String(input.idJednotky),
    id_pokl: input.idPokl,
    porad_cis: input.poradCis,
    dat_trzby: dateTime("dat_trzby", input.soldAt),
    celk_trzba: amount("celk_trzba", input.totalHalere) ?? "",
  };
  const urceno = amount("urceno_cerp_zuct", input.urcenoCerpZuctHalere);
  if (urceno !== undefined) data.urceno_cerp_zuct = urceno;
  const cerp = amount("cerp_zuct", input.cerpZuctHalere);
  if (cerp !== undefined) data.cerp_zuct = cerp;

  check("uuid_zpravy", hlavicka.uuid_zpravy, PATTERNS.uuid);
  check("eic_popl", data.eic_popl, PATTERNS.eic);
  check("id_jednotky", data.id_jednotky, PATTERNS.idJednotky);
  check("id_pokl", data.id_pokl, PATTERNS.idPokl);
  check("porad_cis", data.porad_cis, PATTERNS.poradCis);
  if (issues.length) throw new EetValidationError(issues);

  const attrs = (o: Record<string, string | undefined>) =>
    Object.entries(o)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => `${k}="${xmlEscapeAttr(v!)}"`)
      .join(" ");

  const xml =
    `<tns:Trzba xmlns:tns="${NS.tns}">` +
    `<tns:Hlavicka ${attrs(hlavicka)}/>` +
    `<tns:Data ${attrs(data)}/>` +
    `</tns:Trzba>`;

  return { xml, uuid, fields: { hlavicka, data }, uniqueKey: uniquenessString(data) };
}

/**
 * Wraps a <tns:Trzba> element in an unsigned SOAP envelope prepared for WS-Security
 * (spec §5.2): the Security header holds only the BinarySecurityToken, and soap:Body
 * carries the wsu:Id the signature will reference.
 */
export function buildEnvelope(trzbaXml: string, certBase64: string, ids = { token: `X509-${randomUUID()}`, body: `Body-${randomUUID()}` }): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<soap:Envelope xmlns:soap="${NS.soap}">` +
    `<soap:Header>` +
    `<wsse:Security xmlns:wsse="${NS.wsse}" soap:mustUnderstand="1">` +
    `<wsse:BinarySecurityToken xmlns:wsu="${NS.wsu}" EncodingType="${WSS.base64Binary}" ValueType="${WSS.x509v3}" wsu:Id="${ids.token}">${certBase64}</wsse:BinarySecurityToken>` +
    `</wsse:Security>` +
    `</soap:Header>` +
    `<soap:Body xmlns:wsu="${NS.wsu}" wsu:Id="${ids.body}">${trzbaXml}</soap:Body>` +
    `</soap:Envelope>`
  );
}
