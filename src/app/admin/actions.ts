"use server";

import { isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";

import { db } from "@/db";
import { user } from "@/db/schema";
import { isLocale, PANEL_LOCALE_COOKIE, PANEL_LOCALE_PICKED_COOKIE } from "@/i18n/config";
import { auth, getSession, isGuest } from "@/lib/auth";
import { GUEST_SIGN_IN_LIMIT, HOUR_MS } from "@/lib/guest/rules";
import { takeRateLimit } from "@/lib/rate-limit";
import { rateLimitKey } from "@/lib/request-auth";

async function rememberLocaleCookie(locale: string) {
  const cookieStore = await cookies();
  cookieStore.delete({ name: PANEL_LOCALE_PICKED_COOKIE, path: "/admin" });
  cookieStore.set(PANEL_LOCALE_COOKIE, locale, {
    path: "/admin",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}

/**
 * Saves the panel language for the signed-in user.
 * The guest account is shared, so a guest's language lives only in this browser's cookie.
 */
export async function setPanelLocale(locale: string): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session) return { ok: false };
  if (!isLocale(locale)) return { ok: false };

  if (!isGuest(session.user)) {
    await db.update(user).set({ locale, updatedAt: new Date() }).where(eq(user.id, session.user.id));
  }
  await rememberLocaleCookie(locale);
  return { ok: true };
}

export type GuestSignInResult = { ok: true } | { ok: false; error: "unavailable" | "rate_limited" | "failed" };

/**
 * "Sign in as guest": signs in to the shared guest account on the server, so its password never
 * reaches the browser. At most GUEST_SIGN_IN_LIMIT sign-ins per IP per hour.
 */
export async function signInAsGuest(locale: string): Promise<GuestSignInResult> {
  const email = process.env.GUEST_EMAIL;
  const password = process.env.GUEST_PASSWORD;
  if (!email || !password) return { ok: false, error: "unavailable" };

  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-real-ip") ?? requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const allowed = await takeRateLimit(`guest-login:${rateLimitKey(ip)}`, GUEST_SIGN_IN_LIMIT, HOUR_MS);
  if (!allowed) return { ok: false, error: "rate_limited" };

  try {
    // The nextCookies plugin puts the session cookie on this response.
    await auth.api.signInEmail({ body: { email, password }, headers: requestHeaders });
  } catch (error) {
    console.error(`Guest sign-in failed: ${isAPIError(error) ? error.message : String(error)}`);
    return { ok: false, error: "failed" };
  }
  // The panel opens in the language of the sign-in page.
  if (isLocale(locale)) await rememberLocaleCookie(locale);
  return { ok: true };
}
