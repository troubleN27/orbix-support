import { timingSafeEqual } from "node:crypto";

import type { Language } from "@/lib/pipeline/types";

export const TELEGRAM_MESSAGE_LIMIT = 4096;

export class TelegramError extends Error {
  constructor(method: string, description: string) {
    super(`Telegram ${method} failed: ${description}`);
    this.name = "TelegramError";
  }
}

function token() {
  const value = process.env.TELEGRAM_BOT_TOKEN;
  if (!value) throw new Error("TELEGRAM_BOT_TOKEN is not set");
  return value;
}

/** Calls a Telegram Bot API method and returns its result. */
export async function callBot<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await response.json().catch(() => null)) as
    | { ok: boolean; result?: T; description?: string }
    | null;
  if (!data?.ok) throw new TelegramError(method, data?.description ?? `HTTP ${response.status}`);
  return data.result as T;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Splits long text into Telegram-sized parts, preferring paragraph, line and word breaks. */
export function splitMessage(text: string, limit = TELEGRAM_MESSAGE_LIMIT): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > limit) {
    const window = rest.slice(0, limit);
    const breakAt = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(" "));
    const cut = breakAt > limit / 2 ? breakAt : limit;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) parts.push(rest);
  return parts;
}

type SendOptions = { html?: boolean; replyMarkup?: unknown };

/** Sends text to a chat (split into several messages if needed); returns the message ids. */
export async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  { html = false, replyMarkup }: SendOptions = {},
): Promise<number[]> {
  const ids: number[] = [];
  const parts = splitMessage(text);
  for (const [index, part] of parts.entries()) {
    const result = await callBot<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text: part,
      ...(html ? { parse_mode: "HTML" } : {}),
      link_preview_options: { is_disabled: true },
      ...(replyMarkup && index === parts.length - 1 ? { reply_markup: replyMarkup } : {}),
    });
    ids.push(result.message_id);
  }
  return ids;
}

/** Constant-time check of the X-Telegram-Bot-Api-Secret-Token header. */
export function isValidSecret(received: string | null, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Updates
// ---------------------------------------------------------------------------

type TelegramUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  language_code?: string;
};

type TelegramMessage = {
  message_id: number;
  chat: { id: number; type: string };
  from?: TelegramUser;
  text?: string;
  caption?: string;
  photo?: unknown[];
  document?: unknown;
  video?: unknown;
  voice?: unknown;
  audio?: unknown;
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: { id: string; from: TelegramUser; data?: string; message?: TelegramMessage };
};

export type Sender = { name: string | null; username: string | null; languageCode: Language | null };

export type ParsedUpdate =
  | { kind: "start"; chatId: number; sender: Sender }
  | { kind: "language"; chatId: number; callbackId: string; language: Language; sender: Sender }
  | { kind: "message"; chatId: number; messageId: number; text: string; hasAttachments: boolean; sender: Sender }
  | { kind: "ignored" };

function toSender(user: TelegramUser | undefined): Sender {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ").trim();
  const code = user?.language_code?.toLowerCase().split("-")[0];
  return {
    name: name || null,
    username: user?.username ?? null,
    languageCode: code === "ru" || code === "en" ? code : null,
  };
}

export const LANGUAGE_CALLBACK_PREFIX = "lang:";

/** Turns a raw Telegram update into one of the cases the bot handles. */
export function parseTelegramUpdate(update: unknown): ParsedUpdate {
  const u = update as TelegramUpdate | null;

  const callback = u?.callback_query;
  if (callback?.data?.startsWith(LANGUAGE_CALLBACK_PREFIX) && callback.message) {
    const language = callback.data.slice(LANGUAGE_CALLBACK_PREFIX.length);
    if (language === "ru" || language === "en") {
      return {
        kind: "language",
        chatId: callback.message.chat.id,
        callbackId: callback.id,
        language,
        sender: toSender(callback.from),
      };
    }
    return { kind: "ignored" };
  }

  const message = u?.message;
  // Only private chats with the bot are customer conversations.
  if (!message || message.chat.type !== "private") return { kind: "ignored" };
  const sender = toSender(message.from);
  const text = (message.text ?? message.caption ?? "").trim();

  if (/^\/start(\s|@|$)/.test(text)) return { kind: "start", chatId: message.chat.id, sender };

  const hasAttachments = Boolean(
    message.photo?.length || message.document || message.video || message.voice || message.audio,
  );
  if (!text && !hasAttachments) return { kind: "ignored" };

  return { kind: "message", chatId: message.chat.id, messageId: message.message_id, text, hasAttachments, sender };
}
