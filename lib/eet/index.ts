// EET 2.0 client: build → sign → send → parse → classify. No Next.js dependencies.
import { buildTrzba, type BuiltTrzba, type TrzbaInput } from "./build";
import { classify, toResult, type EetResult, type Outcome } from "./classify";
import type { SigningCredentials } from "./p12";
import { MAX_MESSAGE_BYTES } from "./constants";
import { send, type RawResponse, type SendOptions } from "./send";
import { signEnvelope } from "./sign";

export * from "./build";
export * from "./classify";
export * from "./constants";
export * from "./format";
export * from "./p12";
export * from "./parse";
export * from "./send";
export * from "./sign";

export interface SubmitResult {
  built: BuiltTrzba;
  requestXml: string;
  raw: RawResponse;
  result: EetResult;
  outcome: Outcome;
}

/**
 * Submits one sale. Throws EetValidationError before sending if a field is malformed;
 * any transport or FS problem is reported in the result instead of being thrown.
 */
export async function submitTrzba(args: {
  input: TrzbaInput;
  credentials: SigningCredentials;
  endpoint: string;
  send?: SendOptions;
  requireValidSignature?: boolean;
}): Promise<SubmitResult> {
  const built = buildTrzba(args.input);
  const requestXml = signEnvelope(built.xml, args.credentials);
  if (Buffer.byteLength(requestXml) > MAX_MESSAGE_BYTES) throw new Error("Zpráva pro EET je větší než 12 kB");
  const raw = await send(requestXml, args.endpoint, args.send);
  const result = toResult(raw);
  const outcome = classify(result, { expectedUuid: built.uuid, requireValidSignature: args.requireValidSignature });
  return { built, requestXml, raw, result, outcome };
}
