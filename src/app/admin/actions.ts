"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";

import { db } from "@/db";
import { user } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { isLocale, PANEL_LOCALE_COOKIE, PANEL_LOCALE_PICKED_COOKIE } from "@/i18n/config";

/** Saves the panel language for the signed-in user. */
export async function setPanelLocale(locale: string): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session) return { ok: false };
  if (!isLocale(locale)) return { ok: false };

  await db.update(user).set({ locale, updatedAt: new Date() }).where(eq(user.id, session.user.id));
  const cookieStore = await cookies();
  cookieStore.delete({ name: PANEL_LOCALE_PICKED_COOKIE, path: "/admin" });
  cookieStore.set(PANEL_LOCALE_COOKIE, locale, {
    path: "/admin",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  return { ok: true };
}
