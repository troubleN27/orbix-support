import { randomUUID } from "node:crypto";

import { and, asc, eq, isNotNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { customers, messages, threads } from "@/db/schema";
import { isLocale, type Locale } from "@/i18n/config";
import { getTranslator } from "@/i18n/translator";
import { normalizeSubject } from "@/lib/pipeline/threading";
import type { Channel } from "@/lib/pipeline/types";

import { sendEmail } from "./email";
import { sendTelegramMessage } from "./telegram";

/** Subject of an email reply (SPEC 6). Keeps the [#number] used to match the customer's answer. */
export function buildReplySubject(input: {
  channel: Channel;
  number: number;
  subject: string | null;
  locale: Locale;
}): string {
  const t = getTranslator(input.locale);
  const topic =
    normalizeSubject(input.subject).replace(/\s*\[#\d+\]\s*/g, " ").trim() || t("email.defaultTopic");
  if (input.channel === "web") {
    return t("email.webSubject", { number: input.number, topic });
  }
  return `Re: ${topic} [#${input.number}]`;
}

/** In-Reply-To / References for a reply, from the thread's email Message-IDs in order. */
export function buildThreadingHeaders(messageIds: string[]): {
  inReplyTo: string | null;
  references: string[];
} {
  const unique = [...new Set(messageIds.filter(Boolean))];
  return { inReplyTo: unique.at(-1) ?? null, references: unique.slice(-20) };
}

export type SendToCustomerInput = {
  threadId: string;
  text: string;
  isAutoAck?: boolean;
  /** Panel user who sends the reply (null for automatic messages). */
  userId?: string | null;
  /** The AI draft shown to the manager, to record whether it was sent unchanged. */
  draftText?: string | null;
  /** Guest mode: store the reply as if sent, but never deliver it to email or Telegram. */
  simulate?: boolean;
};

/**
 * Sends a message to the customer in the thread's original channel and stores it.
 * Email goes only to the customer's own address (the sender of the request), never to a
 * Reply-To of an inbound message. If sending fails nothing is stored and the error is thrown.
 */
export async function sendToCustomer(input: SendToCustomerInput): Promise<{ messageId: string }> {
  const text = input.text.trim();
  if (!text) throw new Error("Reply text is empty");

  const [row] = await db
    .select({ thread: threads, customer: customers })
    .from(threads)
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(threads.id, input.threadId))
    .limit(1);
  if (!row) throw new Error(`Thread ${input.threadId} not found`);
  const { thread, customer } = row;
  const locale: Locale = isLocale(customer.language) ? customer.language : "ru";

  let externalId: string;
  let emailFields: {
    emailMessageId: string;
    emailInReplyTo: string | null;
    emailReferences: string | null;
  } | null = null;

  if (input.simulate) {
    externalId = `guest:${randomUUID()}`;
  } else if (thread.channel === "telegram") {
    if (customer.telegramChatId == null) throw new Error("Customer has no Telegram chat");
    const ids = await sendTelegramMessage(customer.telegramChatId, text);
    externalId = `${customer.telegramChatId}:${ids[0]}`;
  } else {
    if (!customer.email) throw new Error("Customer has no email address");
    const previous = await db
      .select({ id: messages.emailMessageId })
      .from(messages)
      .where(and(eq(messages.threadId, thread.id), isNotNull(messages.emailMessageId)))
      .orderBy(asc(messages.createdAt));
    const headers = buildThreadingHeaders(previous.map((m) => m.id ?? ""));
    const { messageId } = await sendEmail({
      to: customer.email,
      subject: buildReplySubject({
        channel: thread.channel,
        number: thread.number,
        subject: thread.subject,
        locale,
      }),
      text,
      fromName: getTranslator(locale)("common.productName"),
      inReplyTo: headers.inReplyTo,
      references: headers.references,
    });
    externalId = messageId;
    emailFields = {
      emailMessageId: messageId,
      emailInReplyTo: headers.inReplyTo,
      emailReferences: headers.references.join(" ") || null,
    };
  }

  const isAutoAck = input.isAutoAck ?? false;
  const now = new Date();
  const [saved] = await db
    .insert(messages)
    .values({
      threadId: thread.id,
      direction: "out",
      channel: thread.channel,
      externalId,
      ...emailFields,
      body: text,
      isAutoAck,
      simulated: input.simulate ?? false,
      sentByUserId: input.userId ?? null,
      draftUsedAsIs: isAutoAck || input.draftText == null ? null : input.draftText.trim() === text,
      createdAt: now,
    })
    .returning({ id: messages.id });

  if (!isAutoAck) {
    await db
      .update(threads)
      .set({
        firstResponseAt: sql`coalesce(${threads.firstResponseAt}, ${now.toISOString()}::timestamptz)`,
        status: "waiting",
        lastMessageAt: now,
      })
      .where(eq(threads.id, thread.id));
  }

  return { messageId: saved.id };
}
