import { describe, expect, it } from "vitest";

import { localeFromAcceptLanguage, resolvePanelLocale } from "@/i18n/config";

describe("localeFromAcceptLanguage", () => {
  it("returns the highest-ranked supported language", () => {
    expect(localeFromAcceptLanguage("de-DE,de;q=0.9,en-US;q=0.8,ru;q=0.7")).toBe("en");
    expect(localeFromAcceptLanguage("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
  });

  it("respects q-values regardless of order", () => {
    expect(localeFromAcceptLanguage("ru;q=0.3,en;q=0.9")).toBe("en");
  });

  it("returns null for unsupported or empty headers", () => {
    expect(localeFromAcceptLanguage("de,fr;q=0.8")).toBeNull();
    expect(localeFromAcceptLanguage("")).toBeNull();
    expect(localeFromAcceptLanguage(null)).toBeNull();
  });
});

describe("resolvePanelLocale", () => {
  it("prefers the saved user locale", () => {
    expect(resolvePanelLocale({ userLocale: "en", cookieLocale: "ru", acceptLanguage: "ru" })).toBe("en");
  });

  it("falls back to the cookie, then the browser language, then Russian", () => {
    expect(resolvePanelLocale({ cookieLocale: "en", acceptLanguage: "ru" })).toBe("en");
    expect(resolvePanelLocale({ acceptLanguage: "en-GB,en;q=0.9" })).toBe("en");
    expect(resolvePanelLocale({})).toBe("ru");
  });

  it("ignores unsupported values", () => {
    expect(resolvePanelLocale({ userLocale: "de", cookieLocale: "xx", acceptLanguage: "fr" })).toBe("ru");
  });
});
