import { SOAP_ACTION } from "./constants";

export interface RawResponse {
  /** null when no HTTP response arrived (network error / timeout). */
  httpStatus: number | null;
  body: string | null;
  xGlobalTransactionId: string | null;
  durationMs: number;
  /** Set when the request failed before an HTTP response was received. */
  networkError?: string;
  timedOut?: boolean;
}

export interface SendOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** POSTs a signed SOAP message to the EET endpoint. Never throws; failures are reported in the result. */
export async function send(signedXml: string, endpoint: string, opts: SendOptions = {}): Promise<RawResponse> {
  const { timeoutMs = 8000, fetchImpl = fetch } = opts;
  const started = performance.now();
  try {
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "text/xml; charset=utf-8",
        SOAPAction: `"${SOAP_ACTION}"`,
      },
      body: signedXml,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    const body = await res.text();
    return {
      httpStatus: res.status,
      body,
      xGlobalTransactionId: res.headers.get("x-global-transaction-id"),
      durationMs: Math.round(performance.now() - started),
    };
  } catch (e) {
    const err = e as Error;
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return {
      httpStatus: null,
      body: null,
      xGlobalTransactionId: null,
      durationMs: Math.round(performance.now() - started),
      networkError: timedOut ? `Časový limit ${timeoutMs} ms vypršel` : `${err.message}${err.cause ? ` (${String((err.cause as Error).message ?? err.cause)})` : ""}`,
      timedOut,
    };
  }
}
