import "server-only";
import { and, asc, count, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { db, schema } from "@/db";
import {
  CertificateError,
  ENDPOINTS,
  EetValidationError,
  checkCredentials,
  describe,
  loadP12,
  parseAmount,
  submitTrzba,
  type EetEnvironment,
  type SigningCredentials,
  type SubmitResult,
} from "@/lib/eet";
import { decryptSecret, encryptSecret } from "./secrets";

const { eetProfiles, sales, eetSubmissions } = schema;

/** Deployment-wide guard: EET_ENV=playground (the default) forbids sending to production. */
export function productionAllowed(): boolean {
  return process.env.EET_ENV === "production";
}

function endpointFor(env: EetEnvironment): string {
  const override = env === "playground" ? process.env.EET_ENDPOINT_URL_PLAYGROUND : process.env.EET_ENDPOINT_URL_PRODUCTION;
  return override || ENDPOINTS[env];
}

// ── Profile & certificate ───────────────────────────────────────────────────

export async function getProfile(userId: string) {
  const [p] = await db
    .select({
      eic: eetProfiles.eic,
      idJednotky: eetProfiles.idJednotky,
      idPokl: eetProfiles.idPokl,
      environment: eetProfiles.environment,
      hasCertificate: sql<boolean>`${eetProfiles.certP12Enc} is not null`,
      certSubject: eetProfiles.certSubject,
      certValidFrom: eetProfiles.certValidFrom,
      certValidTo: eetProfiles.certValidTo,
      receiptHeader: eetProfiles.receiptHeader,
      receiptShowPok: eetProfiles.receiptShowPok,
      bankIban: eetProfiles.bankIban,
      updatedAt: eetProfiles.updatedAt,
    })
    .from(eetProfiles)
    .where(eq(eetProfiles.userId, userId));
  return p ?? null;
}
export type Profile = NonNullable<Awaited<ReturnType<typeof getProfile>>>;

export async function saveProfileSettings(
  userId: string,
  s: {
    eic: string;
    idJednotky: string;
    idPokl: string;
    environment: EetEnvironment;
    receiptHeader: string;
    receiptShowPok: boolean;
    bankIban: string | null;
  },
) {
  if (s.environment === "production" && !productionAllowed())
    throw new Error("Produkční prostředí je v tomto nasazení vypnuté (EET_ENV=playground).");
  await db
    .insert(eetProfiles)
    .values({ userId, ...s })
    .onConflictDoUpdate({ target: eetProfiles.userId, set: { ...s, updatedAt: new Date() } });
}

/** Validates the .p12 (password, matching EIČ, validity) and stores it encrypted. */
export async function saveCertificate(userId: string, p12: Buffer, password: string) {
  const profile = await getProfile(userId);
  if (!profile) throw new CertificateError("Nejdřív uložte EIČ a údaje provozovny.");
  const creds = loadP12(p12, password);
  const problems = checkCredentials(creds, profile.eic);
  if (problems.length) throw new CertificateError(problems.join(" "));
  await db
    .update(eetProfiles)
    .set({
      certP12Enc: encryptSecret(p12, userId, "cert-p12"),
      certPasswordEnc: encryptSecret(Buffer.from(password, "utf8"), userId, "cert-password"),
      certSubject: `${creds.subject} (vydal: ${creds.issuer})`,
      certValidFrom: creds.validFrom,
      certValidTo: creds.validTo,
      updatedAt: new Date(),
    })
    .where(eq(eetProfiles.userId, userId));
  return creds;
}

/** Decrypts and parses the user's certificate. Only call right before signing. */
async function loadCredentials(userId: string): Promise<SigningCredentials> {
  const [row] = await db
    .select({ p12: eetProfiles.certP12Enc, pwd: eetProfiles.certPasswordEnc })
    .from(eetProfiles)
    .where(eq(eetProfiles.userId, userId));
  if (!row?.p12 || !row.pwd) throw new CertificateError("Certifikát pro EET není nahraný.");
  const creds = loadP12(decryptSecret(row.p12, userId, "cert-p12"), decryptSecret(row.pwd, userId, "cert-password").toString("utf8"));
  if (new Date() > creds.validTo) throw new CertificateError("Platnost certifikátu pro EET skončila.");
  return creds;
}

// ── Audit ───────────────────────────────────────────────────────────────────

async function recordSubmission(userId: string, saleId: string | null, env: EetEnvironment, r: SubmitResult) {
  const res = r.result;
  await db.insert(eetSubmissions).values({
    userId,
    saleId,
    environment: env,
    uuidZpravy: r.built.uuid,
    sentAt: new Date(Date.now() - r.raw.durationMs),
    firstSend: r.built.fields.hlavicka.prvni_zaslani === "true",
    verification: r.built.fields.hlavicka.overeni === "true",
    httpStatus: r.raw.httpStatus,
    responseKind: res.kind,
    errorCode: res.kind === "error" ? res.code : null,
    errorText: res.kind === "ok" ? (res.signature.valid ? null : res.signature.problem) : res.text,
    warnings: res.kind === "ok" || res.kind === "error" ? res.warnings : null,
    pok: res.kind === "ok" ? res.pok : null,
    signatureValid: res.kind === "ok" ? res.signature.valid : null,
    xGlobalTransactionId: r.raw.xGlobalTransactionId,
    requestXml: r.requestXml,
    responseXml: r.raw.body,
    durationMs: r.raw.durationMs,
  });
  console.info(
    `[eet] ${env} sale=${saleId ?? "-"} uuid=${r.built.uuid} outcome=${r.outcome} http=${r.raw.httpStatus} ` +
      `xgtid=${r.raw.xGlobalTransactionId ?? "-"} ${r.raw.durationMs}ms ${describe(res)}`,
  );
  metric("eet.submission", 1, { outcome: r.outcome, environment: env });
  metric("eet.submission.duration_ms", r.raw.durationMs, { outcome: r.outcome, environment: env });
}

// ── Test connection (verification mode) ─────────────────────────────────────

export async function testConnection(userId: string) {
  const profile = await getProfile(userId);
  if (!profile) throw new Error("Nejdřív uložte nastavení EET.");
  if (profile.environment === "production" && !productionAllowed())
    throw new Error("Produkční prostředí je v tomto nasazení vypnuté.");
  const credentials = await loadCredentials(userId);
  const r = await submitTrzba({
    input: {
      firstSend: true,
      verification: true,
      eic: profile.eic,
      idJednotky: profile.idJednotky,
      idPokl: profile.idPokl,
      poradCis: `TEST-${Date.now()}`,
      soldAt: new Date(),
      totalHalere: 100,
    },
    credentials,
    endpoint: endpointFor(profile.environment),
  });
  await recordSubmission(userId, null, profile.environment, r);
  return {
    ok: r.outcome === "verified",
    message: describe(r.result),
    warnings: r.result.kind === "error" || r.result.kind === "ok" ? r.result.warnings : [],
    xGlobalTransactionId: r.raw.xGlobalTransactionId,
    durationMs: r.raw.durationMs,
  };
}

// ── Sales submission ────────────────────────────────────────────────────────

const LOCK_SECONDS = 60;

/** Minutes until the next retry after `attempts` failed attempts: 1, 2, 4 … capped at 60. */
export function backoffMinutes(attempts: number): number {
  return Math.min(60, 2 ** Math.max(0, attempts - 1));
}

export type SubmitOutcome =
  | { status: "confirmed"; pok: string; warnings: { code: number; text: string }[] }
  | { status: "pending"; message: string }
  | { status: "failed_permanent"; message: string }
  | { status: "busy" };

/**
 * Sends a pending sale to EET (first send or resend) and updates its status.
 * A short DB lease prevents the cron job and the sale screen from sending the same sale concurrently.
 */
export async function submitSale(saleId: string, opts: { timeoutMs?: number } = {}): Promise<SubmitOutcome> {
  const [sale] = await db
    .update(sales)
    .set({ eetLockedUntil: sql`now() + make_interval(secs => ${LOCK_SECONDS})` })
    .where(
      and(
        eq(sales.id, saleId),
        eq(sales.eetStatus, "pending"),
        or(isNull(sales.eetLockedUntil), lt(sales.eetLockedUntil, sql`now()`)),
      ),
    )
    .returning();
  if (!sale) return { status: "busy" };

  const release = async (set: Partial<typeof sales.$inferInsert>) => {
    await db
      .update(sales)
      .set({ ...set, eetLockedUntil: null })
      .where(eq(sales.id, saleId));
  };
  const scheduleRetry = async (message: string) => {
    const attempts = sale.eetAttempts + 1;
    await release({
      eetAttempts: attempts,
      eetLastError: message,
      eetNextAttemptAt: new Date(Date.now() + backoffMinutes(attempts) * 60_000),
    });
    return { status: "pending" as const, message };
  };

  if (sale.eetEnvironment === "production" && !productionAllowed())
    return scheduleRetry("Produkční odesílání je v tomto nasazení vypnuté.");

  let credentials: SigningCredentials;
  try {
    credentials = await loadCredentials(sale.userId);
  } catch (e) {
    return scheduleRetry((e as Error).message);
  }

  // prvni_zaslani is true only if no real (non-verification) message was ever sent for this sale.
  const [{ n: previous }] = await db
    .select({ n: count() })
    .from(eetSubmissions)
    .where(and(eq(eetSubmissions.saleId, saleId), eq(eetSubmissions.verification, false)));

  let r: SubmitResult;
  try {
    r = await submitTrzba({
      input: {
        firstSend: previous === 0,
        eic: sale.eic,
        idJednotky: sale.idJednotky,
        idPokl: sale.idPokl,
        poradCis: sale.receiptNo,
        soldAt: sale.soldAt,
        totalHalere: parseAmount(sale.totalCzk),
      },
      credentials,
      endpoint: endpointFor(sale.eetEnvironment),
      send: { timeoutMs: opts.timeoutMs ?? 8000 },
    });
  } catch (e) {
    if (e instanceof EetValidationError) {
      await release({ eetStatus: "failed_permanent", eetLastError: e.message });
      return { status: "failed_permanent", message: e.message };
    }
    return scheduleRetry(`Chyba při přípravě zprávy: ${(e as Error).message}`);
  }

  await recordSubmission(sale.userId, saleId, sale.eetEnvironment, r);
  const res = r.result;
  const message = describe(res);

  if (r.outcome === "confirmed" && res.kind === "ok") {
    await release({
      eetStatus: "confirmed",
      pok: res.pok,
      eetConfirmedAt: new Date(),
      eetWarnings: res.warnings,
      eetLastError: null,
      eetNextAttemptAt: null,
      eetAttempts: sale.eetAttempts + 1,
    });
    return { status: "confirmed", pok: res.pok, warnings: res.warnings };
  }
  if (r.outcome === "permanent") {
    await release({ eetStatus: "failed_permanent", eetLastError: message, eetAttempts: sale.eetAttempts + 1 });
    return { status: "failed_permanent", message };
  }
  return scheduleRetry(message);
}

/** Cron entry point: resend every pending sale that is due. */
export async function retryPendingSales(limit = 25) {
  const due = await db
    .select({ id: sales.id })
    .from(sales)
    .where(
      and(
        eq(sales.eetStatus, "pending"),
        or(
          lte(sales.eetNextAttemptAt, sql`now()`),
          // never attempted (e.g. the function died right after the sale was saved)
          and(isNull(sales.eetNextAttemptAt), lt(sales.createdAt, sql`now() - interval '1 minute'`)),
        ),
        or(isNull(sales.eetLockedUntil), lt(sales.eetLockedUntil, sql`now()`)),
      ),
    )
    .orderBy(asc(sales.soldAt))
    .limit(limit);

  const results: Record<string, number> = {};
  for (const { id } of due) {
    const r = await submitSale(id, { timeoutMs: 10_000 });
    results[r.status] = (results[r.status] ?? 0) + 1;
  }
  return { checked: due.length, results };
}
