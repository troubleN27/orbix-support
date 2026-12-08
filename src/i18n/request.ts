import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";

import { getSession, isGuest } from "@/lib/auth";

import { PANEL_LOCALE_COOKIE, resolvePanelLocale, STORE_TIME_ZONE } from "./config";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : await getPanelLocale();

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    // One time zone and one "now" for server and browser, so dates render identically
    // during hydration. The store works on Moscow time.
    timeZone: STORE_TIME_ZONE,
    now: new Date(),
  };
});

async function getPanelLocale() {
  const [session, cookieStore, headerList] = await Promise.all([
    getSession().catch(() => null),
    cookies(),
    headers(),
  ]);
  return resolvePanelLocale({
    // The guest account is shared: each guest's language comes from their own cookie.
    userLocale: isGuest(session?.user) ? null : session?.user.locale,
    cookieLocale: cookieStore.get(PANEL_LOCALE_COOKIE)?.value,
    acceptLanguage: headerList.get("accept-language"),
  });
}
