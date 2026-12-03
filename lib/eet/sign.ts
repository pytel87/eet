import { randomUUID } from "node:crypto";
import { SignedXml } from "xml-crypto";
import { ALG, NS, WSS } from "./constants";
import { buildEnvelope } from "./build";
import type { SigningCredentials } from "./p12";

const BODY_XPATH = `/*[local-name(.)='Envelope' and namespace-uri(.)='${NS.soap}']/*[local-name(.)='Body' and namespace-uri(.)='${NS.soap}']`;
const SECURITY_XPATH = `//*[local-name(.)='Security' and namespace-uri(.)='${NS.wsse}']`;

/**
 * Wraps a <tns:Trzba> element in a SOAP envelope and signs it with WS-Security
 * exactly as spec §5.2 requires: one Reference (soap:Body), Exclusive C14N,
 * SHA-256 digest, RSA-SHA256 signature, certificate in a BinarySecurityToken
 * referenced via SecurityTokenReference. No Timestamp, no WS-Addressing.
 */
export function signEnvelope(trzbaXml: string, creds: SigningCredentials): string {
  const tokenId = `X509-${randomUUID()}`;
  const envelope = buildEnvelope(trzbaXml, creds.certBase64, { token: tokenId, body: `Body-${randomUUID()}` });

  const sig = new SignedXml({
    privateKey: creds.privateKeyPem,
    canonicalizationAlgorithm: ALG.excC14n,
    signatureAlgorithm: ALG.rsaSha256,
    idMode: "wssecurity",
    getKeyInfoContent: () =>
      `<wsse:SecurityTokenReference><wsse:Reference URI="#${tokenId}" ValueType="${WSS.x509v3}"/></wsse:SecurityTokenReference>`,
  });
  sig.addReference({ xpath: BODY_XPATH, transforms: [ALG.excC14n], digestAlgorithm: ALG.sha256 });
  sig.computeSignature(envelope, {
    prefix: "ds",
    location: { reference: SECURITY_XPATH, action: "append" },
    existingPrefixes: { wsse: NS.wsse, soap: NS.soap },
  });
  const signed = sig.getSignedXml();
  return signed.startsWith("<?xml") ? signed : `<?xml version="1.0" encoding="UTF-8"?>${signed}`;
}
