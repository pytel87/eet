import "server-only";
import QRCode from "qrcode";
import { spayd, variableSymbol } from "@/lib/qr-platba";

export interface QrPayment {
  svg: string;
  iban: string;
  amountCzk: string;
  vs?: string;
}

/** QR Platba code for a sale, or null if it isn't a QR sale or no account is set. */
export async function qrForSale(
  sale: { paymentMethod: string; totalCzk: string; receiptNo: string; stornoOfSaleId?: string | null },
  profile: { bankIban: string | null; receiptHeader?: string } | null,
): Promise<QrPayment | null> {
  if (sale.paymentMethod !== "qr" || sale.stornoOfSaleId || !profile?.bankIban || Number(sale.totalCzk) <= 0) return null;
  const vs = variableSymbol(sale.receiptNo);
  const recipient = profile.receiptHeader?.split("\n")[0]?.trim();
  const payload = spayd({
    iban: profile.bankIban,
    amountCzk: sale.totalCzk,
    vs,
    message: `Uctenka ${sale.receiptNo}`,
    recipient: recipient || undefined,
  });
  const svg = await QRCode.toString(payload, { type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#000000", light: "#ffffff" } });
  return { svg, iban: profile.bankIban, amountCzk: sale.totalCzk, vs };
}
