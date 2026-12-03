import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type Tx } from "@/db";
import type { EetEnvironment } from "@/lib/eet";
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

/** Optional patient identification for insurance reimbursement (not part of the EET message). */
export const customerInput = z.object({
  name: z.string().trim().max(100).optional(),
  id: z.string().trim().max(40).optional(),
});
export type CustomerInput = z.infer<typeof customerInput>;

/** Payment methods offered for new sales (card is kept in the DB enum only for old data). */
export const SALE_PAYMENT_METHODS = ["cash", "qr"] as const;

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
  paymentMethod: z.enum(SALE_PAYMENT_METHODS),
  note: z.string().trim().max(200).optional(),
  customer: customerInput.optional(),
});
export type SaleInput = z.infer<typeof saleInput>;

export class SaleError extends Error {}

type NewItem = {
  serviceId: string | null;
  name: string;
  unitPriceHalere: number;
  qty: number;
  stornoOfItemId?: string;
};

/**
 * Inserts a sale with a fresh receipt number inside `tx`. Receipt numbers are YYYY/NNNN per
 * user and year (Prague time) and gap-free, because the counter is updated in the same transaction.
 * The EET identity is snapshotted from the user's current settings.
 */
async function insertSale(
  tx: Tx,
  userId: string,
  s: {
    items: NewItem[];
    paymentMethod: PaymentMethod;
    note?: string;
    soldAt: Date;
    stornoOfSaleId?: string;
    customer?: { name?: string | null; id?: string | null };
  },
) {
  const [profile] = await tx
    .select({
      eic: eetProfiles.eic,
      idJednotky: eetProfiles.idJednotky,
      idPokl: eetProfiles.idPokl,
      environment: eetProfiles.environment,
      bankIban: eetProfiles.bankIban,
      hasCert: sql<boolean>`${eetProfiles.certP12Enc} is not null`,
    })
    .from(eetProfiles)
    .where(eq(eetProfiles.userId, userId));
  if (!profile?.hasCert) throw new SaleError("Nejdřív v Nastavení vyplňte údaje pro EET a nahrajte certifikát.");
  if (s.paymentMethod === "qr" && !s.stornoOfSaleId && !profile.bankIban)
    throw new SaleError("Pro QR platby nejdřív v Nastavení vyplňte bankovní účet.");

  const total = s.items.reduce((sum, i) => sum + i.unitPriceHalere * i.qty, 0);
  if (Math.abs(total) >= 10_000_000_000) throw new SaleError("Částka je příliš vysoká.");

  const year = pragueYear(s.soldAt);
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
      soldAt: s.soldAt,
      totalCzk: formatAmount(total),
      paymentMethod: s.paymentMethod,
      note: s.note || null,
      eetEnvironment: profile.environment,
      eic: profile.eic,
      idJednotky: profile.idJednotky,
      idPokl: profile.idPokl,
      stornoOfSaleId: s.stornoOfSaleId ?? null,
      customerName: s.customer?.name || null,
      customerId: s.customer?.id || null,
    })
    .returning({ id: sales.id, receiptNo: sales.receiptNo, totalCzk: sales.totalCzk });

  await tx.insert(saleItems).values(
    s.items.map((i) => ({
      saleId: sale.id,
      serviceId: i.serviceId,
      nameSnapshot: i.name,
      unitPriceCzk: formatAmount(i.unitPriceHalere),
      qty: i.qty,
      stornoOfItemId: i.stornoOfItemId ?? null,
    })),
  );
  return sale;
}

/** Commits the sale and its receipt number in one transaction, before anything is sent to EET. */
export async function createSale(userId: string, input: SaleInput, soldAt = new Date()) {
  const parsed = saleInput.parse(input);
  const total = parsed.items.reduce((sum, i) => sum + i.unitPriceHalere * i.qty, 0);
  if (total <= 0) throw new SaleError("Celková částka musí být kladná. Vrácení peněz se dělá stornem tržby.");

  // Items may carry an adjusted price; only check that referenced services belong to the user.
  const serviceIds = parsed.items.map((i) => i.serviceId).filter((x): x is string => !!x);
  if (serviceIds.length) {
    const owned = await db
      .select({ id: services.id })
      .from(services)
      .where(and(eq(services.userId, userId), inArray(services.id, serviceIds)));
    if (owned.length !== new Set(serviceIds).size) throw new SaleError("Neznámá služba.");
  }

  return db.transaction((tx) => insertSale(tx, userId, { ...parsed, soldAt }));
}

// ── Storno (refund / correction) ────────────────────────────────────────────

export const stornoInput = z.object({
  items: z.array(z.object({ itemId: z.string().uuid(), qty: z.number().int().min(1).max(99) })).min(1, "Vyberte, co se vrací"),
  paymentMethod: z.enum(SALE_PAYMENT_METHODS),
  note: z.string().trim().max(200).optional(),
});
export type StornoInput = z.infer<typeof stornoInput>;

/**
 * Records a refund or correction as a new negative sale (FS guidance "Storno a oprava"):
 * own receipt number, dated now, reported to EET like any other sale. EET has no link to
 * the original; we keep it in storno_of_sale_id / storno_of_item_id.
 */
export async function createStorno(userId: string, originalId: string, input: StornoInput, at = new Date()) {
  const parsed = stornoInput.parse(input);
  return db.transaction(async (tx) => {
    // Row lock: two stornos of the same sale can't both pass the quantity check.
    const [original] = await tx
      .select()
      .from(sales)
      .where(and(eq(sales.id, originalId), eq(sales.userId, userId)))
      .for("update");
    if (!original) throw new SaleError("Tržba nenalezena.");
    if (original.stornoOfSaleId) throw new SaleError("Storno nelze stornovat.");
    const [profile] = await tx
      .select({ environment: eetProfiles.environment })
      .from(eetProfiles)
      .where(eq(eetProfiles.userId, userId));
    if (profile && profile.environment !== original.eetEnvironment)
      throw new SaleError(
        original.eetEnvironment === "playground"
          ? "Testovací tržbu nelze stornovat v produkčním režimu – nebyla skutečně zaevidována."
          : "Produkční tržbu lze stornovat jen v produkčním režimu.",
      );
    if (original.eetStatus === "failed_permanent")
      throw new SaleError("Tržba nebyla v EET zaevidována, není co stornovat.");

    const items = await itemsWithRefunds(tx, originalId);
    const newItems: NewItem[] = [];
    for (const req of parsed.items) {
      const item = items.find((i) => i.id === req.itemId);
      if (!item) throw new SaleError("Neznámá položka.");
      if (req.qty > item.qty - item.refundedQty)
        throw new SaleError(`Položku „${item.nameSnapshot}“ už nelze vrátit v tomto množství.`);
      newItems.push({
        serviceId: item.serviceId,
        name: item.nameSnapshot,
        unitPriceHalere: -parseAmount(item.unitPriceCzk),
        qty: req.qty,
        stornoOfItemId: item.id,
      });
    }
    if (newItems.reduce((s, i) => s + i.unitPriceHalere * i.qty, 0) >= 0)
      throw new SaleError("Storno musí mít zápornou částku.");

    return insertSale(tx, userId, {
      items: newItems,
      paymentMethod: parsed.paymentMethod,
      note: parsed.note,
      soldAt: at,
      stornoOfSaleId: originalId,
      customer: { name: original.customerName, id: original.customerId },
    });
  });
}

/** Customer data isn't reported to EET, so it can be added or corrected at any time. */
export async function updateCustomer(userId: string, saleId: string, input: CustomerInput) {
  const c = customerInput.parse(input);
  const updated = await db
    .update(sales)
    .set({ customerName: c.name || null, customerId: c.id || null })
    .where(and(eq(sales.id, saleId), eq(sales.userId, userId)))
    .returning({ id: sales.id });
  if (!updated.length) throw new SaleError("Tržba nenalezena.");
}

async function itemsWithRefunds(q: Tx | typeof db, saleId: string) {
  const refunds = db
    .select({ itemId: saleItems.stornoOfItemId, qty: sql<number>`sum(${saleItems.qty})::int`.as("refunded_qty") })
    .from(saleItems)
    .groupBy(saleItems.stornoOfItemId)
    .as("refunds");
  const rows = await q
    .select({ item: saleItems, refundedQty: sql<number>`coalesce(${refunds.qty}, 0)::int` })
    .from(saleItems)
    .leftJoin(refunds, eq(refunds.itemId, saleItems.id))
    .where(eq(saleItems.saleId, saleId))
    .orderBy(asc(saleItems.id));
  return rows.map((r) => ({ ...r.item, refundedQty: r.refundedQty }));
}

// ── Reading sales ───────────────────────────────────────────────────────────

export interface SalesFilter {
  from: Date;
  to: Date; // exclusive
  status?: SaleStatus;
  /** Matches receipt number or customer name/identification. */
  q?: string;
  /** Only sales recorded in this EET environment; undefined = both. */
  environment?: EetEnvironment;
}

function filterWhere(userId: string, f: SalesFilter) {
  return and(
    eq(sales.userId, userId),
    gte(sales.soldAt, f.from),
    lt(sales.soldAt, f.to),
    f.status ? eq(sales.eetStatus, f.status) : undefined,
    f.environment ? eq(sales.eetEnvironment, f.environment) : undefined,
    f.q
      ? or(
          ilike(sales.receiptNo, `%${f.q}%`),
          sql`unaccent(lower(${sales.customerName})) like '%' || unaccent(lower(${f.q})) || '%'`,
          ilike(sales.customerId, `%${f.q}%`),
        )
      : undefined,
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
      stornoOfSaleId: sales.stornoOfSaleId,
      customerName: sales.customerName,
      customerId: sales.customerId,
      originalReceiptNo: sql<string | null>`(select o.receipt_no from sales o where o.id = "sales"."storno_of_sale_id")`,
      /** Sum of stornos of this sale (negative), null if none. */
      refundedCzk: sql<string | null>`(select sum(r.total_czk)::text from sales r where r.storno_of_sale_id = "sales"."id")`,
      itemsSummary: sql<string>`(select string_agg(case when i.qty > 1 then i.qty || '× ' || i.name_snapshot else i.name_snapshot end, ', ' order by i.id) from sale_items i where i.sale_id = "sales"."id")`,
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
  const [items, stornos, original] = await Promise.all([
    itemsWithRefunds(db, id),
    db
      .select({ id: sales.id, receiptNo: sales.receiptNo, totalCzk: sales.totalCzk, soldAt: sales.soldAt, eetStatus: sales.eetStatus })
      .from(sales)
      .where(and(eq(sales.stornoOfSaleId, id), eq(sales.userId, userId)))
      .orderBy(asc(sales.soldAt)),
    sale.stornoOfSaleId
      ? db
          .select({ id: sales.id, receiptNo: sales.receiptNo })
          .from(sales)
          .where(and(eq(sales.id, sale.stornoOfSaleId), eq(sales.userId, userId)))
          .then((r) => r[0] ?? null)
      : Promise.resolve(null),
  ]);
  const refundable = !sale.stornoOfSaleId && sale.eetStatus !== "failed_permanent" && items.some((i) => i.qty > i.refundedQty);
  return { ...sale, items, stornos, original, refundable };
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
export async function overduePending(userId: string, environment?: EetEnvironment, olderThanHours = 24) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int`, oldest: sql<Date | null>`min(${sales.soldAt})` })
    .from(sales)
    .where(
      and(
        eq(sales.userId, userId),
        eq(sales.eetStatus, "pending"),
        environment ? eq(sales.eetEnvironment, environment) : undefined,
        lt(sales.soldAt, sql`now() - make_interval(hours => ${olderThanHours})`),
      ),
    );
  return { count: r.n, oldest: r.oldest ? new Date(r.oldest) : null };
}

export async function failedCount(userId: string, environment?: EetEnvironment) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(sales)
    .where(
      and(
        eq(sales.userId, userId),
        eq(sales.eetStatus, "failed_permanent"),
        environment ? eq(sales.eetEnvironment, environment) : undefined,
      ),
    );
  return r.n;
}

/** Number of the user's sales per EET environment. */
export async function salesCountByEnvironment(userId: string) {
  const rows = await db
    .select({ environment: sales.eetEnvironment, n: sql<number>`count(*)::int` })
    .from(sales)
    .where(eq(sales.userId, userId))
    .groupBy(sales.eetEnvironment);
  const out = { playground: 0, production: 0 };
  for (const r of rows) out[r.environment] = r.n;
  return out;
}

/**
 * Deletes all of the user's Playground (test) sales, their items and EET messages, and the
 * test-connection messages. Test sales aren't legal records. Afterwards each year's receipt
 * counter is set back to the highest remaining (production) receipt number, so production
 * numbering starts at …/0001 when no real sale exists yet.
 */
export async function deletePlaygroundData(userId: string) {
  return db.transaction(async (tx) => {
    const testSales = tx
      .select({ id: sales.id })
      .from(sales)
      .where(and(eq(sales.userId, userId), eq(sales.eetEnvironment, "playground")));

    // A production storno never points at a test sale (createStorno forbids it), but be safe.
    const [{ blocked }] = await tx
      .select({ blocked: sql<number>`count(*)::int` })
      .from(sales)
      .where(and(eq(sales.userId, userId), eq(sales.eetEnvironment, "production"), inArray(sales.stornoOfSaleId, testSales)));
    if (blocked) throw new SaleError("Některé testovací tržby mají produkční storno, nelze je smazat.");

    const subs = await tx
      .delete(eetSubmissions)
      .where(and(eq(eetSubmissions.userId, userId), eq(eetSubmissions.environment, "playground")))
      .returning({ id: eetSubmissions.id });
    // Stornos first: their items reference the original items.
    const stornos = await tx
      .delete(sales)
      .where(and(eq(sales.userId, userId), eq(sales.eetEnvironment, "playground"), sql`${sales.stornoOfSaleId} is not null`))
      .returning({ id: sales.id });
    const deleted = await tx
      .delete(sales)
      .where(and(eq(sales.userId, userId), eq(sales.eetEnvironment, "playground")))
      .returning({ id: sales.id });

    await tx.execute(sql`
      update receipt_counters c
         set last_no = coalesce((
           select max(substring(s.receipt_no from '^[0-9]{4}/([0-9]+)$')::int)
             from sales s
            where s.user_id = c.user_id and s.receipt_no like c.year || '/%'
         ), 0)
       where c.user_id = ${userId}`);

    return { sales: stornos.length + deleted.length, submissions: subs.length };
  });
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
