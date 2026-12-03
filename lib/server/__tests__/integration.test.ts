// Integration tests against a real Postgres (TEST_DATABASE_URL), e.g. `pnpm test:db`.
// Tests marked "live" also call the EET Playground and need EET_LIVE=1.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const enabled = !!process.env.TEST_DATABASE_URL;
const live = process.env.EET_LIVE === "1";
const FIX = join(__dirname, "../../eet/__tests__/fixtures");
const p12 = (eic: string) => readFileSync(join(FIX, `CA_EET-Playground-${eic}.p12`));

describe.runIf(enabled)("server integration", async () => {
  const { db, schema } = await import("@/db");
  const svc = await import("../eet-service");
  const sales = await import("../sales");
  const { decryptSecret } = await import("../secrets");
  const { resolveFilter } = await import("@/lib/sales-filter");
  const { parseAmount, formatAmount } = await import("@/lib/eet/format");

  const A = `user-a-${randomUUID()}`;
  const B = `user-b-${randomUUID()}`;
  const C = `user-c-${randomUUID()}`;

  // A tiny fake EET endpoint that returns a canned response.
  let fake: Server;
  let fakeBody = "";
  let fakeStatus = 200;
  let fakeUrl = "";

  beforeAll(async () => {
    fake = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        res.writeHead(fakeStatus, { "Content-Type": "text/xml", "X-Global-Transaction-Id": "fake-123" });
        res.end(fakeBody);
      });
    });
    await new Promise<void>((r) => fake.listen(0, "127.0.0.1", r));
    fakeUrl = `http://127.0.0.1:${(fake.address() as AddressInfo).port}/eet`;

    for (const [id, eic] of [
      [A, "CZ00000019"],
      [B, "CZ683555118"],
    ]) {
      await db.insert(schema.user).values({ id, name: id, email: `${id}@test.invalid`, emailVerified: true });
      await svc.saveProfileSettings(id, {
        eic,
        idJednotky: "21",
        idPokl: "HYG1",
        environment: "playground",
        receiptHeader: "",
        receiptShowPok: true,
        bankIban: "CZ6508000000192000145399",
      });
      await svc.saveCertificate(id, p12(eic), "aaaa1111");
      await sales.createService(id, { name: `Hygiena ${id}`, price: "1200" });
    }
  });

  afterAll(async () => {
    fake?.close();
    for (const id of [A, B, C]) {
      await db.delete(schema.eetSubmissions).where(eq(schema.eetSubmissions.userId, id));
      await db.delete(schema.sales).where(eq(schema.sales.userId, id));
      await db.delete(schema.user).where(eq(schema.user.id, id));
    }
  });

  beforeEach(() => {
    process.env.EET_ENDPOINT_URL_PLAYGROUND = fakeUrl;
    fakeStatus = 200;
  });

  const sale = (userId: string, halere = 120000, serviceId: string | null = null) =>
    sales.createSale(userId, { items: [{ serviceId, name: "Hygiena", unitPriceHalere: halere, qty: 1 }], paymentMethod: "cash" });

  describe("user isolation", () => {
    it("user B cannot read or change user A's data", async () => {
      fakeBody = readFileSync(join(FIX, "playground-response-error-schema.xml"), "utf8");
      const s = await sale(A);
      await svc.submitSale(s.id);
      const [subA] = await sales.getSubmissions(A, s.id);
      const [serviceA] = await sales.listServices(A);
      const range = { from: new Date("2020-01-01"), to: new Date("2100-01-01") };

      expect(await sales.getSale(A, s.id)).not.toBeNull();
      expect(await sales.getSale(B, s.id)).toBeNull();
      expect((await sales.listSales(B, range)).map((r) => r.id)).not.toContain(s.id);
      expect(await sales.getSubmissions(B, s.id)).toEqual([]);
      expect(subA).toBeDefined();
      expect(await sales.getSubmission(B, subA.id)).toBeNull();
      expect((await sales.listServices(B)).map((x) => x.id)).not.toContain(serviceA.id);

      await sales.updateService(B, serviceA.id, { name: "hacked", active: false });
      await sales.deleteService(B, serviceA.id);
      const [after] = await sales.listServices(A);
      expect(after).toMatchObject({ id: serviceA.id, name: serviceA.name, active: true });

      // B cannot sell A's service either
      await expect(sale(B, 100, serviceA.id)).rejects.toThrow("Neznámá služba");
    });

    it("each user has her own receipt numbering", async () => {
      const a1 = await sale(A);
      const b1 = await sale(B);
      const a2 = await sale(A);
      const n = (r: string) => Number(r.split("/")[1]);
      expect(n(a2.receiptNo)).toBe(n(a1.receiptNo) + 1);
      expect(b1.receiptNo).toMatch(/^\d{4}\/\d{4}$/);
    });
  });

  it("allocates gap-free unique receipt numbers under concurrency", async () => {
    const before = (await sales.listSales(B, { from: new Date("2020-01-01"), to: new Date("2100-01-01") })).length;
    const created = await Promise.all(Array.from({ length: 10 }, () => sale(B)));
    const nums = created.map((c) => Number(c.receiptNo.split("/")[1])).sort((x, y) => x - y);
    expect(new Set(nums).size).toBe(10);
    expect(nums[9] - nums[0]).toBe(9);
    expect(nums[9]).toBe(before + 10);
  });

  it("stores the certificate encrypted and bound to its owner", async () => {
    const [row] = await db.select().from(schema.eetProfiles).where(eq(schema.eetProfiles.userId, A));
    const raw = p12("CZ00000019");
    expect(row.certP12Enc!.includes(raw.subarray(0, 64))).toBe(false);
    expect(row.certPasswordEnc!.toString("latin1")).not.toContain("aaaa1111");
    expect(decryptSecret(row.certP12Enc!, A, "cert-p12").equals(raw)).toBe(true);
    expect(() => decryptSecret(row.certP12Enc!, B, "cert-p12")).toThrow();
    expect(() => decryptSecret(row.certP12Enc!, A, "cert-password")).toThrow();
  });

  it("rejects a certificate whose EIČ doesn't match the profile", async () => {
    await expect(svc.saveCertificate(A, p12("CZ683555118"), "aaaa1111")).rejects.toThrow(/neodpovídá/);
  });

  describe("submission outcomes", () => {
    it("network failure keeps the sale pending with a backoff", async () => {
      process.env.EET_ENDPOINT_URL_PLAYGROUND = "http://127.0.0.1:9/eet";
      const s = await sale(A);
      const r = await svc.submitSale(s.id, { timeoutMs: 2000 });
      expect(r.status).toBe("pending");
      const got = await sales.getSale(A, s.id);
      expect(got).toMatchObject({ eetStatus: "pending", eetAttempts: 1 });
      expect(got!.eetNextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
      const [sub] = await sales.getSubmissions(A, s.id);
      expect(sub).toMatchObject({ responseKind: "network", firstSend: true, httpStatus: null });
    });

    it("kod -1 → pending; kod 3 → failed_permanent", async () => {
      fakeBody = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:eet="http://fs.gov.cz/eet/schema/v4"><soapenv:Body><eet:Odpoved><eet:Hlavicka dat_odmit="2027-03-04T18:25:21+01:00"/><eet:Chyba kod="-1">Docasna technicka chyba zpracovani</eet:Chyba></eet:Odpoved></soapenv:Body></soapenv:Envelope>`;
      const s1 = await sale(A);
      expect((await svc.submitSale(s1.id)).status).toBe("pending");

      fakeBody = readFileSync(join(FIX, "playground-response-error-schema.xml"), "utf8");
      const s2 = await sale(A);
      expect(await svc.submitSale(s2.id)).toMatchObject({ status: "failed_permanent" });
      const [sub] = await sales.getSubmissions(A, s2.id);
      expect(sub).toMatchObject({ responseKind: "error", errorCode: 3, xGlobalTransactionId: "fake-123" });
      expect(sub.requestXml).toContain("<tns:Trzba");
    });

    it("HTTP 503 without a SOAP body → pending", async () => {
      fakeStatus = 503;
      fakeBody = "<html>Service Unavailable</html>";
      const s = await sale(A);
      expect((await svc.submitSale(s.id)).status).toBe("pending");
    });

    it("a sale being sent is not sent twice concurrently", async () => {
      fakeBody = readFileSync(join(FIX, "playground-response-error-schema.xml"), "utf8");
      const s = await sale(A);
      const results = await Promise.all([svc.submitSale(s.id), svc.submitSale(s.id)]);
      expect(results.map((r) => r.status).sort()).toEqual(["busy", "failed_permanent"]);
      expect(await sales.getSubmissions(A, s.id)).toHaveLength(1);
    });
  });

  it("CSV/list totals match the per-method totals", async () => {
    await sales.createSale(A, { items: [{ serviceId: null, name: "x", unitPriceHalere: 33333, qty: 3 }], paymentMethod: "qr" });
    await sales.createSale(A, { items: [{ serviceId: null, name: "y", unitPriceHalere: 1, qty: 1 }], paymentMethod: "qr" });
    const f = resolveFilter({ range: "all" });
    const [rows, totals] = await Promise.all([sales.listSales(A, f), sales.salesTotals(A, f)]);
    const sum = rows.reduce((s, r) => s + parseAmount(r.totalCzk), 0);
    expect(totals.total).toBe(formatAmount(sum));
    expect(totals.count).toBe(rows.length);
    const byMethod = Object.values(totals.byMethod).reduce((s, m) => s + parseAmount(m.total), 0);
    expect(byMethod).toBe(sum);
  });

  describe("storno", () => {
    const twoItems = (userId: string) =>
      sales.createSale(userId, {
        items: [
          { serviceId: null, name: "Hygiena", unitPriceHalere: 120000, qty: 1 },
          { serviceId: null, name: "Kontrola", unitPriceHalere: 45050, qty: 2 },
        ],
        paymentMethod: "cash",
      });
    const items = async (userId: string, id: string) => (await sales.getSale(userId, id))!.items;

    it("full storno creates a linked negative sale with its own receipt number", async () => {
      fakeBody = `<?xml version="1.0"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:eet="http://fs.gov.cz/eet/schema/v4"><soapenv:Body><eet:Odpoved><eet:Hlavicka/><eet:Chyba kod="-1">Docasna chyba</eet:Chyba></eet:Odpoved></soapenv:Body></soapenv:Envelope>`;
      const orig = await twoItems(A);
      const its = await items(A, orig.id);
      const st = await sales.createStorno(A, orig.id, { items: its.map((i) => ({ itemId: i.id, qty: i.qty })), paymentMethod: "cash" });
      expect(st.totalCzk).toBe("-2101.00");
      expect(st.receiptNo).not.toBe(orig.receiptNo);

      const after = await sales.getSale(A, orig.id);
      expect(after!.refundable).toBe(false);
      expect(after!.stornos.map((x) => x.id)).toEqual([st.id]);
      const stSale = await sales.getSale(A, st.id);
      expect(stSale!.original).toEqual({ id: orig.id, receiptNo: orig.receiptNo });
      expect(stSale!.refundable).toBe(false); // a storno can't be stornoed

      await svc.submitSale(st.id);
      const [sub] = await sales.getSubmissions(A, st.id);
      expect(sub.requestXml).toContain('celk_trzba="-2101.00"');
      expect(sub.requestXml).toContain(`porad_cis="${st.receiptNo}"`);

      await expect(sales.createStorno(A, orig.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" })).rejects.toThrow(
        /nelze vrátit/,
      );
      await expect(sales.createStorno(A, st.id, { items: [{ itemId: stSale!.items[0].id, qty: 1 }], paymentMethod: "cash" })).rejects.toThrow(
        /Storno nelze stornovat/,
      );
    });

    it("partial stornos are limited to the remaining quantity", async () => {
      const orig = await twoItems(A);
      const kontrola = (await items(A, orig.id)).find((i) => i.nameSnapshot === "Kontrola")!;
      const s1 = await sales.createStorno(A, orig.id, { items: [{ itemId: kontrola.id, qty: 1 }], paymentMethod: "qr" });
      expect(s1.totalCzk).toBe("-450.50");
      expect((await items(A, orig.id)).find((i) => i.id === kontrola.id)!.refundedQty).toBe(1);
      await expect(sales.createStorno(A, orig.id, { items: [{ itemId: kontrola.id, qty: 2 }], paymentMethod: "cash" })).rejects.toThrow(/nelze vrátit/);
      await sales.createStorno(A, orig.id, { items: [{ itemId: kontrola.id, qty: 1 }], paymentMethod: "cash" });
      const after = await sales.getSale(A, orig.id);
      expect(after!.refundable).toBe(true); // Hygiena is still refundable
      expect(after!.stornos).toHaveLength(2);
      const listed = (await sales.listSales(A, resolveFilter({ range: "all" }))).find((r) => r.id === orig.id)!;
      expect(listed.refundedCzk).toBe("-901.00");
    });

    it("concurrent stornos of the same item can't both succeed", async () => {
      const orig = await twoItems(A);
      const its = await items(A, orig.id);
      const req = { items: its.map((i) => ({ itemId: i.id, qty: i.qty })), paymentMethod: "cash" as const };
      const results = await Promise.allSettled([sales.createStorno(A, orig.id, req), sales.createStorno(A, orig.id, req)]);
      expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    });

    it("another user can't storno my sale", async () => {
      const orig = await twoItems(A);
      const its = await items(A, orig.id);
      await expect(sales.createStorno(B, orig.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" })).rejects.toThrow(
        /nenalezena/,
      );
    });

    it("regular sales must be positive; QR needs a bank account", async () => {
      await expect(
        sales.createSale(A, { items: [{ serviceId: null, name: "x", unitPriceHalere: -100, qty: 1 }], paymentMethod: "cash" }),
      ).rejects.toThrow(/kladná/);
      await db.update(schema.eetProfiles).set({ bankIban: null }).where(eq(schema.eetProfiles.userId, B));
      await expect(
        sales.createSale(B, { items: [{ serviceId: null, name: "x", unitPriceHalere: 100, qty: 1 }], paymentMethod: "qr" }),
      ).rejects.toThrow(/bankovní účet/);
      await db.update(schema.eetProfiles).set({ bankIban: "CZ6508000000192000145399" }).where(eq(schema.eetProfiles.userId, B));
    });
  });

  it("customer data: stored, copied to storno, searchable without diacritics, isolated", async () => {
    const s = await sales.createSale(A, {
      items: [{ serviceId: null, name: "Hygiena", unitPriceHalere: 120000, qty: 1 }],
      paymentMethod: "cash",
      customer: "Jana Nováková\nnar. 1. 2. 1980, Dlouhá 5, Brno",
    });
    const its = (await sales.getSale(A, s.id))!.items;
    const st = await sales.createStorno(A, s.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" });
    expect((await sales.getSale(A, st.id))!.customer).toBe("Jana Nováková\nnar. 1. 2. 1980, Dlouhá 5, Brno");

    const found = await sales.listSales(A, resolveFilter({ range: "all", q: "novakova" }));
    expect(found.map((r) => r.id).sort()).toEqual([s.id, st.id].sort());
    expect(await sales.listSales(A, resolveFilter({ range: "all", q: "100%" }))).toEqual([]);
    expect(await sales.listSales(B, resolveFilter({ range: "all", q: "novakova" }))).toEqual([]);
    // any part of the text is searchable, e.g. the address on the second line
    expect((await sales.listSales(A, resolveFilter({ range: "all", q: "dlouha" }))).map((r) => r.id)).toContain(s.id);

    await sales.updateCustomer(A, s.id, "  Jana Nová  ");
    expect((await sales.getSale(A, s.id))!.customer).toBe("Jana Nová");
    await sales.updateCustomer(A, s.id, "");
    expect((await sales.getSale(A, s.id))!.customer).toBeNull();
    await expect(sales.updateCustomer(A, s.id, "x".repeat(301))).rejects.toThrow();
    await expect(sales.updateCustomer(B, s.id, "x")).rejects.toThrow(/nenalezena/);
  });

  describe("switching from playground to production", () => {
    const setEnv = (userId: string, environment: "playground" | "production") =>
      db.update(schema.eetProfiles).set({ environment }).where(eq(schema.eetProfiles.userId, userId));
    const year = new Date().getFullYear(); // tests don't run around New Year's midnight
    const no = (r: string) => Number(r.split("/")[1]);

    it("a test sale can't be stornoed in production (it would send a real negative sale)", async () => {
      const s = await sale(A);
      const its = (await sales.getSale(A, s.id))!.items;
      await setEnv(A, "production");
      try {
        await expect(sales.createStorno(A, s.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" })).rejects.toThrow(
          /Testovací tržbu nelze stornovat/,
        );
        expect((await sales.getSale(A, s.id))!.eetEnvironment).toBe("playground");
      } finally {
        await setEnv(A, "playground");
      }
    });

    it("deletes test data, keeps production sales and resets numbering only where possible", async () => {
      await db.insert(schema.user).values({ id: C, name: C, email: `${C}@test.invalid`, emailVerified: true });
      await svc.saveProfileSettings(C, {
        eic: "CZ8551015704",
        idJednotky: "21",
        idPokl: "HYG1",
        environment: "playground",
        receiptHeader: "",
        receiptShowPok: true,
        bankIban: null,
      });
      await svc.saveCertificate(C, p12("CZ8551015704"), "aaaa1111");

      // 1) only test sales so far → deleting resets the counter; production starts at /0001
      fakeBody = readFileSync(join(FIX, "playground-response-error-schema.xml"), "utf8");
      const t1 = await sale(C);
      await sale(C);
      const its = (await sales.getSale(C, t1.id))!.items;
      await sales.createStorno(C, t1.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" });
      await svc.submitSale(t1.id);
      expect(await sales.salesCountByEnvironment(C)).toEqual({ playground: 3, production: 0 });

      expect(await sales.deletePlaygroundData(C)).toEqual({ sales: 3, submissions: 1 });
      expect(await sales.salesCountByEnvironment(C)).toEqual({ playground: 0, production: 0 });
      await setEnv(C, "production");
      const p1 = await sale(C);
      expect(p1.receiptNo).toBe(`${year}/0001`);

      // 2) test sales mixed with production ones → production kept, counter stays at the highest real number
      await setEnv(C, "playground");
      const t2 = await sale(C);
      expect(no(t2.receiptNo)).toBe(2);
      await setEnv(C, "production");
      const p2 = await sale(C);
      expect(no(p2.receiptNo)).toBe(3);

      const all = resolveFilter({ range: "all" });
      expect((await sales.listSales(C, { ...all, environment: "production" })).map((r) => r.receiptNo).sort()).toEqual(
        [p1.receiptNo, p2.receiptNo].sort(),
      );
      expect((await sales.listSales(C, { ...all, environment: "playground" })).map((r) => r.id)).toEqual([t2.id]);
      expect((await sales.salesTotals(C, { ...all, environment: "production" })).total).toBe("2400.00");

      expect(await sales.deletePlaygroundData(C)).toMatchObject({ sales: 1 });
      expect(await sales.salesCountByEnvironment(C)).toEqual({ playground: 0, production: 2 });
      const p3 = await sale(C);
      expect(no(p3.receiptNo)).toBe(4);

      // other users are untouched
      expect((await sales.salesCountByEnvironment(A)).playground).toBeGreaterThan(0);
    });
  });

  describe.runIf(live)("live playground", () => {
    it("offline sale is confirmed by the retry job without a duplicate, using a new UUID and prvni_zaslani=false", async () => {
      process.env.EET_ENDPOINT_URL_PLAYGROUND = "http://127.0.0.1:9/eet";
      const s = await sale(A, 98765);
      expect((await svc.submitSale(s.id, { timeoutMs: 2000 })).status).toBe("pending");

      delete process.env.EET_ENDPOINT_URL_PLAYGROUND; // endpoint "comes back"
      await db
        .update(schema.sales)
        .set({ eetNextAttemptAt: sql`now() - interval '1 second'` })
        .where(eq(schema.sales.userId, A));
      await svc.retryPendingSales(100);

      const got = await sales.getSale(A, s.id);
      expect(got?.eetStatus).toBe("confirmed");
      expect(got?.pok).toMatch(/-ff$/);
      const subs = await sales.getSubmissions(A, s.id); // newest first
      expect(subs).toHaveLength(2);
      expect(subs[0]).toMatchObject({ responseKind: "ok", firstSend: false, signatureValid: true });
      expect(subs[1]).toMatchObject({ responseKind: "network", firstSend: true });
      expect(subs[0].uuidZpravy).not.toBe(subs[1].uuidZpravy);
      expect((await sales.listSales(A, resolveFilter({ range: "all" }))).filter((r) => r.receiptNo === s.receiptNo)).toHaveLength(1);
    });

    it("a storno (negative amount) is accepted by the Playground", async () => {
      delete process.env.EET_ENDPOINT_URL_PLAYGROUND;
      const orig = await sale(B, 50000);
      expect((await svc.submitSale(orig.id)).status).toBe("confirmed");
      const its = (await sales.getSale(B, orig.id))!.items;
      const st = await sales.createStorno(B, orig.id, { items: [{ itemId: its[0].id, qty: 1 }], paymentMethod: "cash" });
      const r = await svc.submitSale(st.id);
      expect(r.status).toBe("confirmed");
    });

    it("test connection (verification mode) succeeds", async () => {
      delete process.env.EET_ENDPOINT_URL_PLAYGROUND;
      const r = await svc.testConnection(B);
      expect(r.ok).toBe(true);
      expect(r.xGlobalTransactionId).toBeTruthy();
    });
  });
});
