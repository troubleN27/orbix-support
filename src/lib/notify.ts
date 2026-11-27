import { eq } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, orders, settings, threads } from "@/db/schema";
import { isLocale, type Locale } from "@/i18n/config";
import { getTranslator } from "@/i18n/translator";
import { escapeHtml, sendTelegramMessage } from "@/lib/channels/telegram";
import type { Channel } from "@/lib/pipeline/types";

export type Urgency = "low" | "normal" | "high" | "critical";

const URGENCY_LEVELS: Urgency[] = ["low", "normal", "high", "critical"];
const rank = (urgency: string | null | undefined) => URGENCY_LEVELS.indexOf(urgency as Urgency);

export const URGENCY_ICONS: Record<Urgency, string> = {
  critical: "🔴",
  high: "🟠",
  normal: "🔵",
  low: "⚪",
};

const CHANNEL_ICONS: Record<Channel, string> = { web: "🌐", email: "✉️", telegram: "💬" };

export type NotifyRule = { minUrgency: Urgency; negativeReviews: boolean };

export type NotifyAnalysis = {
  urgency: string | null;
  category: string | null;
  sentiment: string | null;
  isSpam: boolean | null;
};

/**
 * SPEC 7: notify for urgency at or above the configured level, or for a negative review.
 * Spam never notifies. Follow-up messages notify only when the urgency rises into range.
 */
export function shouldNotify(
  rule: NotifyRule,
  analysis: NotifyAnalysis,
  context: { isNewThread: boolean; previousUrgency: string | null },
): boolean {
  if (analysis.isSpam) return false;
  const urgent = rank(analysis.urgency) >= rank(rule.minUrgency);
  const negativeReview =
    rule.negativeReviews && analysis.category === "review" && analysis.sentiment === "negative";
  if (!urgent && !negativeReview) return false;
  if (context.isNewThread) return true;
  return urgent && rank(analysis.urgency) > rank(context.previousUrgency);
}

export type NotificationData = {
  threadId: string;
  number: number;
  channel: Channel;
  urgency: Urgency;
  category: string;
  customerName: string | null;
  customerContact: string | null;
  summary: string | null;
  orderNumber: string | null;
  orderStatus: string | null;
  siteUrl: string;
};

/** HTML message for the manager chat (SPEC 7). All customer-provided text is escaped. */
export function formatNotification(locale: Locale, data: NotificationData): string {
  const t = getTranslator(locale);
  const label = (group: string, key: string) =>
    t.has(`labels.${group}.${key}` as never) ? t(`labels.${group}.${key}` as never) : key;

  const lines = [
    `${URGENCY_ICONS[data.urgency]} ${label("urgency", data.urgency)} · ${label("category", data.category)} · ${CHANNEL_ICONS[data.channel]} ${label("channel", data.channel)}`,
  ];

  const who = [data.customerName, data.customerContact ? `(${data.customerContact})` : null]
    .filter(Boolean)
    .join(" ");
  if (who) lines.push(`👤 ${escapeHtml(who)}`);

  if (data.orderNumber) {
    lines.push(
      `📦 ${escapeHtml(
        data.orderStatus
          ? t("notify.orderWithStatus", { number: data.orderNumber, status: label("orderStatus", data.orderStatus) })
          : t("notify.orderUnknown", { number: data.orderNumber }),
      )}`,
    );
  }

  lines.push(`🧾 ${escapeHtml(data.summary || t("notify.noSummary"))}`);

  const url = `${data.siteUrl.replace(/\/$/, "")}/admin/inbox/${data.threadId}`;
  lines.push(`🔗 <a href="${escapeHtml(url)}">${escapeHtml(t("notify.open", { number: data.number }))}</a>`);

  return lines.join("\n");
}

/** Sends a manager notification for an analysed inbound message when the settings require it. */
export async function notifyManager(
  messageId: string,
  context: { isNewThread: boolean; previousUrgency: string | null },
): Promise<boolean> {
  const chatId = process.env.TELEGRAM_MANAGER_CHAT_ID;
  if (!chatId) return false;

  const [row] = await db
    .select({ analysis: analyses, thread: threads, customer: customers })
    .from(analyses)
    .innerJoin(threads, eq(analyses.threadId, threads.id))
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(analyses.messageId, messageId))
    .limit(1);
  if (!row || row.analysis.status !== "done") return false;

  const [storeSettings] = await db.select().from(settings).where(eq(settings.id, 1));
  const rule: NotifyRule = {
    minUrgency: (storeSettings?.notifyMinUrgency ?? "high") as Urgency,
    negativeReviews: storeSettings?.notifyNegativeReviews ?? true,
  };
  // Manual corrections on the thread win over the analysis of this message.
  const urgency = (row.thread.urgency ?? row.analysis.urgency) as Urgency | null;
  const category = row.thread.category ?? row.analysis.category;
  const analysis: NotifyAnalysis = {
    urgency,
    category,
    sentiment: row.analysis.sentiment,
    isSpam: row.analysis.isSpam,
  };
  if (!urgency || !shouldNotify(rule, analysis, context)) return false;

  const locale: Locale = isLocale(storeSettings?.notifyLanguage) ? storeSettings.notifyLanguage : "ru";
  const orderNumber = row.thread.orderNumber;
  const [order] = orderNumber
    ? await db.select({ status: orders.status }).from(orders).where(eq(orders.number, orderNumber)).limit(1)
    : [];

  const text = formatNotification(locale, {
    threadId: row.thread.id,
    number: row.thread.number,
    channel: row.thread.channel,
    urgency,
    category: category ?? "other",
    customerName: row.customer.name,
    customerContact:
      row.customer.email ?? (row.customer.telegramUsername ? `@${row.customer.telegramUsername}` : null),
    summary: locale === "ru" ? row.analysis.summaryRu : row.analysis.summaryEn,
    orderNumber,
    orderStatus: order?.status ?? null,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  });

  await sendTelegramMessage(chatId, text, { html: true });
  return true;
}
