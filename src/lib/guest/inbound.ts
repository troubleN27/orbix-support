import type { OrderItem, orderStatuses } from "@/db/schema";
import { products } from "@/lib/seed-data";

// Shared by `npm run guest:prepare` (writes data/inbound.json once with real AI analyses)
// and the daily generator (lays the same texts out on fresh dates).

export type GuestLanguage = "ru" | "en";
export type GuestChannel = "web" | "email" | "telegram";
export type GuestTopic = "order" | "return" | "product" | "payment" | "other";
type OrderStatus = (typeof orderStatuses)[number];

/** The order a message is about; the generator creates it with fresh dates and a fresh number. */
export type OrderProfile = {
  status: OrderStatus;
  /** Product name from the store catalogue (Russian), see `products`. */
  product: string;
  carrier: string | null;
  /** In transit and already past the estimated delivery date. */
  late: boolean;
  /** Whether the sender's email is the one on the order (only then the draft uses its details). */
  owner: boolean;
};

export type GuestAnalysis = {
  category:
    | "order_status"
    | "return_exchange"
    | "product_question"
    | "payment"
    | "complaint"
    | "review"
    | "partnership"
    | "other";
  urgency: "low" | "normal" | "high" | "critical";
  urgencyReasonRu: string;
  urgencyReasonEn: string;
  sentiment: "positive" | "neutral" | "negative";
  language: GuestLanguage;
  orderNumber: string | null;
  product: string | null;
  rating: number | null;
  isSpam: boolean;
  summaryRu: string;
  summaryEn: string;
  draftReply: string;
  model: string;
  latencyMs: number;
};

/** One prepared conversation. Texts may contain the placeholders below. */
export type GuestInbound = {
  id: string;
  channel: GuestChannel;
  language: GuestLanguage;
  customerName: string;
  customerEmail: string | null;
  telegramUsername: string | null;
  /** Web form topic; the thread subject is its label, as on the support page. */
  topic: GuestTopic | null;
  subject: string | null;
  body: string;
  order: OrderProfile | null;
  analysis: GuestAnalysis;
  followUp: { body: string; analysis: GuestAnalysis } | null;
};

export const PLACEHOLDERS = {
  order: "{{ORDER}}",
  tracking: "{{TRACKING}}",
  placed: "{{PLACED}}",
  estimated: "{{ESTIMATED}}",
  delivered: "{{DELIVERED}}",
} as const;

export const PLACEHOLDER_PATTERN = /\{\{[A-Z]+\}\}/;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Order dates relative to the moment the customer writes, chosen to match the status. */
export function profileDates(profile: OrderProfile, writtenAt: Date) {
  const at = (days: number) => new Date(writtenAt.getTime() + days * DAY_MS);
  switch (profile.status) {
    case "processing":
      return { placed: at(-1), estimated: at(5), delivered: null };
    case "shipped":
      return { placed: at(-3), estimated: at(3), delivered: null };
    case "in_transit":
      return profile.late
        ? { placed: at(-11), estimated: at(-3), delivered: null }
        : { placed: at(-5), estimated: at(2), delivered: null };
    case "delivered":
      return { placed: at(-12), estimated: at(-6), delivered: at(-6) };
    case "returned":
      return { placed: at(-26), estimated: at(-20), delivered: at(-20) };
    case "cancelled":
      return { placed: at(-2), estimated: null, delivered: null };
  }
}

/** English catalogue names, used for orders of English-speaking customers. */
export const productNamesEn: Record<string, string> = {
  "Смартфон Orbix Nova 12, 256 ГБ": "Orbix Nova 12 smartphone, 256 GB",
  "Смартфон Galaxy S25, 128 ГБ": "Galaxy S25 smartphone, 128 GB",
  "Смартфон Pixel 9a, 128 ГБ": "Pixel 9a smartphone, 128 GB",
  "Смартфон iPhone 16, 128 ГБ": "iPhone 16 smartphone, 128 GB",
  "Наушники Sony WH-1000XM5": "Sony WH-1000XM5 headphones",
  "Наушники AirPods Pro 2": "AirPods Pro 2 earbuds",
  "Наушники Orbix Pulse Buds": "Orbix Pulse Buds earbuds",
  "Колонка JBL Flip 6": "JBL Flip 6 speaker",
  "Ноутбук MacBook Air 13 M3, 16 ГБ": "MacBook Air 13 M3 laptop, 16 GB",
  "Ноутбук ASUS Zenbook 14 OLED": "ASUS Zenbook 14 OLED laptop",
  "Ноутбук Lenovo IdeaPad Slim 5": "Lenovo IdeaPad Slim 5 laptop",
  "Умные часы Apple Watch Series 10": "Apple Watch Series 10 smartwatch",
  "Умные часы Galaxy Watch 7": "Galaxy Watch 7 smartwatch",
  "Фитнес-браслет Xiaomi Smart Band 9": "Xiaomi Smart Band 9 fitness tracker",
  "Планшет iPad Air 11, 128 ГБ": "iPad Air 11 tablet, 128 GB",
  "Зарядное устройство Anker 65 Вт GaN": "Anker 65 W GaN charger",
  "Внешний аккумулятор Orbix Power 20000 мА·ч": "Orbix Power 20000 mAh power bank",
  "Кабель USB-C — USB-C 2 м": "USB-C to USB-C cable, 2 m",
  "Чехол силиконовый для смартфона": "Silicone phone case",
  "Защитное стекло для смартфона": "Phone screen protector",
  "Беспроводная зарядка Orbix Pad 15 Вт": "Orbix Pad 15 W wireless charger",
  "Мышь Logitech MX Master 3S": "Logitech MX Master 3S mouse",
};

/** Items and total of a profile's order: one unit of the product, shipping below 100 USD. */
export function profileItems(profile: OrderProfile, language: GuestLanguage) {
  const entry = products.find(([name]) => name === profile.product);
  if (!entry) throw new Error(`Unknown product in order profile: ${profile.product}`);
  const [name, price] = entry;
  const items: OrderItem[] = [{ name: language === "en" ? productNamesEn[name] : name, qty: 1, price }];
  const total = price >= 100 ? price : price + 9.9;
  return { items, total: total.toFixed(2) };
}

const MONTHS_RU = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
];
const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** A date as written in a reply: "12 декабря" or "December 12" (UTC calendar date). */
export function formatGuestDate(date: Date, language: GuestLanguage): string {
  const day = date.getUTCDate();
  const month = date.getUTCMonth();
  return language === "ru" ? `${day} ${MONTHS_RU[month]}` : `${MONTHS_EN[month]} ${day}`;
}

/** Every way a model tends to write the date, longest first, so the year goes with it. */
export function dateSpellings(date: Date): string[] {
  const d = date.getUTCDate();
  const m = date.getUTCMonth();
  const y = date.getUTCFullYear();
  const dd = String(d).padStart(2, "0");
  const mm = String(m + 1).padStart(2, "0");
  const ru = `${d} ${MONTHS_RU[m]}`;
  const enMd = `${MONTHS_EN[m]} ${d}`;
  const enDm = `${d} ${MONTHS_EN[m]}`;
  return [
    `${ru} ${y} года`,
    `${ru} ${y} г.`,
    `${ru} ${y}`,
    `${enMd}, ${y}`,
    `${enMd} ${y}`,
    `${enDm} ${y}`,
    `${y}-${mm}-${dd}`,
    `${dd}.${mm}.${y}`,
    `${mm}/${dd}/${y}`,
    ru,
    enMd,
    enDm,
    `${dd}.${mm}`,
  ];
}

export function replaceAll(text: string, search: string, replacement: string): string {
  return search ? text.split(search).join(replacement) : text;
}
