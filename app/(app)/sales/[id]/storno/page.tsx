import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { parseAmount } from "@/lib/eet/format";
import { getSale } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatCzk, formatPragueDisplay } from "@/lib/time";
import { PAYMENT_LABEL } from "../../../../ui";
import { StornoForm } from "./storno-form";

export const metadata: Metadata = { title: "Storno" };

export default async function StornoPage({ params }: PageProps<"/sales/[id]/storno">) {
  const user = await requireUser();
  const { id } = await params;
  const sale = await getSale(user.id, id);
  if (!sale) notFound();
  if (!sale.refundable) redirect(`/sales/${sale.id}`);

  return (
    <div className="mx-auto max-w-3xl">
      <Link href={`/sales/${sale.id}`} className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200">
        <ArrowLeft className="h-4 w-4" /> Účtenka {sale.receiptNo}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Storno / vrácení peněz</h1>
      <p className="mb-6 mt-1 text-sm text-zinc-500">
        Účtenka {sale.receiptNo} z {formatPragueDisplay(sale.soldAt)} · {formatCzk(sale.totalCzk)} · {PAYMENT_LABEL[sale.paymentMethod]}. Storno se
        zaeviduje jako nová tržba se zápornou částkou a vlastním číslem účtenky.
      </p>
      <StornoForm
        saleId={sale.id}
        defaultMethod={sale.paymentMethod === "qr" ? "qr" : "cash"}
        items={sale.items
          .filter((i) => i.qty > i.refundedQty)
          .map((i) => ({ id: i.id, name: i.nameSnapshot, unitPriceHalere: parseAmount(i.unitPriceCzk), remaining: i.qty - i.refundedQty, refunded: i.refundedQty }))}
      />
    </div>
  );
}
