import { resolveFilter } from "@/lib/sales-filter";
import { listSales, salesTotals } from "@/lib/server/sales";
import { getUser } from "@/lib/server/session";
import { formatDateTime } from "@/lib/eet/format";

const STATUS = { confirmed: "zaevidováno", pending: "čeká", failed_permanent: "chyba", not_reportable: "neevidováno" } as const;
const METHOD = { cash: "hotovost", card: "karta", qr: "QR" } as const;

/** CSV for the accountant: semicolon-separated, decimal comma, UTF-8 with BOM (opens correctly in Czech Excel). */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const f = resolveFilter(params);
  const [rows, totals] = await Promise.all([listSales(user.id, f), salesTotals(user.id, f)]);

  const cell = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const num = (v: string) => v.replace(".", ",");
  const lines = [
    ["Číslo účtenky", "Datum a čas", "Částka (Kč)", "Platba", "Stav EET", "POK", "Prostředí"].join(";"),
    ...rows
      .slice()
      .reverse()
      .map((s) =>
        [
          s.receiptNo,
          formatDateTime(s.soldAt).replace("T", " ").slice(0, 19),
          num(s.totalCzk),
          METHOD[s.paymentMethod],
          STATUS[s.eetStatus],
          s.pok ?? "",
          s.eetEnvironment === "playground" ? "test" : "produkce",
        ]
          .map(cell)
          .join(";"),
      ),
    "",
    ["Celkem", "", num(totals.total)].join(";"),
    ...(["cash", "card", "qr"] as const).map((m) => [`z toho ${METHOD[m]}`, "", num(totals.byMethod[m].total)].join(";")),
  ];
  const filename = `trzby_${f.fromDay}_${f.toDay}.csv`;
  return new Response("﻿" + lines.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
