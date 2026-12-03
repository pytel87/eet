import { X509Certificate } from "node:crypto";
import { DOMParser, type Element as XElement, type Document as XDocument } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { FS_SIGNER_ORG_ID, NS } from "./constants";
import { PATTERNS } from "./format";
import { ICA_PUBLIC_CA_RSA_2022, ICA_ROOT_CA_RSA_2022 } from "./trust";

export interface EetWarning {
  code: number;
  text: string;
}

export interface SignatureCheck {
  present: boolean;
  valid: boolean;
  signer?: string;
  /** Why the signature was not accepted. */
  problem?: string;
}

export type ParsedResponse =
  | {
      kind: "ok";
      uuid: string | null;
      datPrij: string | null;
      pok: string;
      test: boolean;
      warnings: EetWarning[];
      signature: SignatureCheck;
    }
  | {
      kind: "error";
      uuid: string | null;
      datOdmit: string | null;
      code: number;
      text: string;
      test: boolean;
      warnings: EetWarning[];
    }
  /** SOAP Fault or a body that isn't a valid Odpoved. */
  | { kind: "invalid"; text: string };

const DSIG_NS = "http://www.w3.org/2000/09/xmldsig#";

const childrenNS = (parent: XElement | XDocument, ns: string, local: string): XElement[] =>
  Array.from(parent.getElementsByTagNameNS(ns, local)) as XElement[];

const bool = (v: string | null) => v === "true" || v === "1";
const attr = (el: XElement, name: string) => (el.hasAttribute(name) ? el.getAttribute(name) : null);

function parseDoc(xml: string): XDocument | null {
  try {
    const doc = new DOMParser({ onError: () => {} }).parseFromString(xml, "text/xml");
    return doc.documentElement ? doc : null;
  } catch {
    return null;
  }
}

/** Parses an EET response body. Does not throw. */
export function parseResponse(xml: string, opts: { now?: Date } = {}): ParsedResponse {
  const doc = parseDoc(xml);
  if (!doc) return { kind: "invalid", text: "Odpověď není platné XML" };

  const odpoved = childrenNS(doc, NS.tns, "Odpoved")[0];
  if (!odpoved) {
    const fault = childrenNS(doc, NS.soap, "Fault")[0];
    const faultString = fault?.getElementsByTagName("faultstring")[0]?.textContent?.trim();
    return { kind: "invalid", text: fault ? `SOAP Fault: ${faultString ?? "bez popisu"}` : "Odpověď neobsahuje element Odpoved" };
  }

  const hlavicka = childrenNS(odpoved, NS.tns, "Hlavicka")[0];
  const uuid = hlavicka ? attr(hlavicka, "uuid_zpravy") : null;
  const warnings = childrenNS(odpoved, NS.tns, "Varovani").map((w) => ({
    code: Number(w.getAttribute("kod_varov")),
    text: (w.textContent ?? "").replace(/\s+/g, " ").trim(),
  }));

  const potvrzeni = childrenNS(odpoved, NS.tns, "Potvrzeni")[0];
  if (potvrzeni) {
    const pok = potvrzeni.getAttribute("pok") ?? "";
    if (!PATTERNS.pok.test(pok)) return { kind: "invalid", text: `Neplatný formát POK: "${pok}"` };
    return {
      kind: "ok",
      uuid,
      datPrij: hlavicka ? attr(hlavicka, "dat_prij") : null,
      pok,
      test: bool(attr(potvrzeni, "test")),
      warnings,
      signature: verifyFsSignature(xml, doc, pok, opts.now ?? new Date()),
    };
  }

  const chyba = childrenNS(odpoved, NS.tns, "Chyba")[0];
  if (chyba) {
    const code = Number(chyba.getAttribute("kod"));
    if (!Number.isInteger(code)) return { kind: "invalid", text: "Chybí kód chyby" };
    return {
      kind: "error",
      uuid,
      datOdmit: hlavicka ? attr(hlavicka, "dat_odmit") : null,
      code,
      text: (chyba.textContent ?? "").replace(/\s+/g, " ").trim(),
      test: bool(attr(chyba, "test")),
      warnings,
    };
  }
  return { kind: "invalid", text: "Odpověď neobsahuje Potvrzeni ani Chyba" };
}

const ICA_PUBLIC = new X509Certificate(ICA_PUBLIC_CA_RSA_2022);
const ICA_ROOT = new X509Certificate(ICA_ROOT_CA_RSA_2022);

/**
 * Verifies the FS signature on an acknowledgement (spec §5.3):
 * - the certificate in the BinarySecurityToken chains to I.CA Public CA/RSA 06/2022 → I.CA Root CA/RSA 05/2022,
 *   is valid now and belongs to Generální finanční ředitelství (organizationIdentifier NTRCZ-72080043);
 * - the XML signature is valid and covers exactly the soap:Body, and the POK we read is inside that signed Body.
 * Revocation (CRL/OCSP) is not checked.
 */
export function verifyFsSignature(xml: string, doc: XDocument, pok: string, now: Date): SignatureCheck {
  const sigNode = childrenNS(doc, DSIG_NS, "Signature")[0];
  if (!sigNode) return { present: false, valid: false, problem: "Odpověď není podepsaná" };

  const fail = (problem: string, signer?: string): SignatureCheck => ({ present: true, valid: false, problem, signer });

  const tokenRef = childrenNS(sigNode, NS.wsse, "Reference")[0]?.getAttribute("URI")?.replace(/^#/, "");
  const token = childrenNS(doc, NS.wsse, "BinarySecurityToken").find(
    (t) => !tokenRef || t.getAttributeNS(NS.wsu, "Id") === tokenRef,
  );
  const certB64 = token?.textContent?.replace(/\s+/g, "");
  if (!certB64) return fail("Chybí certifikát podepisujícího");

  let cert: X509Certificate;
  try {
    cert = new X509Certificate(Buffer.from(certB64, "base64"));
  } catch {
    return fail("Certifikát podepisujícího nelze načíst");
  }
  const signer = cert.subject.replace(/\n/g, ", ");

  if (!cert.subject.includes(FS_SIGNER_ORG_ID)) return fail("Podpis nepatří Finanční správě", signer);
  if (!cert.checkIssued(ICA_PUBLIC) || !cert.verify(ICA_PUBLIC.publicKey) || !ICA_PUBLIC.verify(ICA_ROOT.publicKey))
    return fail("Certifikát není vydán I.CA Public CA/RSA 06/2022", signer);
  if (now < new Date(cert.validFrom) || now > new Date(cert.validTo))
    return fail("Certifikát podepisujícího není platný", signer);

  const body = childrenNS(doc, NS.soap, "Body")[0];
  const bodyId = body?.getAttributeNS(NS.wsu, "Id");
  if (!bodyId) return fail("Body nemá wsu:Id", signer);

  try {
    const sig = new SignedXml({ publicCert: cert.toString(), idMode: "wssecurity", getCertFromKeyInfo: () => null });
    sig.loadSignature(sigNode as unknown as Node);
    const refs = sig.getReferences();
    if (refs.length !== 1 || refs[0].uri !== `#${bodyId}`) return fail("Podpis nepokrývá právě soap:Body", signer);
    if (!sig.checkSignature(xml)) return fail("Neplatný podpis", signer);
    const signedBody = sig.getSignedReferences()[0] ?? "";
    if (!signedBody.includes(`pok="${pok}"`)) return fail("POK není v podepsané části zprávy", signer);
  } catch (e) {
    return fail(`Podpis nelze ověřit: ${(e as Error).message}`, signer);
  }
  return { present: true, valid: true, signer };
}
