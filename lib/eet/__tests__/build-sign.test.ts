import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOMParser, type Element as XElement } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { describe, expect, it } from "vitest";
import { EetValidationError, buildTrzba } from "../build";
import { ALG, MAX_MESSAGE_BYTES, NS, WSS } from "../constants";
import { CertificateError, checkCredentials, loadP12 } from "../p12";
import { signEnvelope } from "../sign";

const FIX = join(__dirname, "fixtures");
const P12 = (eic: string) => readFileSync(join(FIX, `CA_EET-Playground-${eic}.p12`));
const PASSWORD = "aaaa1111";
const creds = loadP12(P12("CZ00000019"), PASSWORD);

// Spec §3.3.4 example values
const specExample = {
  uuid: "e23e5a5a-08d7-4a08-844d-2b6c6b60621d",
  sentAt: new Date("2027-01-08T21:19:40+01:00"),
  firstSend: true,
  eic: "CZ8551015704",
  idJednotky: 181,
  idPokl: "00/2535/CN58",
  poradCis: "0/2482/IE25",
  soldAt: new Date("2027-01-07T22:01:00+01:00"),
  totalHalere: 8798800,
  urcenoCerpZuctHalere: 34300,
  cerpZuctHalere: 23700,
};

describe("buildTrzba", () => {
  it("reproduces the spec §3.3.4 example values", () => {
    const { xml, fields, uuid } = buildTrzba(specExample);
    expect(uuid).toBe(specExample.uuid);
    expect(fields.hlavicka).toEqual({
      uuid_zpravy: "e23e5a5a-08d7-4a08-844d-2b6c6b60621d",
      dat_odesl: "2027-01-08T21:19:40+01:00",
      prvni_zaslani: "true",
    });
    expect(fields.data).toEqual({
      eic_popl: "CZ8551015704",
      id_jednotky: "181",
      id_pokl: "00/2535/CN58",
      porad_cis: "0/2482/IE25",
      dat_trzby: "2027-01-07T22:01:00+01:00",
      celk_trzba: "87988.00",
      urceno_cerp_zuct: "343.00",
      cerp_zuct: "237.00",
    });
    expect(xml).toBe(
      `<tns:Trzba xmlns:tns="http://fs.gov.cz/eet/schema/v4">` +
        `<tns:Hlavicka uuid_zpravy="e23e5a5a-08d7-4a08-844d-2b6c6b60621d" dat_odesl="2027-01-08T21:19:40+01:00" prvni_zaslani="true"/>` +
        `<tns:Data eic_popl="CZ8551015704" id_jednotky="181" id_pokl="00/2535/CN58" porad_cis="0/2482/IE25" dat_trzby="2027-01-07T22:01:00+01:00" celk_trzba="87988.00" urceno_cerp_zuct="343.00" cerp_zuct="237.00"/>` +
        `</tns:Trzba>`,
    );
  });

  it("omits optional attributes instead of sending empty values", () => {
    const { xml } = buildTrzba({ ...specExample, urcenoCerpZuctHalere: undefined, cerpZuctHalere: undefined });
    expect(xml).not.toContain("urceno_cerp_zuct");
    expect(xml).not.toContain("cerp_zuct");
    expect(xml).not.toContain("overeni");
    expect(xml).not.toMatch(/=""/);
  });

  it("sets overeni only in verification mode and prvni_zaslani=false on resends", () => {
    const { xml } = buildTrzba({ ...specExample, verification: true, firstSend: false });
    expect(xml).toContain('prvni_zaslani="false" overeni="true"');
  });

  it("generates a fresh UUID v4 per message", () => {
    const a = buildTrzba({ ...specExample, uuid: undefined });
    const b = buildTrzba({ ...specExample, uuid: undefined });
    expect(a.uuid).not.toBe(b.uuid);
    expect(a.uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // the sale identity does not depend on the message UUID
    expect(a.uniqueKey).toBe(b.uniqueKey);
  });

  it.each([
    ["eic_popl", { eic: "CZ123" }],
    ["eic_popl", { eic: "SK00000019" }],
    ["id_jednotky", { idJednotky: 0 }],
    ["id_jednotky", { idJednotky: "0123" }],
    ["id_jednotky", { idJednotky: 1_000_000_000 }],
    ["id_pokl", { idPokl: "" }],
    ["id_pokl", { idPokl: "x".repeat(21) }],
    ["id_pokl", { idPokl: "HYG+1" }],
    ["porad_cis", { poradCis: "x".repeat(26) }],
    ["porad_cis", { poradCis: "účtenka1" }],
    ["celk_trzba", { totalHalere: 10_000_000_000 }],
    ["celk_trzba", { totalHalere: 1.5 }],
    ["dat_trzby", { soldAt: new Date("invalid") }],
  ])("rejects a bad %s before sending", (field, override) => {
    try {
      buildTrzba({ ...specExample, ...override });
      expect.fail("expected EetValidationError");
    } catch (e) {
      expect(e).toBeInstanceOf(EetValidationError);
      expect((e as EetValidationError).issues.map((i) => i.field)).toContain(field);
    }
  });
});

describe("loadP12", () => {
  it.each(["CZ00000019", "CZ683555118", "CZ8551015704"])("reads the playground certificate %s", (eic) => {
    const c = loadP12(P12(eic), PASSWORD);
    expect(c.subjectCn).toBe(eic);
    expect(c.issuer).toContain("playground EETv2 NCA SubCA RSA");
    expect(c.privateKeyPem).toContain("BEGIN RSA PRIVATE KEY");
    expect(c.validTo.getTime()).toBeGreaterThan(c.validFrom.getTime());
  });

  it("rejects a wrong password", () => {
    expect(() => loadP12(P12("CZ00000019"), "wrong")).toThrow(CertificateError);
  });

  it("rejects garbage", () => {
    expect(() => loadP12(Buffer.from("not a p12"), PASSWORD)).toThrow(CertificateError);
  });

  it("checks EIČ and validity", () => {
    expect(checkCredentials(creds, "CZ00000019", new Date("2026-12-03"))).toEqual([]);
    expect(checkCredentials(creds, "CZ683555118", new Date("2026-12-03"))[0]).toMatch(/neodpovídá/);
    expect(checkCredentials(creds, "CZ00000019", new Date("2030-01-01"))[0]).toMatch(/skončila/);
  });
});

describe("signEnvelope (spec §5.2)", () => {
  const built = buildTrzba({ ...specExample, eic: "CZ00000019" });
  const signed = signEnvelope(built.xml, creds);
  const doc = new DOMParser().parseFromString(signed, "text/xml");
  const one = (ns: string, name: string) => {
    const list = doc.getElementsByTagNameNS(ns, name);
    expect(list.length).toBe(1);
    return list[0] as XElement;
  };

  it("declares UTF-8 and stays under 12 kB", () => {
    expect(signed.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(Buffer.byteLength(signed)).toBeLessThan(MAX_MESSAGE_BYTES);
  });

  it("has exactly the expected header structure, without Timestamp or WS-Addressing", () => {
    const security = one(NS.wsse, "Security");
    expect(security.getAttributeNS(NS.soap, "mustUnderstand")).toBe("1");
    const children = Array.from(security.childNodes).filter((n) => n.nodeType === 1) as XElement[];
    expect(children.map((c) => c.localName)).toEqual(["BinarySecurityToken", "Signature"]);
    expect(signed).not.toMatch(/Timestamp|wsa:|addressing/i);
    const header = one(NS.soap, "Header");
    expect(Array.from(header.childNodes).filter((n) => n.nodeType === 1)).toHaveLength(1);
  });

  it("puts the certificate in a BinarySecurityToken", () => {
    const bst = one(NS.wsse, "BinarySecurityToken");
    expect(bst.getAttribute("EncodingType")).toBe(WSS.base64Binary);
    expect(bst.getAttribute("ValueType")).toBe(WSS.x509v3);
    expect(bst.textContent).toBe(creds.certBase64);
  });

  it("signs only soap:Body with exc-c14n / SHA-256 / RSA-SHA256", () => {
    expect(one(NS.ds, "CanonicalizationMethod").getAttribute("Algorithm")).toBe(ALG.excC14n);
    expect(one(NS.ds, "SignatureMethod").getAttribute("Algorithm")).toBe(ALG.rsaSha256);
    expect(one(NS.ds, "DigestMethod").getAttribute("Algorithm")).toBe(ALG.sha256);
    expect(one(NS.ds, "Transform").getAttribute("Algorithm")).toBe(ALG.excC14n);
    const ref = one(NS.ds, "Reference");
    const body = one(NS.soap, "Body");
    expect(ref.getAttribute("URI")).toBe(`#${body.getAttributeNS(NS.wsu, "Id")}`);
  });

  it("references the token from KeyInfo", () => {
    const keyInfo = one(NS.ds, "KeyInfo");
    const str = keyInfo.getElementsByTagNameNS(NS.wsse, "Reference")[0] as XElement;
    const bst = one(NS.wsse, "BinarySecurityToken");
    expect(str.getAttribute("URI")).toBe(`#${bst.getAttributeNS(NS.wsu, "Id")}`);
    expect(str.getAttribute("ValueType")).toBe(WSS.x509v3);
  });

  it("produces a signature that verifies against the certificate", () => {
    const verifier = new SignedXml({ publicCert: creds.certPem, idMode: "wssecurity", getCertFromKeyInfo: () => null });
    verifier.loadSignature(one(NS.ds, "Signature") as unknown as Node);
    expect(verifier.checkSignature(signed)).toBe(true);
    expect(verifier.getSignedReferences()[0]).toContain('celk_trzba="87988.00"');
  });

  it("is detected as tampered when the body changes", () => {
    const tampered = signed.replace('celk_trzba="87988.00"', 'celk_trzba="1.00"');
    const verifier = new SignedXml({ publicCert: creds.certPem, idMode: "wssecurity", getCertFromKeyInfo: () => null });
    verifier.loadSignature(one(NS.ds, "Signature") as unknown as Node);
    expect(verifier.checkSignature(tampered)).toBe(false);
  });
});
