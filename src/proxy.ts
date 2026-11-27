import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";

import { routing } from "@/i18n/routing";

const handleI18nRouting = createMiddleware(routing);

const LOGIN_PATH = "/admin/login";

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    // Optimistic check by cookie only; the panel layout validates the session on the server.
    const hasSessionCookie = Boolean(getSessionCookie(request));
    if (!hasSessionCookie && pathname !== LOGIN_PATH) {
      const url = new URL(LOGIN_PATH, request.url);
      if (pathname !== "/admin") url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  return handleI18nRouting(request);
}

export const config = {
  matcher: ["/", "/(ru|en)/:path*", "/admin", "/admin/:path*"],
};
