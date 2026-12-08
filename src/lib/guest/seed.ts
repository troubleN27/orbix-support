import type { analyses, customers, messages, orders, threads } from "@/db/schema";
import { createRandom, customers as storeCustomers, generateOrders } from "@/lib/seed-data";

import en from "../../../messages/en.json";
import ru from "../../../messages/ru.json";

import {
  formatGuestDate,
  PLACEHOLDERS,
  profileDates,
  profileItems,
  replaceAll,
  type GuestAnalysis,
  type GuestInbound,
  type GuestLanguage,
} from "./inbound";

// Lays the prepared conversations (data/inbound.json) out on dates around `now`
// (SPEC-guest 4.2). Pure and deterministic for a given store date: no AI, no network.

export type GuestData = {
  customers: Array<typeof customers.$inferInsert>;
  orders: Array<typeof orders.$inferInsert>;
  threads: Array<typeof threads.$inferInsert>;
  messages: Array<typeof messages.$inferInsert>;
  analyses: Array<typeof analyses.$inferInsert>;
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Moscow has no daylight saving time, so the store day is always UTC+3. */
const STORE_UTC_OFFSET_MS = 3 * HOUR_MS;

export const GUEST_THREAD_DAYS = 42;
export const GUEST_ORDER_DAYS = 60;
/** Threads younger than this are still "new". */
export const GUEST_NEW_WINDOW_MS = 36 * HOUR_MS;

const TOPIC_LABELS = { ru: ru.support.form.topics, en: en.support.form.topics };

const LIVE_STATUSES = new Set(["processing", "shipped", "in_transit"]);

const EDIT_ADDITIONS: Record<GuestLanguage, string> = {
  ru: "Если появятся вопросы, просто ответьте на это сообщение.",
  en: "If you have any other questions, just reply to this message.",
};

/** Midnight of the store day `daysAgo` days before `now`, as a UTC timestamp. */
function storeDayStart(now: Date, daysAgo: number): number {
  const local = now.getTime() + STORE_UTC_OFFSET_MS;
  const midnightLocal = local - (local % DAY_MS) - daysAgo * DAY_MS;
  return midnightLocal - STORE_UTC_OFFSET_MS;
}

/** Store date of `now` as a number like 20261208: the seed for the day. */
export function guestSeedFor(now: Date): number {
  const local = new Date(now.getTime() + STORE_UTC_OFFSET_MS);
  return local.getUTCFullYear() * 10000 + (local.getUTCMonth() + 1) * 100 + local.getUTCDate();
}

function uuidFrom(rand: () => number): string {
  const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const s = hex.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function trackingNumber(carrier: string, rand: () => number): string {
  const digits = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 10)).join("");
  switch (carrier) {
    case "UPS":
      return `1Z${digits(6)}03${digits(8)}`;
    case "FedEx":
      return digits(12);
    case "USPS":
      return `9400${digits(18)}`;
    default:
      return digits(10);
  }
}

/** Order numbers already used in texts that must not be taken by a generated order. */
function literalOrderNumbers(inbound: GuestInbound[]): Set<string> {
  const found = new Set<string>();
  const pattern = /OB-\d{6}/g;
  for (const item of inbound) {
    const texts = [item.body, item.analysis.draftReply, item.analysis.orderNumber ?? ""];
    for (const text of texts) for (const match of text.matchAll(pattern)) found.add(match[0]);
  }
  return found;
}

type Values = {
  order: string;
  tracking: string;
  placed: Date | null;
  estimated: Date | null;
  delivered: Date | null;
};

function fill(text: string, values: Values | null, language: GuestLanguage): string {
  if (!values) return text;
  const date = (value: Date | null) => (value ? formatGuestDate(value, language) : "");
  let result = replaceAll(text, PLACEHOLDERS.order, values.order);
  result = replaceAll(result, PLACEHOLDERS.tracking, values.tracking);
  result = replaceAll(result, PLACEHOLDERS.placed, date(values.placed));
  result = replaceAll(result, PLACEHOLDERS.estimated, date(values.estimated ?? values.delivered));
  return replaceAll(result, PLACEHOLDERS.delivered, date(values.delivered ?? values.estimated));
}

/** A small manager edit: one extra sentence before the signature. */
function editDraft(draft: string, language: GuestLanguage): string {
  const cut = draft.lastIndexOf("\n\n");
  const addition = EDIT_ADDITIONS[language];
  return cut > 0 ? `${draft.slice(0, cut)} ${addition}${draft.slice(cut)}` : `${draft} ${addition}`;
}

type Plan = {
  item: GuestInbound;
  writtenAt: Date;
  replied: boolean;
  asIs: boolean;
};

export function generateGuestData(now: Date, inbound: GuestInbound[]): GuestData {
  const rand = createRandom(guestSeedFor(now));
  const between = (min: number, max: number) => min + rand() * (max - min);
  const latest = now.getTime() - 15 * MINUTE_MS;

  // 1. When each conversation starts. Orders still on their way belong to the last days;
  //    conversations with a customer follow-up need a few days for the exchange.
  const plans: Plan[] = inbound.map((item) => {
    const live = item.order ? LIVE_STATUSES.has(item.order.status) : false;
    const [minDay, maxDay] = item.followUp
      ? live ? [3, 8] : [3, GUEST_THREAD_DAYS]
      : live ? [0, 6] : [0, GUEST_THREAD_DAYS];
    // Returns were placed ~26 days before the message: keep the order within 60 days.
    const cappedMax = item.order?.status === "returned" ? Math.min(maxDay, 34) : maxDay;
    let day = Math.floor(between(minDay, cappedMax + 1));
    let at = storeDayStart(now, day) + between(9, 18.5) * HOUR_MS;
    while (at > latest) {
      day += 1;
      at = storeDayStart(now, day) + between(9, 18.5) * HOUR_MS;
    }
    return { item, writtenAt: new Date(at), replied: false, asIs: false };
  });

  // 2. Which conversations the manager answered: all with a follow-up, then older ones,
  //    up to 40–50 % of all; 70–80 % of answers are the AI draft as is.
  const isNew = (plan: Plan) => now.getTime() - plan.writtenAt.getTime() < GUEST_NEW_WINDOW_MS;
  const answerable = plans.filter((plan) => !plan.item.analysis.isSpam && !isNew(plan));
  const target = Math.round(plans.length * between(0.42, 0.48));
  const withFollowUp = answerable.filter((plan) => plan.item.followUp);
  const others = shuffle(answerable.filter((plan) => !plan.item.followUp), rand);
  for (const plan of [...withFollowUp, ...others].slice(0, Math.max(target, withFollowUp.length))) {
    plan.replied = true;
  }
  const replied = shuffle(plans.filter((plan) => plan.replied), rand);
  const asIsCount = Math.round(replied.length * between(0.72, 0.78));
  replied.slice(0, asIsCount).forEach((plan) => (plan.asIs = true));

  // 3. Rows.
  const data: GuestData = { customers: [], orders: [], threads: [], messages: [], analyses: [] };
  const customerIds = new Map<string, string>();
  const reserved = literalOrderNumbers(inbound);
  const usedNumbers = new Set<string>(reserved);
  const newOrderNumber = () => {
    let number: string;
    do number = `OB-${Math.floor(between(200000, 900000))}`;
    while (usedNumbers.has(number));
    usedNumbers.add(number);
    return number;
  };

  for (const plan of plans) {
    const { item, writtenAt } = plan;
    const language = item.language;

    // Customer (one per email or Telegram username).
    const key = item.customerEmail ?? `tg:${item.telegramUsername ?? item.customerName}`;
    let customerId = customerIds.get(key);
    if (!customerId) {
      customerId = uuidFrom(rand);
      customerIds.set(key, customerId);
      data.customers.push({
        id: customerId,
        name: item.customerName,
        email: item.customerEmail,
        telegramUsername: item.telegramUsername,
        telegramChatId: null,
        language,
        isGuestSeed: true,
        createdAt: writtenAt,
      });
    }

    // Timeline of the conversation.
    const replyAt = plan.replied
      ? new Date(Math.min(writtenAt.getTime() + (10 + rand() ** 2 * 350) * MINUTE_MS, latest))
      : null;
    const followUpAt =
      replyAt && item.followUp
        ? new Date(Math.min(replyAt.getTime() + between(1, 40) * HOUR_MS, latest))
        : null;

    // Order of the conversation.
    let values: Values | null = null;
    if (item.order) {
      const dates = profileDates(item.order, writtenAt);
      const number = newOrderNumber();
      const tracking = item.order.carrier ? trackingNumber(item.order.carrier, rand) : "";
      // A follow-up of an order on its way says it has arrived.
      const arrived = followUpAt && LIVE_STATUSES.has(item.order.status);
      const owner = item.order.owner
        ? { name: item.customerName, email: item.customerEmail }
        : (() => {
            const others = storeCustomers.filter(([, email]) => email !== item.customerEmail);
            const [name, email] = others[Math.floor(rand() * others.length)];
            return { name, email };
          })();
      const { items, total } = profileItems(item.order, language);
      data.orders.push({
        number,
        customerEmail: owner.email,
        customerName: owner.name,
        status: arrived ? "delivered" : item.order.status,
        items,
        total,
        currency: "USD",
        carrier: item.order.carrier ?? (arrived ? "DHL Express" : null),
        trackingNumber: tracking || null,
        createdAt: dates.placed,
        estimatedDelivery: dates.estimated ? dates.estimated.toISOString().slice(0, 10) : null,
        deliveredAt: arrived ? new Date(followUpAt.getTime() - between(1, 6) * HOUR_MS) : dates.delivered,
      });
      values = { order: number, tracking, ...dates };
    }

    const threadId = uuidFrom(rand);
    const subject = item.subject
      ? fill(item.subject, values, language)
      : item.topic
        ? TOPIC_LABELS[language][item.topic]
        : null;
    const latestAnalysis = followUpAt && item.followUp ? item.followUp.analysis : item.analysis;
    const status = item.analysis.isSpam
      ? "spam"
      : isNew(plan)
        ? "new"
        : !plan.replied
          ? // Thanks and old requests were settled without a written reply.
            latestAnalysis.category === "review" || now.getTime() - writtenAt.getTime() > 14 * DAY_MS
            ? "resolved"
            : "in_progress"
          : followUpAt
            ? latestAnalysis.sentiment === "positive" || latestAnalysis.category === "review"
              ? "resolved"
              : "in_progress"
            : now.getTime() - replyAt!.getTime() > 10 * DAY_MS || rand() < 0.4
              ? "resolved"
              : "waiting";

    const analysisRow = (analysis: GuestAnalysis, messageId: string, at: Date) => ({
      id: uuidFrom(rand),
      messageId,
      threadId,
      status: "done" as const,
      category: analysis.category,
      urgency: analysis.urgency,
      urgencyReasonRu: fill(analysis.urgencyReasonRu, values, "ru"),
      urgencyReasonEn: fill(analysis.urgencyReasonEn, values, "en"),
      sentiment: analysis.sentiment,
      language: analysis.language,
      orderNumber: analysis.orderNumber === PLACEHOLDERS.order ? (values?.order ?? null) : analysis.orderNumber,
      product: analysis.product,
      rating: analysis.rating,
      isSpam: analysis.isSpam,
      summaryRu: fill(analysis.summaryRu, values, "ru"),
      summaryEn: fill(analysis.summaryEn, values, "en"),
      draftReply: fill(analysis.draftReply, values, language),
      model: analysis.model,
      latencyMs: analysis.latencyMs,
      createdAt: new Date(at.getTime() + Math.max(analysis.latencyMs, 1500)),
    });

    const message = (direction: "in" | "out", body: string, at: Date, extra: Partial<typeof messages.$inferInsert> = {}) => {
      const id = uuidFrom(rand);
      data.messages.push({
        id,
        threadId,
        direction,
        channel: item.channel,
        externalId: `guest-seed:${id}`,
        body,
        simulated: direction === "out",
        createdAt: at,
        ...extra,
      });
      return id;
    };

    const firstId = message("in", fill(item.body, values, language), writtenAt);
    const firstAnalysis = analysisRow(item.analysis, firstId, writtenAt);
    data.analyses.push(firstAnalysis);

    if (replyAt) {
      const draft = firstAnalysis.draftReply;
      message("out", plan.asIs ? draft : editDraft(draft, language), replyAt, { draftUsedAsIs: plan.asIs });
    }
    if (followUpAt && item.followUp) {
      const followUpId = message("in", item.followUp.body, followUpAt);
      data.analyses.push(analysisRow(item.followUp.analysis, followUpId, followUpAt));
    }

    const orderNumber =
      values?.order ?? (item.analysis.orderNumber !== PLACEHOLDERS.order ? item.analysis.orderNumber : null);
    data.threads.push({
      id: threadId,
      customerId,
      channel: item.channel,
      subject,
      status,
      category: latestAnalysis.category,
      urgency: latestAnalysis.urgency,
      sentiment: latestAnalysis.sentiment,
      orderNumber,
      firstResponseAt: replyAt,
      lastMessageAt: followUpAt ?? replyAt ?? writtenAt,
      isGuestSeed: true,
      createdAt: writtenAt,
    });
  }

  // 4. Other store orders, so the shop looks busy: 60–80 orders in all over 60 days.
  const totalOrders = Math.max(data.orders.length, Math.floor(between(66, 79)));
  const pool = shuffle(generateOrders(GUEST_ORDER_DAYS, now, guestSeedFor(now)), rand);
  for (const order of pool.slice(0, totalOrders - data.orders.length)) {
    data.orders.push({ ...order, number: newOrderNumber() });
  }

  return data;
}
