import { parseEnv } from "@tax-tracker/shared/env";
import { type NextRequest, NextResponse } from "next/server";

const { API_URL, PUBLIC_HOMEPAGE } = parseEnv(process.env);

// WHY: auth cookies stay first-party and API_URL must resolve at container runtime, not next build time.
export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/") {
    return PUBLIC_HOMEPAGE ? NextResponse.next() : NextResponse.redirect(new URL("/app", request.url));
  }
  return NextResponse.rewrite(new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, API_URL));
}

export const config = {
  matcher: ["/", "/api/:path*", "/mcp", "/.well-known/:path*"],
};
