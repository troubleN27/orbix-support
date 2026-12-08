import "./load-env";

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

import type { EvalCase } from "../evals/score";
import {
  dateSpellings,
  formatGuestDate,
  PLACEHOLDERS,
  profileDates,
  profileItems,
  replaceAll,
  type GuestAnalysis,
  type GuestInbound,
  type GuestLanguage,
  type GuestTopic,
  type OrderProfile,
} from "../src/lib/guest/inbound";
import { defaultDeps, runAnalysis, type AnalysisResult } from "../src/lib/pipeline/analyze";
import type { Order } from "../src/lib/pipeline/orders";
import type { HistoryEntry, StoreSettings } from "../src/lib/pipeline/prompts";
import { generateOrders, storeSettings } from "../src/lib/seed-data";

// Prepares the guest panel's conversations once with the real AI analysis (SPEC-guest 4.1).
// Input: evals/messages.json (40) + scripts/guest-messages.json (85).
// Output: src/lib/guest/data/inbound.json — committed; the daily reset only reads it.
// Usage: npm run guest:prepare -- [--delay 4000] [--only id,…] [--fresh]
// Already prepared ids are kept unless --fresh, so an interrupted run can continue.

const OUTPUT = "src/lib/guest/data/inbound.json";
const ORDER_NUMBER = "OB-777001";
const TRACKING = "1Z777001039876543";

const { values } = parseArgs({
  options: {
    delay: { type: "string", default: "4000" },
    only: { type: "string" },
    fresh: { type: "boolean", default: false },
  },
});

type GuestMessage = {
  id: string;
  channel: GuestInbound["channel"];
  lang: GuestLanguage;
  topic?: GuestTopic;
  customerName: string;
  customerEmail?: string;
  telegram?: string;
  subject?: string;
  body: string;
  order?: { status: OrderProfile["status"]; product: string; carrier?: string; late?: boolean };
  followUp?: string;
};

type Source = {
  id: string;
  channel: GuestInbound["channel"];
  language: GuestLanguage;
  topic: GuestTopic | null;
  customerName: string;
  customerEmail: string | null;
  telegramUsername: string | null;
  subject: string | null;
  /** Texts with {{ORDER}} instead of the order number. */
  body: string;
  order: OrderProfile | null;
  followUp: string | null;
};

const settings: StoreSettings = { ...storeSettings, sheetsSpreadsheetId: null };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const CARRIERS = ["DHL Express", "UPS", "FedEx", "USPS"];
const RU_DAY_MONTH =
  /\d{1,2} (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/;

const TOPIC_BY_CATEGORY: Record<string, GuestTopic> = {
  order_status: "order",
  return_exchange: "return",
  product_question: "product",
  payment: "payment",
};

const readTopics = (language: GuestLanguage): Record<GuestTopic, string> =>
  JSON.parse(readFileSync(`messages/${language}.json`, "utf8")).support.form.topics;
const TOPIC_LABELS = { ru: readTopics("ru"), en: readTopics("en") };

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

/** A Telegram username from the customer's name, e.g. "Ольга Козлова" → "olga_kozlova". */
function telegramUsername(name: string) {
  const latin = [...name.toLowerCase()].map((char) => TRANSLIT[char] ?? char).join("");
  return latin.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

/** Eval cases refer to seeded orders: turn each into a profile and a placeholder. */
function fromEval(evalCase: EvalCase, seeded: Map<string, ReturnType<typeof generateOrders>[number]>): Source {
  const language: GuestLanguage = evalCase.id.startsWith("en-") ? "en" : "ru";
  const number = evalCase.expected.orderNumber;
  const real = number ? seeded.get(number) : undefined;
  let body = evalCase.body;
  let order: OrderProfile | null = null;
  if (number && real) {
    body = replaceAll(body, number, PLACEHOLDERS.order);
    const now = Date.now();
    const late =
      real.status === "in_transit" && !!real.estimatedDelivery && new Date(real.estimatedDelivery).getTime() < now;
    order = {
      status: real.status,
      product: real.items[0].name,
      carrier: real.carrier,
      late,
      owner:
        evalCase.channel !== "telegram" &&
        real.customerEmail.toLowerCase() === evalCase.customerEmail?.toLowerCase(),
    };
    // A late order's text names the missed delivery date: keep it in step with the new dates.
    if (late) body = body.replace(RU_DAY_MONTH, PLACEHOLDERS.estimated);
  }
  const isTelegram = evalCase.channel === "telegram";
  const name = evalCase.customerName ?? (language === "ru" ? "Клиент" : "Customer");
  return {
    id: evalCase.id,
    channel: evalCase.channel,
    language,
    topic:
      evalCase.channel === "web" ? (TOPIC_BY_CATEGORY[evalCase.expected.category] ?? "other") : null,
    customerName: name,
    customerEmail: isTelegram ? null : (evalCase.customerEmail ?? null),
    telegramUsername: isTelegram ? telegramUsername(name) : null,
    subject:
      evalCase.channel === "email" && evalCase.subject
        ? number && real ? replaceAll(evalCase.subject, number, PLACEHOLDERS.order) : evalCase.subject
        : null,
    body,
    order,
    followUp: null,
  };
}

function fromGuestMessage(message: GuestMessage, index: number): Source {
  const isTelegram = message.channel === "telegram";
  return {
    id: message.id,
    channel: message.channel,
    language: message.lang,
    topic: message.channel === "web" ? (message.topic ?? "other") : null,
    customerName: message.customerName,
    customerEmail: isTelegram ? null : (message.customerEmail ?? null),
    telegramUsername: isTelegram ? (message.telegram ?? null) : null,
    subject: message.channel === "email" ? (message.subject ?? null) : null,
    body: message.body,
    order: message.order
      ? {
          status: message.order.status,
          product: message.order.product,
          carrier:
            message.order.status === "processing" || message.order.status === "cancelled"
              ? null
              : (message.order.carrier ?? CARRIERS[index % CARRIERS.length]),
          late: Boolean(message.order.late),
          owner: !isTelegram,
        }
      : null,
    followUp: message.followUp ?? null,
  };
}

/** The order the AI sees while preparing: same profile the generator will use, fixed number. */
function syntheticOrder(source: Source, writtenAt: Date): Order | null {
  if (!source.order) return null;
  const dates = profileDates(source.order, writtenAt);
  const { items, total } = profileItems(source.order, source.language);
  return {
    number: ORDER_NUMBER,
    customerEmail: source.order.owner ? source.customerEmail : "orders@example.com",
    customerName: source.customerName,
    status: source.order.status,
    items,
    total,
    currency: "USD",
    carrier: source.order.carrier,
    trackingNumber: source.order.carrier ? TRACKING : null,
    createdAt: dates.placed,
    estimatedDelivery: dates.estimated ? dates.estimated.toISOString().slice(0, 10) : null,
    deliveredAt: dates.delivered,
  };
}

/** Replaces the prepared order's number, tracking and dates with placeholders. */
function toPlaceholders(text: string, source: Source, writtenAt: Date): string {
  let result = replaceAll(text, ORDER_NUMBER, PLACEHOLDERS.order);
  result = replaceAll(result, TRACKING, PLACEHOLDERS.tracking);
  if (source.order) {
    const dates = profileDates(source.order, writtenAt);
    const named: Array<[Date | null, string]> = [
      [dates.delivered, PLACEHOLDERS.delivered],
      [dates.estimated, PLACEHOLDERS.estimated],
      [dates.placed, PLACEHOLDERS.placed],
    ];
    for (const [date, placeholder] of named) {
      if (!date) continue;
      for (const spelling of dateSpellings(date)) result = replaceAll(result, spelling, placeholder);
    }
  }
  return result;
}

function toGuestAnalysis(result: AnalysisResult, source: Source, writtenAt: Date): GuestAnalysis {
  const fix = (text: string) => toPlaceholders(text, source, writtenAt);
  return {
    category: result.category,
    urgency: result.urgency,
    urgencyReasonRu: fix(result.urgencyReasonRu),
    urgencyReasonEn: fix(result.urgencyReasonEn),
    sentiment: result.sentiment,
    language: result.language,
    orderNumber: result.orderNumber === ORDER_NUMBER ? PLACEHOLDERS.order : result.orderNumber,
    product: result.product,
    rating: result.rating,
    isSpam: result.isSpam,
    summaryRu: fix(result.summaryRu),
    summaryEn: fix(result.summaryEn),
    draftReply: fix(result.draftReply),
    model: result.model,
    latencyMs: result.latencyMs,
  };
}

async function prepare(source: Source, delay: number): Promise<GuestInbound> {
  const writtenAt = new Date();
  const order = syntheticOrder(source, writtenAt);
  const deps = {
    ...defaultDeps,
    findOrder: async (number: string) => (number === ORDER_NUMBER ? order : null),
  };
  const estimated = source.order ? profileDates(source.order, writtenAt).estimated : null;
  const withNumber = (text: string) =>
    replaceAll(
      replaceAll(text, PLACEHOLDERS.order, ORDER_NUMBER),
      PLACEHOLDERS.estimated,
      estimated ? formatGuestDate(estimated, source.language) : "",
    );
  const message = {
    channel: source.channel,
    subject: source.subject
      ? withNumber(source.subject)
      : source.topic ? TOPIC_LABELS[source.language][source.topic] : null,
    body: withNumber(source.body),
    customerName: source.customerName,
  };

  const first = await runAnalysis({
    settings,
    message,
    history: [],
    orderNumberHint: source.channel === "web" && source.order ? ORDER_NUMBER : null,
    customerEmail: source.customerEmail,
    now: writtenAt,
  }, deps);

  let followUp: GuestInbound["followUp"] = null;
  if (source.followUp && !first.isSpam) {
    await sleep(delay);
    const replyAt = new Date(writtenAt.getTime() + 2 * 60 * 60 * 1000);
    const history: HistoryEntry[] = [
      { direction: "in", body: message.body, createdAt: writtenAt },
      { direction: "out", body: first.draftReply, createdAt: replyAt },
    ];
    const second = await runAnalysis({
      settings,
      message: { ...message, body: source.followUp },
      history,
      orderNumberHint: source.channel === "web" && source.order ? ORDER_NUMBER : null,
      customerEmail: source.customerEmail,
      now: writtenAt,
    }, deps);
    followUp = { body: source.followUp, analysis: toGuestAnalysis(second, source, writtenAt) };
  }

  return {
    id: source.id,
    channel: source.channel,
    language: source.language,
    customerName: source.customerName,
    customerEmail: source.customerEmail,
    telegramUsername: source.telegramUsername,
    topic: source.topic,
    subject: source.subject,
    body: source.body,
    order: source.order,
    analysis: toGuestAnalysis(first, source, writtenAt),
    followUp,
  };
}

/** Lines that still look like a concrete date or the prepared number, for a manual look. */
function leftovers(item: GuestInbound): string[] {
  const texts = [item.analysis.draftReply, item.analysis.summaryRu, item.analysis.summaryEn];
  if (item.followUp) texts.push(item.followUp.analysis.draftReply);
  const suspicious = /OB-\d{6}|\b\d{1,2} (января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)\b|\b(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}\b|\d{4}-\d{2}-\d{2}/g;
  return texts.flatMap((text) => text.match(suspicious) ?? []);
}

async function main() {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.error("GOOGLE_GENERATIVE_AI_API_KEY is not set in .env.local");
    process.exit(1);
  }
  const delay = Number(values.delay) || 0;
  const seeded = new Map(generateOrders().map((order) => [order.number, order]));
  const evalCases: EvalCase[] = JSON.parse(readFileSync("evals/messages.json", "utf8"));
  const guestMessages: GuestMessage[] = JSON.parse(readFileSync("scripts/guest-messages.json", "utf8"));
  const sources = [
    ...evalCases.map((c) => fromEval(c, seeded)),
    ...guestMessages.map((m, i) => fromGuestMessage(m, i)),
  ];

  const previous: GuestInbound[] =
    !values.fresh && existsSync(OUTPUT) ? JSON.parse(readFileSync(OUTPUT, "utf8")) : [];
  const done = new Map(previous.map((item) => [item.id, item]));
  const only = values.only?.split(",").map((id) => id.trim());
  const todo = sources.filter((s) => (only ? only.includes(s.id) : !done.has(s.id)));

  const save = () => {
    mkdirSync(dirname(OUTPUT), { recursive: true });
    const ordered = sources.map((s) => done.get(s.id)).filter((item): item is GuestInbound => !!item);
    writeFileSync(OUTPUT, JSON.stringify(ordered, null, 2) + "\n");
  };

  console.log(`Sources: ${sources.length} · to prepare: ${todo.length} · delay: ${delay} ms\n`);
  let failed = 0;
  for (const [index, source] of todo.entries()) {
    if (index > 0 && delay) await sleep(delay);
    try {
      const item = await prepare(source, delay);
      done.set(source.id, item);
      save();
      const a = item.analysis;
      const left = leftovers(item);
      console.log(
        `✓ ${source.id.padEnd(34)} ${a.category}/${a.urgency}${a.isSpam ? "/spam" : ""}${item.followUp ? " +follow-up" : ""}${left.length ? `  ⚠ ${left.join(", ")}` : ""}`,
      );
    } catch (error) {
      failed++;
      console.log(`! ${source.id.padEnd(34)} ${(error instanceof Error ? error.message : String(error)).slice(0, 160)}`);
    }
  }

  const all = [...done.values()];
  const placeholderless = all.filter((item) => item.order && !item.body.includes(PLACEHOLDERS.order));
  console.log(`\nPrepared: ${all.length}/${sources.length}, failed now: ${failed}`);
  if (placeholderless.length) console.log(`Orders without {{ORDER}} in text: ${placeholderless.map((i) => i.id).join(", ")}`);
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
