import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Pages and endpoints anyone may open without signing in.
const PUBLIC = /^\/(?:sign-in|forgot-password|reset-password|invite|design|no-workspace|book\/|share\/|api\/auth|api\/health|api\/cron|api\/calendar\/feed|favicon\.ico|sw\.js|offline\.html|manifest\.webmanifest|icon\.svg|avatars)/;

/**
 * The scheme the visitor used. Behind Cloudflare, cf-visitor tells the truth even when Cloudflare
 * talks plain HTTP to the server ("Flexible" SSL), where x-forwarded-proto would say http on every
 * request and a redirect on it would loop. Without Cloudflare, the proxy's x-forwarded-proto.
 */
function visitorScheme(request: NextRequest) {
  const cf = request.headers.get("cf-visitor");
  if (cf) {
    try {
      return (JSON.parse(cf) as { scheme?: string }).scheme ?? null;
    } catch {
      return null;
    }
  }
  return request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? null;
}

/** `path` on the host and scheme the visitor used. */
function visitorUrl(request: NextRequest, path: string) {
  const url = new URL(path, request.url);
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  if (host) {
    url.port = "";
    url.host = host;
  }
  const scheme = visitorScheme(request);
  if (scheme === "http" || scheme === "https") url.protocol = scheme + ":";
  return url;
}

const httpsSite = process.env.NODE_ENV === "production" && (process.env.BETTER_AUTH_URL ?? "").startsWith("https://");

export function proxy(request: NextRequest) {
  const scheme = visitorScheme(request);
  // Someone typed http://: send them to https://. Over http the browser drops the secure sign-in
  // cookie, so signing in "worked" and then landed back on the sign-in page.
  if (httpsSite && scheme === "http") {
    const url = visitorUrl(request, request.nextUrl.pathname + request.nextUrl.search);
    url.protocol = "https:";
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  // Optimistic check only: no cookie => sign-in page. Real checks happen in getCurrentMember().
  // Built from the host the visitor used: behind cPanel/Cloudflare the server's own idea of its
  // URL can be an internal address. (Next needs an absolute Location here.)
  const res = PUBLIC.test(request.nextUrl.pathname) || getSessionCookie(request) ? NextResponse.next() : NextResponse.redirect(visitorUrl(request, "/sign-in"), 307);
  // Tell browsers to always use https here from now on (a year).
  if (httpsSite && scheme === "https") res.headers.set("strict-transport-security", "max-age=31536000");
  return res;
}

export const config = {
  // Everything except Next's own files and images.
  matcher: ["/((?!_next/|.*\\.(?:svg|png|jpg|webp|ico)$).*)"],
};
