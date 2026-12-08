import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Store settings (single row, id = 1)
// ---------------------------------------------------------------------------

export const settings = pgTable(
  "settings",
  {
    id: integer("id").primaryKey().default(1),
    storeName: text("store_name").notNull(),
    signatureRu: text("signature_ru"),
    signatureEn: text("signature_en"),
    policyDelivery: text("policy_delivery"),
    policyPayment: text("policy_payment"),
    policyReturns: text("policy_returns"),
    policyWarranty: text("policy_warranty"),
    tone: text("tone", { enum: ["friendly", "neutral", "formal"] }).default("friendly"),
    responseTimeHours: integer("response_time_hours").default(4),
    autoAckEnabled: boolean("auto_ack_enabled").default(true),
    autoAckRu: text("auto_ack_ru"),
    autoAckEn: text("auto_ack_en"),
    notifyMinUrgency: text("notify_min_urgency", {
      enum: ["low", "normal", "high", "critical"],
    }).default("high"),
    notifyNegativeReviews: boolean("notify_negative_reviews").default(true),
    sheetsEnabled: boolean("sheets_enabled").default(true),
    sheetsSpreadsheetId: text("sheets_spreadsheet_id"),
    sheetsLanguage: text("sheets_language", { enum: ["ru", "en"] }).default("ru"),
    notifyLanguage: text("notify_language", { enum: ["ru", "en"] }).default("ru"),
  },
  (t) => [
    check("settings_singleton", sql`${t.id} = 1`),
    check("settings_tone_check", sql`${t.tone} in ('friendly','neutral','formal')`),
    check(
      "settings_notify_min_urgency_check",
      sql`${t.notifyMinUrgency} in ('low','normal','high','critical')`,
    ),
    check("settings_sheets_language_check", sql`${t.sheetsLanguage} in ('ru','en')`),
    check("settings_notify_language_check", sql`${t.notifyLanguage} in ('ru','en')`),
  ],
);

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name"),
    email: text("email").unique(),
    phone: text("phone"),
    telegramChatId: bigint("telegram_chat_id", { mode: "number" }).unique(),
    telegramUsername: text("telegram_username"),
    language: text("language", { enum: ["ru", "en"] }),
    // Generated for the guest panel; removed and recreated by the daily guest reset.
    isGuestSeed: boolean("is_guest_seed").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("customers_email_idx").on(t.email),
    check("customers_language_check", sql`${t.language} in ('ru','en')`),
  ],
);

// ---------------------------------------------------------------------------
// Threads (customer requests)
// ---------------------------------------------------------------------------

export const threads = pgTable(
  "threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: serial("number").notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    channel: text("channel", { enum: ["web", "email", "telegram"] }).notNull(),
    subject: text("subject"),
    status: text("status", {
      enum: ["new", "in_progress", "waiting", "resolved", "spam"],
    })
      .notNull()
      .default("new"),
    category: text("category"),
    urgency: text("urgency"),
    sentiment: text("sentiment"),
    categoryManual: boolean("category_manual").notNull().default(false),
    urgencyManual: boolean("urgency_manual").notNull().default(false),
    orderNumber: text("order_number"),
    hasAttachments: boolean("has_attachments").notNull().default(false),
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    sheetRow: integer("sheet_row"),
    sheetSyncError: text("sheet_sync_error"),
    // Generated for the guest panel (guest access, stage 2): never synced to Google Sheets.
    isGuestSeed: boolean("is_guest_seed").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    index("threads_status_urgency_last_message_idx").on(
      t.status,
      t.urgency,
      t.lastMessageAt,
    ),
    index("threads_customer_idx").on(t.customerId),
    check("threads_channel_check", sql`${t.channel} in ('web','email','telegram')`),
    check(
      "threads_status_check",
      sql`${t.status} in ('new','in_progress','waiting','resolved','spam')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    channel: text("channel", { enum: ["web", "email", "telegram"] }).notNull(),
    externalId: text("external_id").notNull(),
    emailMessageId: text("email_message_id"),
    emailInReplyTo: text("email_in_reply_to"),
    emailReferences: text("email_references"),
    body: text("body").notNull(),
    isAutoAck: boolean("is_auto_ack").notNull().default(false),
    // Saved by a guest "send": stored like a reply but never delivered to the customer.
    simulated: boolean("simulated").notNull().default(false),
    sentByUserId: text("sent_by_user_id"),
    draftUsedAsIs: boolean("draft_used_as_is"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("messages_channel_external_id_unique").on(t.channel, t.externalId),
    index("messages_email_message_id_idx").on(t.emailMessageId),
    index("messages_thread_idx").on(t.threadId, t.createdAt),
    index("messages_body_search_idx").using(
      "gin",
      sql`to_tsvector('simple', ${t.body})`,
    ),
    check("messages_direction_check", sql`${t.direction} in ('in','out')`),
    check("messages_channel_check", sql`${t.channel} in ('web','email','telegram')`),
  ],
);

// ---------------------------------------------------------------------------
// AI analyses (one per inbound message)
// ---------------------------------------------------------------------------

export const analyses = pgTable(
  "analyses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .unique()
      .references(() => messages.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "done", "failed"] })
      .notNull()
      .default("pending"),
    error: text("error"),
    category: text("category"),
    urgency: text("urgency"),
    urgencyReasonRu: text("urgency_reason_ru"),
    urgencyReasonEn: text("urgency_reason_en"),
    sentiment: text("sentiment"),
    language: text("language"),
    orderNumber: text("order_number"),
    product: text("product"),
    rating: integer("rating"),
    isSpam: boolean("is_spam"),
    summaryRu: text("summary_ru"),
    summaryEn: text("summary_en"),
    draftReply: text("draft_reply"),
    model: text("model"),
    latencyMs: integer("latency_ms"),
    createdAt: createdAt(),
  },
  (t) => [
    index("analyses_thread_idx").on(t.threadId),
    check("analyses_status_check", sql`${t.status} in ('pending','done','failed')`),
  ],
);

// ---------------------------------------------------------------------------
// Store orders
// ---------------------------------------------------------------------------

export type OrderItem = { name: string; qty: number; price: number };

export const orderStatuses = [
  "processing",
  "shipped",
  "in_transit",
  "delivered",
  "cancelled",
  "returned",
] as const;

export const orders = pgTable(
  "orders",
  {
    number: text("number").primaryKey(),
    customerEmail: text("customer_email"),
    customerName: text("customer_name"),
    status: text("status", { enum: orderStatuses }).notNull(),
    items: jsonb("items").$type<OrderItem[]>().notNull(),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    createdAt: createdAt(),
    estimatedDelivery: date("estimated_delivery"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_customer_email_idx").on(t.customerEmail),
    check("orders_number_format_check", sql`${t.number} ~ '^OB-[0-9]{6}$'`),
    check(
      "orders_status_check",
      sql`${t.status} in ('processing','shipped','in_transit','delivered','cancelled','returned')`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Better Auth tables
// ---------------------------------------------------------------------------

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    locale: text("locale", { enum: ["ru", "en"] }).notNull().default("ru"),
    // "guest" is the shared guest account of the panel with restricted actions.
    role: text("role", { enum: ["admin", "guest"] }).notNull().default("admin"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("user_locale_check", sql`${t.locale} in ('ru','en')`),
    check("user_role_check", sql`${t.role} in ('admin','guest')`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// Rate limit for the website form (SPEC 4.3): one row per accepted request.
// `key` is a salted hash of the client IP; the IP itself is never stored.
// ---------------------------------------------------------------------------

export const inboundRateLimits = pgTable(
  "inbound_rate_limits",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("inbound_rate_limits_key_created_idx").on(t.key, t.createdAt)],
);
