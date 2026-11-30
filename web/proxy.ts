import { NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "./lib/security-headers.mjs";

export function proxy(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const csp = contentSecurityPolicy(
    nonce,
    process.env.NODE_ENV !== "production",
  );
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // Next reads the incoming CSP and applies its nonce to hydration/scripts.
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Cache-Control", "private, no-store");
  // The commit this deployment was built from (set with `vercel deploy --env CLEARED_BUILD_SHA=...`).
  const build = process.env.CLEARED_BUILD_SHA;
  if (build && /^[0-9a-f]{7,40}$/.test(build)) response.headers.set("x-cleared-build", build);
  return response;
}
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.svg|apple-touch-icon.png|og.png|og.jpg|cleared-mark.svg|fonts/|samples/).*)",
  ],
};
