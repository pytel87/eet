import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM envelope: version (1 byte) | IV (12) | auth tag (16) | ciphertext.
// The AAD binds each ciphertext to its owner and purpose, so a row copied to
// another user (or a password swapped into the certificate column) won't decrypt.
const VERSION = 1;

function key(): Buffer {
  const raw = process.env.CERT_ENCRYPTION_KEY;
  if (!raw) throw new Error("CERT_ENCRYPTION_KEY is not set");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("CERT_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return k;
}

export type SecretPurpose = "cert-p12" | "cert-password";

const aad = (userId: string, purpose: SecretPurpose) => Buffer.from(`eet:${purpose}:${userId}`);

export function encryptSecret(plain: Buffer, userId: string, purpose: SecretPurpose): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(aad(userId, purpose));
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), ct]);
}

export function decryptSecret(blob: Buffer, userId: string, purpose: SecretPurpose): Buffer {
  if (blob[0] !== VERSION) throw new Error("Unknown secret format");
  const iv = blob.subarray(1, 13);
  const tag = blob.subarray(13, 29);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(aad(userId, purpose));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(blob.subarray(29)), decipher.final()]);
}
