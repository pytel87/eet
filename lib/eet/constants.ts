// Values taken from "EET 2.0 – Popis datového rozhraní" v1.2a, the WSDL/XSD v4.1
// and the "Přístupové a provozní informace" documents (playground v1.2, production).

export const NS = {
  soap: "http://schemas.xmlsoap.org/soap/envelope/",
  wsse: "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd",
  wsu: "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd",
  ds: "http://www.w3.org/2000/09/xmldsig#",
  tns: "http://fs.gov.cz/eet/schema/v4",
} as const;

export const ALG = {
  excC14n: "http://www.w3.org/2001/10/xml-exc-c14n#",
  sha256: "http://www.w3.org/2001/04/xmlenc#sha256",
  rsaSha256: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
} as const;

export const WSS = {
  base64Binary:
    "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary",
  x509v3: "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-x509-token-profile-1.0#X509v3",
} as const;

export const SOAP_ACTION = "http://fs.gov.cz/eet/OdeslaniTrzby";

export type EetEnvironment = "playground" | "production";

export const ENDPOINTS: Record<EetEnvironment, string> = {
  playground: "https://pg.trzbyeet.gov.cz/eet/services/EETServiceSOAP/v4",
  production: "https://trzbyeet.gov.cz/eet/services/EETServiceSOAP/v4",
};

/** Earliest dat_trzby the FS accepts without warning 5, per environment (spec §2.2.4). */
export function minSaleDate(env: EetEnvironment, now: Date = new Date()): Date {
  if (env === "playground") return new Date("2026-07-01T00:00:00+02:00");
  return now < new Date("2027-01-01T00:00:00+01:00")
    ? new Date("2026-11-01T00:00:00+01:00")
    : new Date("2027-01-01T00:00:00+01:00");
}

/** The message (incl. envelope) must not exceed 12 kB (spec §2.2.3). */
export const MAX_MESSAGE_BYTES = 12 * 1024;

/** Organization identifier of Generální finanční ředitelství in the FS signing certificate. */
export const FS_SIGNER_ORG_ID = "NTRCZ-72080043";

export const ERROR_CODES: Record<number, string> = {
  [-1]: "Dočasná technická chyba zpracování – zprávu je třeba odeslat později",
  0: "Datová zpráva v ověřovacím módu byla zpracována",
  2: "Kódování XML není platné",
  3: "XML zpráva nevyhověla kontrole XML schématu",
  4: "Neplatný podpis SOAP zprávy",
  6: "EIČ poplatníka má chybnou strukturu",
  7: "Datová zpráva je příliš velká",
  8: "Datová zpráva nebyla zpracována kvůli technické chybě nebo chybě dat",
};

export const WARNING_CODES: Record<number, string> = {
  1: "EIČ poplatníka v datové zprávě se neshoduje s EIČ v certifikátu",
  2: "Chybný formát EIČ pověřujícího poplatníka",
  4: "Datum a čas tržby je pozdější než datum a čas přijetí zprávy",
  5: "Datum a čas tržby je příliš v minulosti",
  6: "Označení evidenční jednotky neodpovídá očekávanému formátu",
  7: "EIČ pověřujícího poplatníka je shodné s EIČ poplatníka",
};
