import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const canonicalHost = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).host : null;

export function proxy(request: NextRequest) {
  // Production aliases (e.g. *.vercel.app) redirect to the canonical domain, where login works.
  // API routes are left alone so the scheduler keeps working on any host.
  const host = request.headers.get("host");
  if (process.env.VERCEL_ENV === "production" && canonicalHost && host && host !== canonicalHost && !request.nextUrl.pathname.startsWith("/api/")) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${canonicalHost}`);
    return NextResponse.redirect(url, 308);
  }

  // Optimistic check only: pages and actions still verify the session themselves.
  if (!getSessionCookie(request) && !request.nextUrl.pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/auth|api/cron|_next/static|_next/image|favicon.ico|manifest.webmanifest|icon).*)"],
};
