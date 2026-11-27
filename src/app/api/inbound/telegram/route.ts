import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

import { db } from "@/db";
import { customers } from "@/db/schema";
import { getTranslator } from "@/i18n/translator";
import {
  callBot,
  isValidSecret,
  LANGUAGE_CALLBACK_PREFIX,
  parseTelegramUpdate,
  sendTelegramMessage,
  type ParsedUpdate,
} from "@/lib/channels/telegram";
import { ingest } from "@/lib/pipeline/ingest";

/** Telegram bot webhook (SPEC 4.4). */
export async function POST(request: Request) {
  const secret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!isValidSecret(secret, process.env.TELEGRAM_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const update = parseTelegramUpdate(await request.json().catch(() => null));

  try {
    await handleUpdate(update);
  } catch (error) {
    // A failed save returns 500 so Telegram delivers the update again (duplicates are ignored).
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Telegram update failed: ${reason}`);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

async function handleUpdate(update: ParsedUpdate) {
  switch (update.kind) {
    case "start": {
      const t = getTranslator(update.sender.languageCode ?? "ru");
      // Each language is named in itself, so both buttons are readable for everyone.
      await reply(update.chatId, t("bot.welcome"), {
        inline_keyboard: [
          (["ru", "en"] as const).map((code) => ({
            text: getTranslator(code)(`common.languages.${code}`),
            callback_data: `${LANGUAGE_CALLBACK_PREFIX}${code}`,
          })),
        ],
      });
      return;
    }

    case "language": {
      // An explicit choice overrides whatever language was detected before.
      await db
        .insert(customers)
        .values({
          name: update.sender.name,
          telegramChatId: update.chatId,
          telegramUsername: update.sender.username,
          language: update.language,
        })
        .onConflictDoUpdate({
          target: customers.telegramChatId,
          set: {
            language: update.language,
            name: sql`coalesce(${customers.name}, excluded.name)`,
            telegramUsername: sql`coalesce(excluded.telegram_username, ${customers.telegramUsername})`,
          },
        });
      await callBot("answerCallbackQuery", { callback_query_id: update.callbackId }).catch(() => {});
      await reply(update.chatId, getTranslator(update.language)("bot.languageSet"));
      return;
    }

    case "message":
      await ingest({
        channel: "telegram",
        externalId: `${update.chatId}:${update.messageId}`,
        customer: {
          name: update.sender.name,
          telegramChatId: update.chatId,
          telegramUsername: update.sender.username,
        },
        body: update.text,
        hasAttachments: update.hasAttachments,
      });
      return;

    case "ignored":
      return;
  }
}

/** Bot replies are best effort: a failed reply must not make Telegram resend the update. */
async function reply(chatId: number, text: string, replyMarkup?: unknown) {
  try {
    await sendTelegramMessage(chatId, text, { replyMarkup });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Telegram reply failed: ${reason}`);
  }
}
