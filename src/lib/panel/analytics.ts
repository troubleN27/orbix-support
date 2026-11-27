import { sql } from "drizzle-orm";

import { db } from "@/db";
import { STORE_TIME_ZONE } from "@/i18n/config";

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export function parsePeriod(value: string | string[] | undefined): Period {
  const number = Number(Array.isArray(value) ? value[0] : value);
  return (PERIODS as readonly number[]).includes(number) ? (number as Period) : 30;
}

// ---------------------------------------------------------------------------
// Pure helpers (tested)
// ---------------------------------------------------------------------------

/** Calendar day "YYYY-MM-DD" of a moment in the store time zone. */
export function storeDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** The last `days` store-calendar days ending today, oldest first. */
export function periodDays(days: number, now: Date): string[] {
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    result.push(storeDay(new Date(now.getTime() - i * 24 * 60 * 60 * 1000)));
  }
  return [...new Set(result)];
}

export type ChannelDay = { day: string; web: number; email: number; telegram: number };

/** Requests per day and channel, with zero-filled days so the axis is continuous. */
export function fillChannelDays(
  rows: Array<{ day: string; channel: string; count: number }>,
  days: string[],
): ChannelDay[] {
  const byDay = new Map(days.map((day) => [day, { day, web: 0, email: 0, telegram: 0 }]));
  for (const row of rows) {
    const entry = byDay.get(row.day);
    if (entry && (row.channel === "web" || row.channel === "email" || row.channel === "telegram")) {
      entry[row.channel] += row.count;
    }
  }
  return [...byDay.values()];
}

export type SentimentDay = { day: string; share: number | null; total: number; negative: number };

/** Share of negative requests per day (null on days without requests: a gap, not a zero). */
export function negativeShareByDay(
  rows: Array<{ day: string; total: number; negative: number }>,
  days: string[],
): SentimentDay[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return days.map((day) => {
    const row = byDay.get(day);
    return {
      day,
      total: row?.total ?? 0,
      negative: row?.negative ?? 0,
      share: row && row.total > 0 ? row.negative / row.total : null,
    };
  });
}

export function share(part: number, total: number): number | null {
  return total > 0 ? part / total : null;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export type AnalyticsData = {
  period: Period;
  total: number;
  spam: number;
  negativeShare: number | null;
  resolvedShare: number | null;
  avgFirstResponseMinutes: number | null;
  responded: number;
  aiUsedAsIs: number;
  aiReplies: number;
  aiShare: number | null;
  byDay: ChannelDay[];
  topics: Array<{ category: string; count: number }>;
  sentiment: SentimentDay[];
  complaintProducts: Array<{ product: string | null; count: number }>;
};

const num = (value: unknown) => Number(value ?? 0);

/** PRD 6.5 analytics for the last `period` days. Spam is excluded except from the spam count. */
export async function getAnalytics(period: Period, now = new Date()): Promise<AnalyticsData> {
  const since = new Date(now.getTime() - period * 24 * 60 * 60 * 1000).toISOString();
  const tz = STORE_TIME_ZONE;
  const day = sql.raw(`to_char(t.created_at at time zone '${tz}', 'YYYY-MM-DD')`);

  const [totals, perDay, topics, sentiment, ai, complaints] = await Promise.all([
    db.execute(sql`
      select
        count(*) filter (where t.status <> 'spam') as total,
        count(*) filter (where t.status = 'spam') as spam,
        count(*) filter (where t.status <> 'spam' and t.sentiment = 'negative') as negative,
        count(*) filter (where t.status = 'resolved') as resolved,
        count(*) filter (where t.status <> 'spam' and t.first_response_at is not null) as responded,
        avg(extract(epoch from (t.first_response_at - t.created_at)) / 60)
          filter (where t.status <> 'spam' and t.first_response_at is not null) as avg_minutes
      from threads t
      where t.created_at >= ${since}::timestamptz
    `),
    db.execute(sql`
      select ${day} as day, t.channel, count(*) as count
      from threads t
      where t.created_at >= ${since}::timestamptz and t.status <> 'spam'
      group by 1, 2
    `),
    db.execute(sql`
      select coalesce(t.category, 'other') as category, count(*) as count
      from threads t
      where t.created_at >= ${since}::timestamptz and t.status <> 'spam'
      group by 1
      order by 2 desc
    `),
    db.execute(sql`
      select ${day} as day, count(*) as total, count(*) filter (where t.sentiment = 'negative') as negative
      from threads t
      where t.created_at >= ${since}::timestamptz and t.status <> 'spam'
      group by 1
    `),
    db.execute(sql`
      select
        count(*) filter (where m.draft_used_as_is) as used,
        count(*) as total
      from messages m
      where m.direction = 'out' and not m.is_auto_ack and m.draft_used_as_is is not null
        and m.created_at >= ${since}::timestamptz
    `),
    db.execute(sql`
      select nullif(trim(a.product), '') as product, count(distinct t.id) as count
      from threads t
      join analyses a on a.thread_id = t.id and a.status = 'done'
      where t.created_at >= ${since}::timestamptz and t.status <> 'spam' and t.category = 'complaint'
      group by 1
      order by 2 desc, 1
      limit 5
    `),
  ]);

  const t = totals.rows[0] as Record<string, unknown>;
  const total = num(t.total);
  const days = periodDays(period, now);
  const aiRow = ai.rows[0] as Record<string, unknown>;
  const aiUsedAsIs = num(aiRow.used);
  const aiReplies = num(aiRow.total);

  return {
    period,
    total,
    spam: num(t.spam),
    negativeShare: share(num(t.negative), total),
    resolvedShare: share(num(t.resolved), total),
    avgFirstResponseMinutes: t.avg_minutes == null ? null : Number(t.avg_minutes),
    responded: num(t.responded),
    aiUsedAsIs,
    aiReplies,
    aiShare: share(aiUsedAsIs, aiReplies),
    byDay: fillChannelDays(
      (perDay.rows as Array<Record<string, unknown>>).map((r) => ({
        day: String(r.day),
        channel: String(r.channel),
        count: num(r.count),
      })),
      days,
    ),
    topics: (topics.rows as Array<Record<string, unknown>>).map((r) => ({
      category: String(r.category),
      count: num(r.count),
    })),
    sentiment: negativeShareByDay(
      (sentiment.rows as Array<Record<string, unknown>>).map((r) => ({
        day: String(r.day),
        total: num(r.total),
        negative: num(r.negative),
      })),
      days,
    ),
    complaintProducts: (complaints.rows as Array<Record<string, unknown>>).map((r) => ({
      product: r.product == null ? null : String(r.product),
      count: num(r.count),
    })),
  };
}
