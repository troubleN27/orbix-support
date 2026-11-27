export const CHANNELS = ["web", "email", "telegram"] as const;
export const CATEGORIES = [
  "order_status",
  "return_exchange",
  "product_question",
  "payment",
  "complaint",
  "review",
  "partnership",
  "other",
] as const;
export const URGENCIES = ["critical", "high", "normal", "low"] as const;
export const SENTIMENTS = ["positive", "neutral", "negative"] as const;
export const THREAD_STATUSES = ["new", "in_progress", "waiting", "resolved", "spam"] as const;

export type Channel = (typeof CHANNELS)[number];
export type Category = (typeof CATEGORIES)[number];
export type Urgency = (typeof URGENCIES)[number];
export type Sentiment = (typeof SENTIMENTS)[number];
export type ThreadStatus = (typeof THREAD_STATUSES)[number];

export const PAGE_SIZE = 25;
