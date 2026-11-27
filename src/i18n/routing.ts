import { defineRouting } from "next-intl/routing";

import { defaultLocale, locales } from "./config";

// Locale-prefixed routing is used only for the public support page (/ru/support, /en/support).
// The admin panel lives under /admin without a prefix.
export const routing = defineRouting({
  locales,
  defaultLocale,
  localePrefix: "always",
});
