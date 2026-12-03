import forge from "node-forge";

export interface SigningCredentials {
  privateKeyPem: string;
  /** DER certificate, base64 (no PEM armour) – goes into wsse:BinarySecurityToken. */
  certBase64: string;
  certPem: string;
  /** CN of the certificate subject; for a cash-register certificate this is the taxpayer's EIČ. */
  subjectCn: string;
  subject: string;
  issuer: string;
  validFrom: Date;
  validTo: Date;
}

export class CertificateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CertificateError";
  }
}

/**
 * Reads a cash-register certificate (PKCS#12, as issued by CA EET / DIS+).
 * node-forge is used because the FS files use legacy RC2-40 encryption that
 * OpenSSL 3+ (and therefore node:crypto) no longer supports by default.
 */
export function loadP12(p12: Uint8Array, password: string): SigningCredentials {
  let parsed: forge.pkcs12.Pkcs12Pfx;
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(Buffer.from(p12).toString("binary")));
    parsed = forge.pkcs12.pkcs12FromAsn1(asn1, false, password);
  } catch (e) {
    const msg = (e as Error).message ?? "";
    throw new CertificateError(
      /mac|password|decrypt/i.test(msg)
        ? "Nesprávné heslo k certifikátu nebo poškozený soubor."
        : `Soubor se nepodařilo načíst jako PKCS#12 (.p12): ${msg}`,
    );
  }

  const keyBags = [
    ...(parsed.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(parsed.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ];
  const certBags = parsed.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  const key = keyBags.find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!key) throw new CertificateError("Soubor neobsahuje soukromý klíč.");

  // Pick the certificate whose public key matches the private key (the file may also carry CA certs).
  const cert = certBags
    .map((b) => b.cert)
    .find((c): c is forge.pki.Certificate => {
      const pub = c?.publicKey as forge.pki.rsa.PublicKey | undefined;
      return !!pub?.n && pub.n.equals(key.n) && pub.e.equals(key.e);
    });
  if (!cert) throw new CertificateError("Soubor neobsahuje certifikát k soukromému klíči.");

  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  const utf8 = (v: unknown) => {
    try {
      return forge.util.decodeUtf8(String(v));
    } catch {
      return String(v);
    }
  };
  const fmt = (attrs: forge.pki.CertificateField[]) =>
    attrs.map((a) => `${a.shortName ?? a.name ?? a.type}=${utf8(a.value)}`).join(", ");

  return {
    privateKeyPem: forge.pki.privateKeyToPem(key),
    certBase64: forge.util.encode64(der),
    certPem: forge.pki.certificateToPem(cert),
    subjectCn: String(cert.subject.getField("CN")?.value ?? ""),
    subject: fmt(cert.subject.attributes),
    issuer: fmt(cert.issuer.attributes),
    validFrom: cert.validity.notBefore,
    validTo: cert.validity.notAfter,
  };
}

/** Checks a freshly uploaded certificate against the taxpayer's EIČ. Returns problems in Czech. */
export function checkCredentials(c: SigningCredentials, eic: string, now = new Date()): string[] {
  const problems: string[] = [];
  if (c.subjectCn !== eic) problems.push(`EIČ v certifikátu (${c.subjectCn || "chybí"}) neodpovídá zadanému EIČ ${eic}.`);
  if (now < c.validFrom) problems.push(`Certifikát je platný až od ${c.validFrom.toISOString().slice(0, 10)}.`);
  if (now > c.validTo) problems.push(`Platnost certifikátu skončila ${c.validTo.toISOString().slice(0, 10)}.`);
  return problems;
}
