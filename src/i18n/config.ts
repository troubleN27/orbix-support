export const locales = ["ru", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ru";

/** Time zone used to show dates in the panel and on the support page. */
export const STORE_TIME_ZONE = "Europe/Moscow";

/** Cookie with the panel language for visitors who are not signed in yet. */
export const PANEL_LOCALE_COOKIE = "panel_locale";

/**
 * Marks that the language in PANEL_LOCALE_COOKIE was picked on the login page. Only then it is saved
 * to the profile at sign-in; a language left over from another manager's sign-out is not.
 */
export const PANEL_LOCALE_PICKED_COOKIE = "panel_locale_picked";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

/** Picks the best supported locale from an Accept-Language header. */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) return null;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return { lang: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q.trim().slice(2)) : 1 };
    })
    .filter((entry) => entry.lang && !Number.isNaN(entry.q) && entry.q > 0)
    .sort((a, b) => b.q - a.q);
  return ranked.map((entry) => entry.lang).find(isLocale) ?? null;
}

/** Panel locale priority: signed-in user's saved locale → cookie → browser language → default. */
export function resolvePanelLocale(input: {
  userLocale?: string | null;
  cookieLocale?: string | null;
  acceptLanguage?: string | null;
}): Locale {
  if (isLocale(input.userLocale)) return input.userLocale;
  if (isLocale(input.cookieLocale)) return input.cookieLocale;
  return localeFromAcceptLanguage(input.acceptLanguage) ?? defaultLocale;
}
