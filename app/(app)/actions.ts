"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CertificateError, PATTERNS } from "@/lib/eet";
import { auth } from "@/lib/server/auth";
import {
  getProfile,
  productionAllowed,
  saveCertificate,
  saveProfileSettings,
  submitSale,
  testConnection,
  type SubmitOutcome,
} from "@/lib/server/eet-service";
import {
  SaleError,
  createSale,
  createService,
  deleteService,
  getSale,
  moveService,
  serviceInput,
  updateService,
  type SaleInput,
} from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";

// Every action re-reads the session: server actions are reachable by direct POST.

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}

// ── Sale ────────────────────────────────────────────────────────────────────

export type CreateSaleResult =
  | { ok: true; saleId: string; receiptNo: string; eet: SubmitOutcome }
  | { ok: false; error: string };

export async function createSaleAction(input: SaleInput): Promise<CreateSaleResult> {
  const user = await requireUser();
  let sale: { id: string; receiptNo: string };
  try {
    // 1) commit the sale + receipt number, 2) only then talk to EET
    sale = await createSale(user.id, input);
  } catch (e) {
    if (e instanceof SaleError) return { ok: false, error: e.message };
    if (e instanceof z.ZodError) return { ok: false, error: "Neplatné položky prodeje." };
    throw e;
  }
  let eet: SubmitOutcome;
  try {
    eet = await submitSale(sale.id, { timeoutMs: 8000 });
  } catch (e) {
    // The sale is saved; the cron job will send it.
    console.error("[eet] submit after create failed", e);
    eet = { status: "pending", message: "Odeslání se nepodařilo, zkusíme to znovu automaticky." };
  }
  revalidatePath("/", "layout");
  return { ok: true, saleId: sale.id, receiptNo: sale.receiptNo, eet };
}

export async function resendSaleAction(saleId: string): Promise<SubmitOutcome | { status: "not_found" }> {
  const user = await requireUser();
  const sale = await getSale(user.id, saleId);
  if (!sale) return { status: "not_found" };
  const r = await submitSale(sale.id, { timeoutMs: 8000 });
  revalidatePath("/", "layout");
  return r;
}

// ── Price list ──────────────────────────────────────────────────────────────

export type FormState = { ok?: boolean; error?: string; message?: string } | null;

export async function createServiceAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = serviceInput.safeParse({ name: form.get("name"), price: form.get("price") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await createService(user.id, parsed.data);
  revalidatePath("/services");
  revalidatePath("/");
  return { ok: true };
}

export async function updateServiceAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = serviceInput.safeParse({ name: form.get("name"), price: form.get("price") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await updateService(user.id, String(form.get("id")), parsed.data);
  revalidatePath("/services");
  revalidatePath("/");
  return { ok: true };
}

export async function toggleServiceAction(id: string, active: boolean) {
  const user = await requireUser();
  await updateService(user.id, id, { active });
  revalidatePath("/services");
  revalidatePath("/");
}

export async function moveServiceAction(id: string, direction: "up" | "down") {
  const user = await requireUser();
  await moveService(user.id, id, direction);
  revalidatePath("/services");
  revalidatePath("/");
}

export async function deleteServiceAction(id: string) {
  const user = await requireUser();
  await deleteService(user.id, id);
  revalidatePath("/services");
  revalidatePath("/");
}

// ── EET settings ────────────────────────────────────────────────────────────

const settingsInput = z.object({
  eic: z.string().trim().toUpperCase().regex(PATTERNS.eic, "EIČ má tvar CZ a 8–10 číslic, např. CZ1234567890"),
  idJednotky: z.string().trim().regex(PATTERNS.idJednotky, "Číslo provozovny je 1–9 číslic a nezačíná nulou"),
  idPokl: z.string().trim().regex(PATTERNS.idPokl, "Označení pokladny: 1–20 znaků (písmena bez diakritiky, číslice, . , : ; / # - _ mezera)"),
  environment: z.enum(["playground", "production"]),
  receiptHeader: z.string().trim().max(500),
  receiptShowPok: z.boolean(),
});

export async function saveSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = settingsInput.safeParse({
    eic: form.get("eic"),
    idJednotky: form.get("idJednotky"),
    idPokl: form.get("idPokl"),
    environment: form.get("environment"),
    receiptHeader: form.get("receiptHeader") ?? "",
    receiptShowPok: form.get("receiptShowPok") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data.environment === "production" && !productionAllowed())
    return { error: "Produkční prostředí je v tomto nasazení vypnuté (EET_ENV=playground)." };

  const before = await getProfile(user.id);
  await saveProfileSettings(user.id, parsed.data);
  revalidatePath("/", "layout");
  if (before?.hasCertificate && before.eic !== parsed.data.eic)
    return { ok: true, message: "Uloženo. EIČ se změnilo – nahrajte certifikát vydaný pro nové EIČ." };
  return { ok: true, message: "Uloženo." };
}

export async function uploadCertificateAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const file = form.get("certificate");
  const password = String(form.get("password") ?? "");
  if (!(file instanceof File) || file.size === 0) return { error: "Vyberte soubor .p12" };
  if (file.size > 100_000) return { error: "Soubor je příliš velký – očekává se certifikát .p12 (několik kB)." };
  try {
    const creds = await saveCertificate(user.id, Buffer.from(await file.arrayBuffer()), password);
    revalidatePath("/", "layout");
    return {
      ok: true,
      message: `Certifikát pro ${creds.subjectCn} uložen (platný do ${creds.validTo.toLocaleDateString("cs-CZ")}).`,
    };
  } catch (e) {
    if (e instanceof CertificateError) return { error: e.message };
    throw e;
  }
}

export async function testConnectionAction(): Promise<FormState & { details?: string }> {
  const user = await requireUser();
  try {
    const r = await testConnection(user.id);
    revalidatePath("/settings");
    const warnings = r.warnings.map((w) => `Varování ${w.code}: ${w.text}`).join("\n");
    return {
      ok: r.ok,
      message: r.ok ? `Spojení funguje (${r.durationMs} ms).` : undefined,
      error: r.ok ? undefined : r.message,
      details: [warnings, r.xGlobalTransactionId ? `X-Global-Transaction-Id: ${r.xGlobalTransactionId}` : ""].filter(Boolean).join("\n"),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
