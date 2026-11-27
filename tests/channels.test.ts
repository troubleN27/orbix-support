import { describe, expect, it } from "vitest";

import { decideAutoAck, pickLanguage, renderAutoAck } from "@/lib/auto-ack";
import { buildReplySubject, buildThreadingHeaders } from "@/lib/channels/send-reply";
import { escapeHtml, isValidSecret, parseTelegramUpdate, splitMessage } from "@/lib/channels/telegram";
import { formatNotification, shouldNotify, type NotificationData } from "@/lib/notify";
import { rateLimitKey } from "@/lib/request-auth";
import { supportRequestSchema } from "@/lib/validations/support";

describe("telegram", () => {
  const message = (extra: Record<string, unknown>) => ({
    update_id: 1,
    message: {
      message_id: 10,
      chat: { id: 555, type: "private" },
      from: { id: 555, first_name: "Ирина", last_name: "Смирнова", username: "irina", language_code: "ru" },
      ...extra,
    },
  });

  it("parses /start, text, captions and attachments", () => {
    expect(parseTelegramUpdate(message({ text: "/start" }))).toMatchObject({ kind: "start", chatId: 555 });
    expect(parseTelegramUpdate(message({ text: "Где заказ?" }))).toMatchObject({
      kind: "message",
      messageId: 10,
      text: "Где заказ?",
      hasAttachments: false,
      sender: { name: "Ирина Смирнова", username: "irina", languageCode: "ru" },
    });
    expect(parseTelegramUpdate(message({ caption: "Вот фото", photo: [{}] }))).toMatchObject({
      kind: "message",
      text: "Вот фото",
      hasAttachments: true,
    });
  });

  it("ignores group chats, stickers and unknown callbacks", () => {
    expect(parseTelegramUpdate(message({ text: "hi", chat: { id: 1, type: "group" } })).kind).toBe("ignored");
    expect(parseTelegramUpdate(message({ sticker: {} })).kind).toBe("ignored");
    expect(parseTelegramUpdate({ update_id: 2, callback_query: { id: "c", from: { id: 1 }, data: "lang:de", message: { message_id: 1, chat: { id: 1, type: "private" } } } }).kind).toBe("ignored");
    expect(parseTelegramUpdate(null).kind).toBe("ignored");
  });

  it("parses the language choice", () => {
    expect(
      parseTelegramUpdate({
        update_id: 3,
        callback_query: { id: "cb1", from: { id: 555 }, data: "lang:en", message: { message_id: 11, chat: { id: 555, type: "private" } } },
      }),
    ).toMatchObject({ kind: "language", chatId: 555, callbackId: "cb1", language: "en" });
  });

  it("splits long text at word boundaries within the limit", () => {
    const text = Array.from({ length: 300 }, (_, i) => `слово${i}`).join(" ");
    const parts = splitMessage(text, 500);
    expect(parts.every((p) => p.length <= 500)).toBe(true);
    expect(parts.join(" ")).toBe(text);
    expect(splitMessage("коротко")).toEqual(["коротко"]);
  });

  it("escapes HTML and checks the webhook secret", () => {
    expect(escapeHtml("<b>Tom & Jerry</b>")).toBe("&lt;b&gt;Tom &amp; Jerry&lt;/b&gt;");
    expect(isValidSecret("abc", "abc")).toBe(true);
    expect(isValidSecret("abd", "abc")).toBe(false);
    expect(isValidSecret(null, "abc")).toBe(false);
    expect(isValidSecret("abc", undefined)).toBe(false);
  });
});

describe("notifications", () => {
  const rule = { minUrgency: "high" as const, negativeReviews: true };
  const base = { urgency: "high", category: "complaint", sentiment: "negative", isSpam: false };

  it("notifies for urgent new threads and negative reviews, never for spam", () => {
    expect(shouldNotify(rule, base, { isNewThread: true, previousUrgency: null })).toBe(true);
    expect(shouldNotify(rule, { ...base, urgency: "normal" }, { isNewThread: true, previousUrgency: null })).toBe(false);
    expect(
      shouldNotify(rule, { ...base, urgency: "low", category: "review" }, { isNewThread: true, previousUrgency: null }),
    ).toBe(true);
    expect(
      shouldNotify({ ...rule, negativeReviews: false }, { ...base, urgency: "low", category: "review" }, { isNewThread: true, previousUrgency: null }),
    ).toBe(false);
    expect(shouldNotify(rule, { ...base, isSpam: true }, { isNewThread: true, previousUrgency: null })).toBe(false);
  });

  it("notifies on follow-ups only when urgency rises", () => {
    expect(shouldNotify(rule, base, { isNewThread: false, previousUrgency: "high" })).toBe(false);
    expect(shouldNotify(rule, { ...base, urgency: "critical" }, { isNewThread: false, previousUrgency: "high" })).toBe(true);
    expect(shouldNotify(rule, base, { isNewThread: false, previousUrgency: "normal" })).toBe(true);
  });

  const data: NotificationData = {
    threadId: "t-1",
    number: 128,
    channel: "email",
    urgency: "critical",
    category: "complaint",
    customerName: "Ирина <script>",
    customerContact: "irina@gmail.com",
    summary: "Наушники пришли с трещиной & просит замену.",
    orderNumber: "OB-104582",
    orderStatus: "in_transit",
    siteUrl: "https://support.orbix.app/",
  };

  it("formats the message in Russian with escaped customer text", () => {
    const text = formatNotification("ru", data);
    expect(text).toContain("🔴 Критическая · Жалоба · ✉️ Email");
    expect(text).toContain("👤 Ирина &lt;script&gt; (irina@gmail.com)");
    expect(text).toContain("📦 Заказ OB-104582 — в пути");
    expect(text).toContain("🧾 Наушники пришли с трещиной &amp; просит замену.");
    expect(text).toContain('<a href="https://support.orbix.app/admin/inbox/t-1">Открыть обращение #128</a>');
  });

  it("formats the message in English and handles missing data", () => {
    const text = formatNotification("en", { ...data, orderStatus: null, summary: null, urgency: "high" });
    expect(text).toContain("🟠 High · Complaint");
    expect(text).toContain("Order OB-104582 — not found in the system");
    expect(text).toContain("No summary yet");
  });
});

describe("auto-acknowledgement", () => {
  const template = "Получили обращение №{number}, ответим в течение {hours} ч.";

  it("fills placeholders", () => {
    expect(renderAutoAck(template, { number: 42, hours: 4 })).toBe("Получили обращение №42, ответим в течение 4 ч.");
  });

  it("picks the customer's language, then the detected one", () => {
    expect(pickLanguage("en", "ru")).toBe("en");
    expect(pickLanguage(null, "en")).toBe("en");
    expect(pickLanguage(null, null)).toBe("ru");
  });

  it("is skipped when disabled, for spam or when already sent", () => {
    const input = { enabled: true, isSpam: false, alreadySent: false, deliverable: true, template, number: 1, hours: 4 };
    expect(decideAutoAck(input)).toMatchObject({ send: true });
    expect(decideAutoAck({ ...input, enabled: false })).toEqual({ send: false, reason: "disabled" });
    expect(decideAutoAck({ ...input, isSpam: true })).toEqual({ send: false, reason: "spam" });
    expect(decideAutoAck({ ...input, alreadySent: true })).toEqual({ send: false, reason: "already-sent" });
    expect(decideAutoAck({ ...input, template: " " })).toEqual({ send: false, reason: "no-template" });
    expect(decideAutoAck({ ...input, deliverable: false })).toEqual({ send: false, reason: "undeliverable" });
  });
});

describe("reply subject and headers", () => {
  it("builds email reply subjects with the request number once", () => {
    expect(buildReplySubject({ channel: "email", number: 7, subject: "Re: Где заказ? [#7]", locale: "ru" })).toBe(
      "Re: Где заказ? [#7]",
    );
    expect(buildReplySubject({ channel: "email", number: 7, subject: null, locale: "en" })).toBe(
      "Re: Your request [#7]",
    );
  });

  it("builds website-form subjects in the customer's language", () => {
    expect(buildReplySubject({ channel: "web", number: 12, subject: "Оплата", locale: "ru" })).toBe(
      "Обращение #12: Оплата",
    );
    expect(buildReplySubject({ channel: "web", number: 12, subject: "Payment", locale: "en" })).toBe(
      "Request #12: Payment",
    );
  });

  it("chains In-Reply-To and References from the thread", () => {
    expect(buildThreadingHeaders([])).toEqual({ inReplyTo: null, references: [] });
    expect(buildThreadingHeaders(["<a>", "<b>", "<a>"])).toEqual({ inReplyTo: "<b>", references: ["<a>", "<b>"] });
  });
});

describe("support form request", () => {
  const valid = {
    name: "Ирина",
    email: "irina@gmail.com",
    orderNumber: "ob-104582",
    topic: "order",
    message: "Заказ не пришёл, подскажите статус.",
    consent: true,
    locale: "ru",
  };

  it("accepts a valid request", () => {
    expect(supportRequestSchema.safeParse(valid).success).toBe(true);
    expect(supportRequestSchema.safeParse({ ...valid, orderNumber: "" }).success).toBe(true);
  });

  it("rejects missing consent, bad order numbers and short messages", () => {
    expect(supportRequestSchema.safeParse({ ...valid, consent: false }).success).toBe(false);
    expect(supportRequestSchema.safeParse({ ...valid, orderNumber: "104582" }).success).toBe(false);
    expect(supportRequestSchema.safeParse({ ...valid, message: "Привет" }).success).toBe(false);
    expect(supportRequestSchema.safeParse({ ...valid, topic: "refund" }).success).toBe(false);
    expect(supportRequestSchema.safeParse({ ...valid, locale: "de" }).success).toBe(false);
  });
});

describe("rateLimitKey", () => {
  it("hashes the IP with a salt and never returns the IP itself", () => {
    const key = rateLimitKey("203.0.113.7", "salt");
    expect(key).toHaveLength(32);
    expect(key).not.toContain("203.0.113.7");
    expect(rateLimitKey("203.0.113.7", "salt")).toBe(key);
    expect(rateLimitKey("203.0.113.7", "other")).not.toBe(key);
  });
});
