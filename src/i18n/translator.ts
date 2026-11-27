import { createTranslator } from "next-intl";

import en from "../../messages/en.json";
import ru from "../../messages/ru.json";

import type { Locale } from "./config";

const messages = { ru, en } as const;

/**
 * Translator for code that runs outside a page render: notifications, emails,
 * the Telegram bot and background jobs.
 */
export function getTranslator(locale: Locale) {
  return createTranslator({ locale, messages: messages[locale] });
}
