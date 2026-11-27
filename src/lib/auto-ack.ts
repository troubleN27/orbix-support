import { and, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, messages, settings, threads } from "@/db/schema";
import { isLocale, type Locale } from "@/i18n/config";
import { isDeliverableAddress } from "@/lib/channels/email";
import { sendToCustomer } from "@/lib/channels/send-reply";

/** Fills {number} and {hours} in the auto-acknowledgement template. */
export function renderAutoAck(template: string, values: { number: number; hours: number }): string {
  return template
    .replace(/\{number\}/g, String(values.number))
    .replace(/\{hours\}/g, String(values.hours));
}

/** Customer's chosen language first, then the language the AI detected, then Russian. */
export function pickLanguage(customerLanguage: string | null, detected: string | null): Locale {
  if (isLocale(customerLanguage)) return customerLanguage;
  if (isLocale(detected)) return detected;
  return "ru";
}

export type AutoAckDecision =
  | { send: false; reason: "disabled" | "spam" | "already-sent" | "no-template" | "undeliverable" }
  | { send: true; text: string };

export function decideAutoAck(input: {
  enabled: boolean;
  isSpam: boolean | null;
  alreadySent: boolean;
  /** False for email addresses on reserved test domains that never receive mail. */
  deliverable: boolean;
  template: string | null;
  number: number;
  hours: number;
}): AutoAckDecision {
  if (!input.enabled) return { send: false, reason: "disabled" };
  if (input.isSpam) return { send: false, reason: "spam" };
  if (input.alreadySent) return { send: false, reason: "already-sent" };
  if (!input.deliverable) return { send: false, reason: "undeliverable" };
  if (!input.template?.trim()) return { send: false, reason: "no-template" };
  return { send: true, text: renderAutoAck(input.template, { number: input.number, hours: input.hours }) };
}

/** Sends the "we received your request" message for a new thread (SPEC 4.4 / 6). */
export async function sendAutoAck(threadId: string): Promise<AutoAckDecision> {
  const [row] = await db
    .select({ thread: threads, customer: customers })
    .from(threads)
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(threads.id, threadId))
    .limit(1);
  if (!row) throw new Error(`Thread ${threadId} not found`);

  const [storeSettings] = await db.select().from(settings).where(eq(settings.id, 1));
  const [analysis] = await db
    .select({ isSpam: analyses.isSpam, language: analyses.language })
    .from(analyses)
    .where(eq(analyses.threadId, threadId))
    .orderBy(desc(analyses.createdAt))
    .limit(1);
  const [existing] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.threadId, threadId), eq(messages.isAutoAck, true)))
    .limit(1);

  const language = pickLanguage(row.customer.language, analysis?.language ?? null);
  const decision = decideAutoAck({
    enabled: storeSettings?.autoAckEnabled ?? false,
    isSpam: analysis?.isSpam ?? null,
    alreadySent: Boolean(existing),
    deliverable: row.thread.channel === "telegram" || isDeliverableAddress(row.customer.email),
    template: language === "ru" ? (storeSettings?.autoAckRu ?? null) : (storeSettings?.autoAckEn ?? null),
    number: row.thread.number,
    hours: storeSettings?.responseTimeHours ?? 4,
  });

  if (decision.send) {
    await sendToCustomer({ threadId, text: decision.text, isAutoAck: true });
  }
  return decision;
}
