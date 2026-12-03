import "server-only";
import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { formatAmount, parseAmount } from "@/lib/eet";
import { pragueYear } from "@/lib/time";

const { sales, saleItems, services, eetProfiles, eetSubmissions, receiptCounters } = schema;

export const PAYMENT_METHODS = ["cash", "card", "qr"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const SALE_STATUSES = ["pending", "confirmed", "failed_permanent", "not_reportable"] as const;
export type SaleStatus = (typeof SALE_STATUSES)[number];

// Every function here takes the userId from the session and scopes every query by it.

// ── Price list ──────────────────────────────────────────────────────────────

export async function listServices(userId: string, opts: { activeOnly?: boolean } = {}) {
  return db
    .select()
    .from(services)
    .where(opts.activeOnly ? and(eq(services.userId, userId), eq(services.active, true)) : eq(services.userId, userId))
    .orderBy(asc(services.sort), asc(services.createdAt));
}

export const serviceInput = z.object({
  name: z.string().trim().min(1, "Zadejte název").max(80),
  price: z.string().trim().regex(/^\d{1,8}([.,]\d{1,2})?$/, "Neplatná cena"),
});

export async function createService(userId: string, input: z.infer<typeof serviceInput>) {
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${services.sort}), 0)` })
    .from(services)
    .where(eq(services.userId, userId));
  await db.insert(services).values({
    userId,
    name: input.name,
    priceCzk: formatAmount(parseAmount(input.price.replace(",", "."))),
    sort: Number(max) + 10,
  });
}

export async function updateService(userId: string, id: string, patch: Partial<z.infer<typeof serviceInput>> & { active?: boolean }) {
  await db
    .update(services)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.price !== undefined ? { priceCzk: formatAmount(parseAmount(patch.price.replace(",", "."))) } : {}),
      ...(patch.active !== undefined ? { active: patch.active } : {}),
    })
    .where(and(eq(services.id, id), eq(services.userId, userId)));
}

export async function moveService(userId: string, id: string, direction: "up" | "down") {
  await db.transaction(async (tx) => {
    const list = await tx
      .select({ id: services.id })
      .from(services)
      .where(eq(services.userId, userId))
      .orderBy(asc(services.sort), asc(services.createdAt));
    const i = list.findIndex((s) => s.id === id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    for (const [idx, s] of list.entries())
      await tx.update(services).set({ sort: (idx + 1) * 10 }).where(and(eq(services.id, s.id), eq(services.userId, userId)));
  });
}

export async function deleteService(userId: string, id: string) {
  // Past sales keep their name/price snapshot; service_id becomes null.
  await db.delete(services).where(and(eq(services.id, id), eq(services.userId, userId)));
}

// ── Creating a sale ─────────────────────────────────────────────────────────

export const saleInput = z.object({
  items: z
    .array(
      z.object({
        serviceId: z.string().uuid().nullable(),
        name: z.string().trim().min(1).max(80),
        unitPriceHalere: z.number().int().min(-9_999_999_999).max(9_999_999_999),
        qty: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "Přidejte alespoň jednu položku"),
  paymentMethod: z.enum(PAYMENT_METHODS),
  note: z.string().trim().max(200).optional(),
});
export type SaleInput = z.infer<typeof saleInput>;

export class SaleError extends Error {}

/**
 * Commits the sale and its receipt number in one transaction, before anything is sent to EET.
 * Receipt numbers are YYYY/NNNN per user and year (Prague time), gap-free.
 */
export async function createSale(userId: string, input: SaleInput, soldAt = new Date()) {
  const parsed = saleInput.parse(input);
  const total = parsed.items.reduce((sum, i) => sum + i.unitPriceHalere * i.qty, 0);
  if (Math.abs(total) >= 10_000_000_000) throw new SaleError("Částka je příliš vysoká.");

  // Items may carry an adjusted price; only check that referenced services belong to the user.
  const serviceIds = parsed.items.map((i) => i.serviceId).filter((x): x is string => !!x);
  if (serviceIds.length) {
    const owned = await db
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.userId, userId), inArray(services.id, serviceIds)));
    if (owned.length !== new Set(serviceIds).size) throw new SaleError("Neznámá služba.");
  }

  return db.transaction(async (tx) => {
    const [profile] = await tx
      .select({
        eic: eetProfiles.eic,
        idJednotky: eetProfiles.idJednotky,
        idPokl: eetProfiles.idPokl,
        environment: eetProfiles.environment,
        hasCert: sql<boolean>`${eetProfiles.certP12Enc} is not null`,
      })
      .from(eetProfiles)
      .where(eq(eetProfiles.userId, userId));
    if (!profile?.hasCert) throw new SaleError("Nejdřív v Nastavení vyplňte údaje pro EET a nahrajte certifikát.");

    const year = pragueYear(soldAt);
    const [{ lastNo }] = await tx
      .insert(receiptCounters)
      .values({ userId, year, lastNo: 1 })
      .onConflictDoUpdate({
        target: [receiptCounters.userId, receiptCounters.year],
        set: { lastNo: sql`${receiptCounters.lastNo} + 1` },
      })
      .returning({ lastNo: receiptCounters.lastNo });
    const receiptNo = `${year}/${String(lastNo).padStart(4, "0")}`;

    const [sale] = await tx
      .insert(sales)
      .values({
        userId,
        receiptNo,
        soldAt,
        totalCzk: formatAmount(total),
        paymentMethod: parsed.paymentMethod,
        note: parsed.note || null,
        eetEnvironment: profile.environment,
        eic: profile.eic,
        idJednotky: profile.idJednotky,
        idPokl: profile.idPokl,
      })
      .returning({ id: sales.id, receiptNo: sales.receiptNo });

    await tx.insert(saleItems).values(
      parsed.items.map((i) => ({
        saleId: sale.id,
        serviceId: i.serviceId,
        nameSnapshot: i.name,
        unitPriceCzk: formatAmount(i.unitPriceHalere),
        qty: i.qty,
      })),
    );
    return sale;
  });
}

// ── Reading sales ───────────────────────────────────────────────────────────

export interface SalesFilter {
  from: Date;
  to: Date; // exclusive
  status?: SaleStatus;
}

function filterWhere(userId: string, f: SalesFilter) {
  return and(
    eq(sales.userId, userId),
    gte(sales.soldAt, f.from),
    lt(sales.soldAt, f.to),
    f.status ? eq(sales.eetStatus, f.status) : undefined,
  );
}

export async function listSales(userId: string, f: SalesFilter) {
  return db
    .select({
      id: sales.id,
      receiptNo: sales.receiptNo,
      soldAt: sales.soldAt,
      totalCzk: sales.totalCzk,
      paymentMethod: sales.paymentMethod,
      eetStatus: sales.eetStatus,
      pok: sales.pok,
      eetEnvironment: sales.eetEnvironment,
      eetLastError: sales.eetLastError,
    })
    .from(sales)
    .where(filterWhere(userId, f))
    .orderBy(desc(sales.soldAt));
}

/** Totals per payment method, computed in SQL on numeric (no float rounding). */
export async function salesTotals(userId: string, f: SalesFilter) {
  const rows = await db
    .select({
      paymentMethod: sales.paymentMethod,
      count: sql<number>`count(*)::int`,
      total: sql<string>`coalesce(sum(${sales.totalCzk}), 0)::numeric(12,2)::text`,
    })
    .from(sales)
    .where(filterWhere(userId, f))
    .groupBy(sales.paymentMethod);
  const byMethod = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, { count: 0, total: "0.00" }])) as Record<
    PaymentMethod,
    { count: number; total: string }
  >;
  for (const r of rows) byMethod[r.paymentMethod] = { count: r.count, total: r.total };
  const total = formatAmount(rows.reduce((s, r) => s + parseAmount(r.total), 0));
  return { byMethod, total, count: rows.reduce((s, r) => s + r.count, 0) };
}

export async function getSale(userId: string, id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const [sale] = await db
    .select()
    .from(sales)
    .where(and(eq(sales.id, id), eq(sales.userId, userId)));
  if (!sale) return null;
  const items = await db.select().from(saleItems).where(eq(saleItems.saleId, id)).orderBy(asc(saleItems.id));
  return { ...sale, items };
}

export async function getSubmissions(userId: string, saleId: string) {
  return db
    .select()
    .from(eetSubmissions)
    .where(and(eq(eetSubmissions.saleId, saleId), eq(eetSubmissions.userId, userId)))
    .orderBy(desc(eetSubmissions.sentAt));
}

export async function getSubmission(userId: string, id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const [s] = await db
    .select()
    .from(eetSubmissions)
    .where(and(eq(eetSubmissions.id, id), eq(eetSubmissions.userId, userId)));
  return s ?? null;
}

/** Sales that should have reached EET long ago (the law expects ≤ 48 h after a connection outage). */
export async function overduePending(userId: string, olderThanHours = 24) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int`, oldest: sql<Date | null>`min(${sales.soldAt})` })
    .from(sales)
    .where(
      and(
        eq(sales.userId, userId),
        eq(sales.eetStatus, "pending"),
        lt(sales.soldAt, sql`now() - make_interval(hours => ${olderThanHours})`),
      ),
    );
  return { count: r.n, oldest: r.oldest ? new Date(r.oldest) : null };
}

export async function failedCount(userId: string) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sales)
    .where(and(eq(sales.userId, userId), eq(sales.eetStatus, "failed_permanent")));
  return r.n;
}

export async function lastTestSubmissions(userId: string, limit = 5) {
  return db
    .select({
      id: eetSubmissions.id,
      sentAt: eetSubmissions.sentAt,
      environment: eetSubmissions.environment,
      responseKind: eetSubmissions.responseKind,
      errorCode: eetSubmissions.errorCode,
      errorText: eetSubmissions.errorText,
      xGlobalTransactionId: eetSubmissions.xGlobalTransactionId,
    })
    .from(eetSubmissions)
    .where(and(eq(eetSubmissions.userId, userId), sql`${eetSubmissions.saleId} is null`))
    .orderBy(desc(eetSubmissions.sentAt))
    .limit(limit);
}
