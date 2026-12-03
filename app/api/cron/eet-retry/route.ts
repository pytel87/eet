import { timingSafeEqual } from "node:crypto";
import { retryPendingSales } from "@/lib/server/eet-service";

export const maxDuration = 300;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** Vercel Cron (every 5 min): resend pending sales with a new UUID and prvni_zaslani=false. */
export async function GET(request: Request) {
  if (!authorized(request)) return new Response("Unauthorized", { status: 401 });
  const result = await retryPendingSales();
  if (result.checked) console.info("[eet-retry]", JSON.stringify(result));
  return Response.json(result);
}
