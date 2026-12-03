import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const czk = (name: string) => numeric(name, { precision: 10, scale: 2 });

// ── Better Auth (email + password, sign-up disabled) ────────────────────────
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: tstz("created_at").notNull().defaultNow(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: tstz("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: tstz("created_at").notNull().defaultNow(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: tstz("access_token_expires_at"),
  refreshTokenExpiresAt: tstz("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: tstz("created_at").notNull().defaultNow(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: tstz("expires_at").notNull(),
  createdAt: tstz("created_at").notNull().defaultNow(),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// ── EET ──────────────────────────────────────────────────────────────────────
export const eetEnvironment = pgEnum("eet_environment", ["playground", "production"]);
export const paymentMethod = pgEnum("payment_method", ["cash", "card", "qr"]);
export const eetStatus = pgEnum("eet_status", ["pending", "confirmed", "failed_permanent", "not_reportable"]);
export const responseKind = pgEnum("eet_response_kind", ["ok", "error", "network", "invalid"]);

export const eetProfiles = pgTable("eet_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  eic: text("eic").notNull(),
  idJednotky: text("id_jednotky").notNull(),
  idPokl: text("id_pokl").notNull().default("HYG1"),
  environment: eetEnvironment("environment").notNull().default("playground"),
  /** AES-256-GCM, see lib/secrets.ts. */
  certP12Enc: bytea("cert_p12_enc"),
  certPasswordEnc: bytea("cert_password_enc"),
  certSubject: text("cert_subject"),
  certValidFrom: tstz("cert_valid_from"),
  certValidTo: tstz("cert_valid_to"),
  /** Seller identification printed at the top of receipts (name, address, IČO). */
  receiptHeader: text("receipt_header").notNull().default(""),
  /** Whether receipts show the EET codes (POK). Pending the final legal requirement. */
  receiptShowPok: boolean("receipt_show_pok").notNull().default(true),
  /** Account for QR payments (QR Platba / SPAYD), stored as IBAN. */
  bankIban: text("bank_iban"),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    priceCzk: czk("price_czk").notNull(),
    active: boolean("active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: tstz("created_at").notNull().defaultNow(),
  },
  (t) => [index("services_user_idx").on(t.userId, t.sort)],
);

export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    receiptNo: text("receipt_no").notNull(),
    soldAt: tstz("sold_at").notNull(),
    totalCzk: czk("total_czk").notNull(),
    paymentMethod: paymentMethod("payment_method").notNull(),
    eetStatus: eetStatus("eet_status").notNull().default("pending"),
    pok: text("pok"),
    eetConfirmedAt: tstz("eet_confirmed_at"),
    note: text("note"),
    /** Optional patient identification for health-insurance reimbursement. Printed on the receipt, never sent to EET. */
    customerName: text("customer_name"),
    /** Date of birth or insurance number, as the insurer requires. */
    customerId: text("customer_id"),
    createdAt: tstz("created_at").notNull().defaultNow(),
    // Snapshot of the EET identity at the time of sale: resends must carry identical
    // values (spec §4 uniqueness), even if the user later edits her settings.
    eetEnvironment: eetEnvironment("eet_environment").notNull(),
    eic: text("eic").notNull(),
    idJednotky: text("id_jednotky").notNull(),
    idPokl: text("id_pokl").notNull(),
    // Retry bookkeeping
    eetAttempts: integer("eet_attempts").notNull().default(0),
    eetNextAttemptAt: tstz("eet_next_attempt_at"),
    eetLockedUntil: tstz("eet_locked_until"),
    eetLastError: text("eet_last_error"),
    eetWarnings: jsonb("eet_warnings").$type<{ code: number; text: string }[]>(),
    /** Set on a storno (negative sale): the sale it refunds/corrects. EET itself has no such link. */
    stornoOfSaleId: uuid("storno_of_sale_id").references((): AnyPgColumn => sales.id, { onDelete: "restrict" }),
  },
  (t) => [
    uniqueIndex("sales_user_receipt_uq").on(t.userId, t.receiptNo),
    index("sales_storno_idx").on(t.stornoOfSaleId),
    index("sales_user_sold_idx").on(t.userId, t.soldAt),
    index("sales_pending_idx").on(t.eetNextAttemptAt).where(sql`${t.eetStatus} = 'pending'`),
  ],
);

export const saleItems = pgTable(
  "sale_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
    nameSnapshot: text("name_snapshot").notNull(),
    unitPriceCzk: czk("unit_price_czk").notNull(),
    qty: integer("qty").notNull(),
    /** On storno items: the original item being refunded (limits refundable quantity). */
    stornoOfItemId: uuid("storno_of_item_id").references((): AnyPgColumn => saleItems.id, { onDelete: "restrict" }),
  },
  (t) => [index("sale_items_sale_idx").on(t.saleId), index("sale_items_storno_idx").on(t.stornoOfItemId)],
);

export const eetSubmissions = pgTable(
  "eet_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    /** null for "Test connection" messages that aren't tied to a sale. */
    saleId: uuid("sale_id").references(() => sales.id, { onDelete: "restrict" }),
    environment: eetEnvironment("environment").notNull(),
    uuidZpravy: text("uuid_zpravy").notNull(),
    sentAt: tstz("sent_at").notNull(),
    firstSend: boolean("first_send").notNull(),
    verification: boolean("verification").notNull(),
    httpStatus: integer("http_status"),
    responseKind: responseKind("response_kind").notNull(),
    errorCode: integer("error_code"),
    errorText: text("error_text"),
    warnings: jsonb("warnings").$type<{ code: number; text: string }[]>(),
    pok: text("pok"),
    signatureValid: boolean("signature_valid"),
    xGlobalTransactionId: text("x_global_transaction_id"),
    requestXml: text("request_xml").notNull(),
    responseXml: text("response_xml"),
    durationMs: integer("duration_ms").notNull(),
  },
  (t) => [index("eet_submissions_sale_idx").on(t.saleId, t.sentAt), index("eet_submissions_user_idx").on(t.userId, t.sentAt)],
);

export const receiptCounters = pgTable(
  "receipt_counters",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    lastNo: integer("last_no").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.year] })],
);
