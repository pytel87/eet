import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getProfile } from "@/lib/server/eet-service";
import { getSale } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatAccount } from "@/lib/qr-platba";
import { qrForSale } from "@/lib/server/qr";
import { formatCzk, formatPragueDisplay } from "@/lib/time";
import { PAYMENT_LABEL, REFUND_LABEL, btn } from "../../ui";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Účtenka" };

export default async function ReceiptPage({ params }: PageProps<"/receipt/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const [sale, profile] = await Promise.all([getSale(user.id, id), getProfile(user.id)]);
  if (!sale) notFound();
  const showPok = profile?.receiptShowPok ?? true;
  const isStorno = !!sale.stornoOfSaleId;
  const qr = await qrForSale(sale, profile);

  return (
    <main className="mx-auto w-full max-w-sm px-4 py-8 print:w-[80mm] print:max-w-none print:p-0">
      <div className="no-print mb-4 flex gap-2">
        <Link href={`/sales/${sale.id}`} className={btn.secondary}>
          ← Zpět
        </Link>
        <PrintButton />
      </div>

      {/* Receipt template. The EET block is isolated so it can be changed once the legal requirements are final. */}
      <article className="rounded-lg bg-white p-5 font-mono text-[13px] leading-relaxed text-black shadow print:rounded-none print:p-0 print:shadow-none">
        {profile?.receiptHeader && <header className="mb-3 whitespace-pre-line text-center">{profile.receiptHeader}</header>}
        <div className="mb-3 border-b border-dashed border-zinc-400 pb-2 text-center font-bold">
          {sale.eetEnvironment === "playground" && <div>TESTOVACÍ – NEPLATNÁ</div>}
          {isStorno ? "Storno účtenka" : "Účtenka"} č. {sale.receiptNo}
          {isStorno && sale.original && <div className="font-normal">k účtence č. {sale.original.receiptNo}</div>}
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
          <span>{isStorno ? "Vráceno" : "Platba"}</span>
          <span>{(isStorno ? REFUND_LABEL : PAYMENT_LABEL)[sale.paymentMethod]}</span>
        </div>
        <div className="flex justify-between">
          <span>Datum</span>
          <span>{formatPragueDisplay(sale.soldAt)}</span>
        </div>

        {(sale.customerName || sale.customerId) && (
          <section className="mt-3 border-t border-dashed border-zinc-400 pt-2">
            <div className="flex justify-between gap-2">
              <span>Pacient</span>
              <span className="text-right">{sale.customerName}</span>
            </div>
            {sale.customerId && (
              <div className="flex justify-between gap-2">
                <span>Nar. / č. pojištěnce</span>
                <span className="text-right">{sale.customerId}</span>
              </div>
            )}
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

        <EetBlock
          showPok={showPok}
          status={sale.eetStatus}
          pok={sale.pok}
          eic={sale.eic}
          idJednotky={sale.idJednotky}
          idPokl={sale.idPokl}
        />
      </article>
    </main>
  );
}

function EetBlock(p: { showPok: boolean; status: string; pok: string | null; eic: string; idJednotky: string; idPokl: string }) {
  return (
    <section className="mt-3 border-t border-dashed border-zinc-400 pt-2 text-xs">
      <div>DIČ: {p.eic}</div>
      <div>
        Provozovna: {p.idJednotky} · Pokladna: {p.idPokl}
      </div>
      {p.showPok &&
        (p.status === "confirmed" && p.pok ? (
          <div>
            POK:
            <div className="break-all">{p.pok}</div>
          </div>
        ) : p.status === "pending" ? (
          <div>Tržba bude zaevidována dodatečně.</div>
        ) : null)}
    </section>
  );
}
