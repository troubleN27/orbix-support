import { PANEL_LOCALE_COOKIE, PANEL_LOCALE_PICKED_COOKIE, type Locale } from "@/i18n/config";

/**
 * Remembers the panel language in this browser (used before sign-in and after sign-out).
 * `pickedOnLogin` marks a language chosen on the login page: it becomes the profile language at sign-in.
 * Browser-only helper; the server reads the same cookies in `src/i18n/request.ts` and on the login page.
 */
export function rememberPanelLocale(locale: Locale, { pickedOnLogin = false }: { pickedOnLogin?: boolean } = {}) {
  document.cookie = `${PANEL_LOCALE_COOKIE}=${locale}; path=/admin; max-age=31536000; samesite=lax`;
  document.cookie = pickedOnLogin
    ? `${PANEL_LOCALE_PICKED_COOKIE}=1; path=/admin; max-age=86400; samesite=lax`
    : `${PANEL_LOCALE_PICKED_COOKIE}=; path=/admin; max-age=0; samesite=lax`;
}
