import { and, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { customers, threads } from "@/db/schema";

import { CATEGORIES, CHANNELS, PAGE_SIZE, SENTIMENTS, THREAD_STATUSES, URGENCIES } from "./constants";

/** Filters from the inbox URL. Unknown values are ignored instead of failing the page. */
export const inboxFiltersSchema = z.object({
  channel: z.enum(CHANNELS).optional().catch(undefined),
  category: z.enum(CATEGORIES).optional().catch(undefined),
  urgency: z.enum(URGENCIES).optional().catch(undefined),
  sentiment: z.enum(SENTIMENTS).optional().catch(undefined),
  status: z.enum(THREAD_STATUSES).optional().catch(undefined),
  q: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => value || undefined)
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type InboxFilters = z.infer<typeof inboxFiltersSchema>;

type SearchParams = Record<string, string | string[] | undefined>;

export function parseInboxFilters(searchParams: SearchParams): InboxFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return inboxFiltersSchema.parse({
    channel: first(searchParams.channel),
    category: first(searchParams.category),
    urgency: first(searchParams.urgency),
    sentiment: first(searchParams.sentiment),
    status: first(searchParams.status),
    q: first(searchParams.q),
    page: first(searchParams.page) ?? 1,
  });
}

/** Escapes % and _ so user input is matched literally in ILIKE. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Critical and high first, then everything else (SPEC 6.2 default sort). */
export const urgencyRank = sql<number>`case ${threads.urgency} when 'critical' then 0 when 'high' then 1 else 2 end`;

function whereClause(filters: InboxFilters): SQL | undefined {
  const conditions: SQL[] = [];
  if (filters.channel) conditions.push(eq(threads.channel, filters.channel));
  if (filters.category) conditions.push(eq(threads.category, filters.category));
  if (filters.urgency) conditions.push(eq(threads.urgency, filters.urgency));
  if (filters.sentiment) conditions.push(eq(threads.sentiment, filters.sentiment));
  if (filters.status) conditions.push(eq(threads.status, filters.status));

  if (filters.q) {
    const like = `%${escapeLike(filters.q)}%`;
    const number = filters.q.match(/^#?(\d{1,9})$/)?.[1];
    conditions.push(sql`(
      ${customers.name} ilike ${like}
      or ${customers.email} ilike ${like}
      or ${customers.telegramUsername} ilike ${like}
      or ${threads.orderNumber} ilike ${like}
      or ${threads.subject} ilike ${like}
      ${number ? sql`or ${threads.number} = ${Number(number)}` : sql``}
      or exists (
        select 1 from messages m
        where m.thread_id = ${threads.id}
          and to_tsvector('simple', m.body) @@ plainto_tsquery('simple', ${filters.q})
      )
    )`);
  }
  return conditions.length ? and(...conditions) : undefined;
}

export type InboxRow = {
  id: string;
  number: number;
  channel: (typeof CHANNELS)[number];
  status: (typeof THREAD_STATUSES)[number];
  category: string | null;
  urgency: string | null;
  sentiment: string | null;
  subject: string | null;
  lastMessageAt: Date;
  hasAttachments: boolean;
  customerName: string | null;
  customerContact: string | null;
  summaryRu: string | null;
  summaryEn: string | null;
  analysisStatus: "pending" | "done" | "failed" | null;
};

export async function getInbox(filters: InboxFilters): Promise<{ rows: InboxRow[]; total: number }> {
  const where = whereClause(filters);

  // Latest analysis of the thread (summary and status) via a correlated subquery.
  const latestAnalysis = (column: string) =>
    sql.raw(
      `(select a.${column} from analyses a where a.thread_id = "threads"."id" order by a.created_at desc limit 1)`,
    );

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: threads.id,
        number: threads.number,
        channel: threads.channel,
        status: threads.status,
        category: threads.category,
        urgency: threads.urgency,
        sentiment: threads.sentiment,
        subject: threads.subject,
        lastMessageAt: threads.lastMessageAt,
        hasAttachments: threads.hasAttachments,
        customerName: customers.name,
        customerEmail: customers.email,
        telegramUsername: customers.telegramUsername,
        summaryRu: sql<string | null>`${latestAnalysis("summary_ru")}`,
        summaryEn: sql<string | null>`${latestAnalysis("summary_en")}`,
        analysisStatus: sql<InboxRow["analysisStatus"]>`${latestAnalysis("status")}`,
      })
      .from(threads)
      .innerJoin(customers, eq(threads.customerId, customers.id))
      .where(where)
      .orderBy(urgencyRank, desc(threads.lastMessageAt))
      .limit(PAGE_SIZE)
      .offset((filters.page - 1) * PAGE_SIZE),
    db
      .select({ total: count() })
      .from(threads)
      .innerJoin(customers, eq(threads.customerId, customers.id))
      .where(where),
  ]);

  return {
    total,
    rows: rows.map(({ customerEmail, telegramUsername, ...row }) => ({
      ...row,
      customerContact: customerEmail ?? (telegramUsername ? `@${telegramUsername}` : null),
    })),
  };
}
