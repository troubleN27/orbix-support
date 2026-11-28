import { PANEL_LOCALE_COOKIE, type Locale } from "@/i18n/config";

/**
 * Remembers the panel language in this browser (used before sign-in and after sign-out).
 * Browser-only helper; the server reads the same cookie in `src/i18n/request.ts`.
 */
export function rememberPanelLocale(locale: Locale) {
  document.cookie = `${PANEL_LOCALE_COOKIE}=${locale}; path=/admin; max-age=31536000; samesite=lax`;
}
