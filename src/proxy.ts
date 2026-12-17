import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Optimistic check only: no cookie => sign-in page. Real checks happen in getCurrentMember().
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/sign-in", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except auth pages, invite links, the public design page, API auth, static files.
  matcher: ["/((?!sign-in|invite|design|no-workspace|api/auth|_next|favicon.ico|avatars|.*\\.(?:svg|png|jpg|webp|ico)$).*)"],
};
