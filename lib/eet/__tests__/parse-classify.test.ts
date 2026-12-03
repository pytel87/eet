import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { classify, toResult } from "../classify";
import { parseResponse } from "../parse";

const FIX = join(__dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIX, name), "utf8");
// The playground signing certificate in the fixtures is valid 2026-06-08 … 2027-06-08.
const NOW = new Date("2026-12-03T12:00:00Z");

const soap = (body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>${body}</soap:Body></soap:Envelope>`;
const TNS = `xmlns:tns="http://fs.gov.cz/eet/schema/v4"`;

describe("parseResponse – real playground responses", () => {
  it("acknowledgement with POK, test flag and a verified FS signature", () => {
    const r = parseResponse(fixture("playground-response-ok.xml"), { now: NOW });
    expect(r).toMatchObject({
      kind: "ok",
      uuid: "59b90b14-0904-4448-8786-b5b5c86ca883",
      datPrij: "2026-12-03T10:19:53+01:00",
      pok: "f075d499-86b2-4753-90ce-986a62bcedf2-ff",
      test: true,
      warnings: [],
      signature: { present: true, valid: true },
    });
    if (r.kind === "ok") expect(r.signature.signer).toContain("NTRCZ-72080043");
  });

  it("acknowledgement with warnings 1, 4 and 6", () => {
    const r = parseResponse(fixture("playground-response-warnings.xml"), { now: NOW });
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.pok).toMatch(/-ff$/);
    expect(r.signature.valid).toBe(true);
    expect(r.warnings.map((w) => w.code)).toEqual([1, 4, 6]);
    expect(r.warnings[0].text).toBe("EIC poplatnika v datove zprave se neshoduje s EIC v certifikatu");
  });

  it("verification mode → error code 0", () => {
    expect(parseResponse(fixture("playground-response-verification.xml"))).toEqual({
      kind: "error",
      uuid: "762ddd9d-ef36-4f5e-b316-d2e28ba02bd0",
      datOdmit: "2026-12-03T10:19:52+01:00",
      code: 0,
      text: "Datovou zpravu evidovane trzby v overovacim modu se podarilo zpracovat",
      test: true,
      warnings: [],
    });
  });

  it.each([
    ["playground-response-error-signature.xml", 4, "Neplatny podpis SOAP zpravy"],
    ["playground-response-error-schema.xml", 3, "XML zprava nevyhovela kontrole XML schematu"],
  ])("%s → kod %d", (file, code, text) => {
    expect(parseResponse(fixture(file))).toMatchObject({ kind: "error", code, text, test: true });
  });

  it("rejects a POK whose signed body was tampered with", () => {
    const tampered = fixture("playground-response-ok.xml").replace('pok="f075', 'pok="e075');
    const r = parseResponse(tampered, { now: NOW });
    expect(r.kind === "ok" && r.signature).toMatchObject({ present: true, valid: false });
  });

  it("rejects the signature once the FS certificate has expired", () => {
    const r = parseResponse(fixture("playground-response-ok.xml"), { now: new Date("2028-01-01") });
    expect(r.kind === "ok" && r.signature.valid).toBe(false);
  });
});

describe("parseResponse – spec examples (§3.4.3, §3.5.3)", () => {
  it("unsigned acknowledgement is parsed but its signature is reported missing", () => {
    const r = parseResponse(
      soap(`<tns:Odpoved ${TNS}>
        <tns:Hlavicka uuid_zpravy="123e4567-e89b-42d3-a456-426655440000" dat_prij="2027-03-04T18:25:21+01:00" />
        <tns:Potvrzeni pok="987a6be5-6af5-44f3-b4fc-987654321000-02" />
      </tns:Odpoved>`),
    );
    expect(r).toMatchObject({
      kind: "ok",
      pok: "987a6be5-6af5-44f3-b4fc-987654321000-02",
      test: false,
      signature: { present: false, valid: false },
    });
  });

  it("warnings with multi-line text are normalised", () => {
    const r = parseResponse(
      soap(`<tns:Odpoved ${TNS}>
        <tns:Hlavicka uuid_zpravy="123e4567-e89b-42d3-a456-426655440000" dat_prij="2027-03-04T18:25:21+01:00" />
        <tns:Potvrzeni pok="987a6be5-6af5-44f3-b4fc-987654321000-ff" test="true" />
        <tns:Varovani kod_varov="1" >
          EIC poplatnika v datove zprave se neshoduje s EIC
      v certifikatu
           </tns:Varovani>
        <tns:Varovani kod_varov="2" >
          Chybny format EIC poverujiciho poplatnika
           </tns:Varovani>
      </tns:Odpoved>`),
    );
    expect(r.kind === "ok" && r.warnings).toEqual([
      { code: 1, text: "EIC poplatnika v datove zprave se neshoduje s EIC v certifikatu" },
      { code: 2, text: "Chybny format EIC poverujiciho poplatnika" },
    ]);
  });

  it.each([
    [`<tns:Hlavicka uuid_zpravy="123e4567-e89b-42d3-a456-426655440000" dat_odmit="2027-03-04T18:25:21+01:00" /><tns:Chyba kod="7">Datova zprava je prilis velka</tns:Chyba>`, 7],
    [`<tns:Hlavicka dat_odmit="2027-03-04T18:25:21+01:00" /><tns:Chyba kod="3">XML zprava nevyhovela kontrole XML schematu</tns:Chyba>`, 3],
    [`<tns:Hlavicka dat_odmit="2027-03-04T18:25:21+01:00" /><tns:Chyba kod="-1">Docasna technicka chyba zpracovani – odeslete prosim datovou zpravu pozdeji</tns:Chyba>`, -1],
  ])("error example → kod %#", (inner, code) => {
    expect(parseResponse(soap(`<tns:Odpoved ${TNS}>${inner}</tns:Odpoved>`))).toMatchObject({ kind: "error", code });
  });

  it("SOAP Fault and garbage are reported as invalid", () => {
    expect(parseResponse(soap(`<soap:Fault><faultcode>soap:Server</faultcode><faultstring>boom</faultstring></soap:Fault>`))).toEqual({
      kind: "invalid",
      text: "SOAP Fault: boom",
    });
    expect(parseResponse("<html>Service Unavailable</html>").kind).toBe("invalid");
    expect(parseResponse("").kind).toBe("invalid");
  });
});

describe("classify", () => {
  const raw = (body: string | null, extra: object = {}) => ({ httpStatus: 200, body, xGlobalTransactionId: "x", durationMs: 1, ...extra });

  it("POK with a valid signature → confirmed", () => {
    const r = toResult(raw(fixture("playground-response-ok.xml")), NOW);
    expect(classify(r, { expectedUuid: "59b90b14-0904-4448-8786-b5b5c86ca883" })).toBe("confirmed");
  });

  it("POK for a different message UUID → retry", () => {
    const r = toResult(raw(fixture("playground-response-ok.xml")), NOW);
    expect(classify(r, { expectedUuid: "00000000-0000-4000-8000-000000000000" })).toBe("retry");
  });

  it("POK without a valid signature → retry, unless signature checks are disabled", () => {
    const r = toResult(raw(fixture("playground-response-ok.xml").replace('pok="f075', 'pok="e075')), NOW);
    expect(classify(r)).toBe("retry");
    expect(classify(r, { requireValidSignature: false })).toBe("confirmed");
  });

  it.each([
    [-1, "retry"],
    [-5, "retry"],
    [0, "verified"],
    [2, "permanent"],
    [3, "permanent"],
    [4, "permanent"],
    [6, "permanent"],
    [7, "permanent"],
    [8, "permanent"],
  ] as const)("error kod %d → %s", (code, outcome) => {
    expect(classify({ kind: "error", code, text: "", test: false, warnings: [], uuid: null, datOdmit: null })).toBe(outcome);
  });

  it("network errors, timeouts and HTTP 5xx → retry", () => {
    expect(classify(toResult(raw(null, { httpStatus: null, networkError: "ECONNREFUSED" })))).toBe("retry");
    expect(classify(toResult(raw(null, { httpStatus: null, networkError: "timeout", timedOut: true })))).toBe("retry");
    expect(classify(toResult(raw("<html>Bad gateway</html>", { httpStatus: 502 })))).toBe("retry");
  });
});
