import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile, type Profile } from "@/lib/server/eet-service";
import { getSale } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatAccount } from "@/lib/qr-platba";
import { qrForSale, type QrPayment } from "@/lib/server/qr";
import { formatCzk, formatPragueDisplay } from "@/lib/time";
import { PAYMENT_LABEL, REFUND_LABEL, btn } from "../../ui";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Účtenka" };

type Sale = NonNullable<Awaited<ReturnType<typeof getSale>>>;
type Props = { sale: Sale; profile: Profile | null; qr: QrPayment | null };

// Two templates for the same receipt: a narrow slip on screen, and an A4 document when printed.
// The EET block is isolated in each so it can change once the legal requirements are final.

export default async function ReceiptPage({ params }: PageProps<"/receipt/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const [sale, profile] = await Promise.all([getSale(user.id, id), getProfile(user.id)]);
  if (!sale) notFound();
  const qr = await qrForSale(sale, profile);

  return (
    <main className="mx-auto w-full max-w-sm px-4 py-8 print:max-w-none print:p-0">
      <div className="no-print mb-4 flex items-center justify-between gap-2">
        <Link href={`/sales/${sale.id}`} className={btn.secondary}>
          ← Zpět
        </Link>
        <PrintButton />
      </div>
      <ScreenSlip sale={sale} profile={profile} qr={qr} />
      <PrintDocument sale={sale} profile={profile} qr={qr} />
    </main>
  );
}

const title = (sale: Sale) => (sale.stornoOfSaleId ? "Storno účtenka" : "Účtenka");
const paymentLabel = (sale: Sale) => (sale.stornoOfSaleId ? REFUND_LABEL : PAYMENT_LABEL)[sale.paymentMethod];
const showPok = (profile: Profile | null) => profile?.receiptShowPok ?? true;

// ── Screen: narrow till slip ────────────────────────────────────────────────

function ScreenSlip({ sale, profile, qr }: Props) {
  return (
    <article className="rounded-lg bg-white p-5 font-mono text-[13px] leading-relaxed text-black shadow print:hidden">
      {profile?.receiptHeader && <header className="mb-3 whitespace-pre-line text-center">{profile.receiptHeader}</header>}
      <div className="mb-3 border-b border-dashed border-zinc-400 pb-2 text-center font-bold">
        {sale.eetEnvironment === "playground" && <div>TESTOVACÍ – NEPLATNÁ</div>}
        {title(sale)} č. {sale.receiptNo}
        {sale.original && <div className="font-normal">k účtence č. {sale.original.receiptNo}</div>}
      </div>

      <table className="w-full">
        <tbody>
          {sale.items.map((i) => (
            <tr key={i.id} className="align-top">
              <td className="pr-2">
                {i.nameSnapshot}
                {i.qty > 1 && (
                  <div className="text-xs">
                    {i.qty} × {formatCzk(i.unitPriceCzk)}
                  </div>
                )}
              </td>
              <td className="whitespace-nowrap text-right">{formatCzk(Number(i.unitPriceCzk) * i.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 flex justify-between border-t border-dashed border-zinc-400 pt-2 text-base font-bold">
        <span>Celkem</span>
        <span>{formatCzk(sale.totalCzk)}</span>
      </div>
      <div className="flex justify-between">
        <span>{sale.stornoOfSaleId ? "Vráceno" : "Platba"}</span>
        <span>{paymentLabel(sale)}</span>
      </div>
      <div className="flex justify-between">
        <span>Datum</span>
        <span>{formatPragueDisplay(sale.soldAt)}</span>
      </div>

      {sale.customer && (
        <section className="mt-3 border-t border-dashed border-zinc-400 pt-2">
          <div>Odběratel:</div>
          <div className="whitespace-pre-line">{sale.customer}</div>
          <div className="mt-8 border-t border-zinc-400 pt-1 text-center text-[11px]">Razítko a podpis poskytovatele</div>
        </section>
      )}

      {qr && (
        <section className="mt-3 border-t border-dashed border-zinc-400 pt-3 text-center">
          <div className="text-xs font-bold">QR platba</div>
          <div className="mx-auto my-2 h-40 w-40 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr.svg }} />
          <div className="text-[11px]">Účet {formatAccount(qr.iban)}</div>
          {qr.vs && <div className="text-[11px]">VS {qr.vs}</div>}
        </section>
      )}

      <section className="mt-3 border-t border-dashed border-zinc-400 pt-2 text-xs">
        <div>DIČ: {sale.eic}</div>
        <div>
          Provozovna: {sale.idJednotky} · Pokladna: {sale.idPokl}
        </div>
        {showPok(profile) && <PokLine sale={sale} />}
      </section>
    </article>
  );
}

function PokLine({ sale }: { sale: Sale }) {
  if (sale.eetStatus === "confirmed" && sale.pok)
    return (
      <div>
        POK:
        <div className="break-all">{sale.pok}</div>
      </div>
    );
  if (sale.eetStatus === "pending") return <div>Tržba bude zaevidována dodatečně.</div>;
  return null;
}

// ── Print: landscape A5 document (210 × 148 mm) ─────────────────────────────

function PrintDocument({ sale, profile, qr }: Props) {
  const [sellerName, ...sellerRest] = (profile?.receiptHeader ?? "").split("\n");
  const isStorno = !!sale.stornoOfSaleId;
  const label = "text-[7pt] font-semibold uppercase tracking-wider text-zinc-600";

  return (
    <article className="hidden text-[9pt] leading-snug text-black print:block">
      {/* Seller | document */}
      <header className="flex items-start justify-between gap-8 border-b-[1.5pt] border-black pb-2.5">
        <div className="min-w-0">
          {sellerName && <div className="text-[12pt] font-bold leading-tight">{sellerName}</div>}
          {sellerRest.length > 0 && <div className="mt-0.5 whitespace-pre-line text-[8.5pt]">{sellerRest.join("\n")}</div>}
          <div className="text-[8.5pt]">DIČ: {sale.eic}</div>
        </div>
        <div className="shrink-0 text-right">
          {sale.eetEnvironment === "playground" && (
            <div className="mb-1 inline-block border border-black px-1.5 text-[7pt] font-bold uppercase tracking-wider">Testovací – neplatný</div>
          )}
          <div className="text-[14pt] font-bold uppercase leading-tight tracking-wide">{title(sale)}</div>
          <div className="text-[10pt]">č. {sale.receiptNo}</div>
          {sale.original && <div className="text-[8.5pt]">k účtence č. {sale.original.receiptNo}</div>}
        </div>
      </header>

      <div className="mt-3 flex gap-6">
        {/* Left: facts, items, total */}
        <div className="min-w-0 flex-1">
          <dl className="grid grid-cols-[auto_auto_1fr] gap-x-6">
            <div>
              <dt className={label}>Datum a čas</dt>
              <dd>{formatPragueDisplay(sale.soldAt)}</dd>
            </div>
            <div>
              <dt className={label}>{isStorno ? "Vráceno" : "Platba"}</dt>
              <dd>{paymentLabel(sale)}</dd>
            </div>
            {sale.customer && (
              <div className="min-w-0">
                <dt className={label}>Odběratel</dt>
                <dd className="whitespace-pre-line">{sale.customer}</dd>
              </div>
            )}
          </dl>

          <table className="mt-3 w-full border-collapse">
            <thead>
              <tr className={`border-b border-black text-left ${label} text-black`}>
                <th className="py-1 font-semibold">Položka</th>
                <th className="w-12 py-1 text-right font-semibold">Ks</th>
                <th className="w-24 py-1 text-right font-semibold">Cena za ks</th>
                <th className="w-24 py-1 text-right font-semibold">Celkem</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((i) => (
                <tr key={i.id} className="border-b border-zinc-300">
                  <td className="py-1 pr-3">{i.nameSnapshot}</td>
                  <td className="py-1 text-right tabular-nums">{i.qty}</td>
                  <td className="py-1 text-right tabular-nums">{formatCzk(i.unitPriceCzk)}</td>
                  <td className="py-1 text-right tabular-nums">{formatCzk(Number(i.unitPriceCzk) * i.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-2 flex justify-end">
            <div className="flex w-64 items-baseline justify-between border-t-[1.5pt] border-black pt-1">
              <span className="font-semibold">{isStorno ? "Celkem vráceno" : "Celkem"}</span>
              <span className="text-[13pt] font-bold tabular-nums">{formatCzk(sale.totalCzk)}</span>
            </div>
          </div>
        </div>

        {/* Right: QR payment and signature */}
        {(qr || sale.customer) && (
          <aside className="flex w-[44mm] shrink-0 flex-col justify-between gap-4">
            {qr ? (
              <div className="text-center text-[7.5pt] leading-tight">
                <div className="mx-auto h-[30mm] w-[30mm] [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr.svg }} />
                <div className="mt-1 font-bold">QR platba</div>
                <div>Účet {formatAccount(qr.iban)}</div>
                {qr.vs && <div>VS {qr.vs}</div>}
              </div>
            ) : (
              <div />
            )}
            {sale.customer && (
              <div className="pt-6 text-center">
                <div className="border-t border-black pt-0.5 text-[7.5pt]">Razítko a podpis poskytovatele</div>
              </div>
            )}
          </aside>
        )}
      </div>

      <footer className="mt-3 border-t border-zinc-400 pt-1 text-[7pt] text-zinc-700">
        Evidence tržeb: provozovna {sale.idJednotky}, pokladna {sale.idPokl}
        {showPok(profile) &&
          (sale.eetStatus === "confirmed" && sale.pok ? (
            <>
              {" "}
              · POK <span className="font-mono">{sale.pok}</span>
            </>
          ) : sale.eetStatus === "pending" ? (
            " · tržba bude zaevidována dodatečně"
          ) : null)}
      </footer>
    </article>
  );
}
