import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSubmission } from "@/lib/server/sales";
import { requireUser } from "@/lib/server/session";
import { formatPragueDisplay } from "@/lib/time";
import { Card, PageHeader } from "../../../ui";

export const metadata: Metadata = { title: "Zpráva EET" };

/** Pretty-prints XML for reading; the stored value is kept byte-for-byte. */
function pretty(xml: string) {
  // Hide the long base64 certificate body to keep the view readable.
  return xml
    .replace(/(<(?:wsse:)?BinarySecurityToken[^>]*>)[A-Za-z0-9+/=\s]{100,}(<\/)/, "$1…certifikát…$2")
    .replace(/>\s*</g, ">\n<");
}

export default async function SubmissionPage({ params }: PageProps<"/submissions/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const s = await getSubmission(user.id, id);
  if (!s) notFound();
  return (
    <div className="space-y-4">
      <PageHeader title="Zpráva EET" />
      <Card className="p-5 text-sm">
        <div>
          {formatPragueDisplay(s.sentAt)} · {s.environment} · {s.verification ? "ověřovací režim" : s.firstSend ? "první odeslání" : "opakované odeslání"}
        </div>
        <div>UUID zprávy: {s.uuidZpravy}</div>
        <div>
          HTTP {s.httpStatus ?? "–"} · {s.durationMs} ms · X-Global-Transaction-Id {s.xGlobalTransactionId ?? "–"}
        </div>
        {s.saleId && (
          <Link className="text-teal-700 underline" href={`/sales/${s.saleId}`}>
            Zpět na tržbu
          </Link>
        )}
      </Card>
      <Card className="p-5">
        <h2 className="mb-2 font-semibold">Požadavek</h2>
        <pre className="overflow-x-auto whitespace-pre text-xs">{pretty(s.requestXml)}</pre>
      </Card>
      <Card className="p-5">
        <h2 className="mb-2 font-semibold">Odpověď</h2>
        <pre className="overflow-x-auto whitespace-pre text-xs">{s.responseXml ? pretty(s.responseXml) : (s.errorText ?? "–")}</pre>
      </Card>
    </div>
  );
}
