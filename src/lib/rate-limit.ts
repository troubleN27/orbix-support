import { sql } from "drizzle-orm";

import { db } from "@/db";
import { inboundRateLimits } from "@/db/schema";

const HOUR_MS = 60 * 60 * 1000;
/** Rows older than the longest window (one day) are never needed again. */
const KEEP_MS = 24 * HOUR_MS;

/**
 * Allows at most `limit` accepted requests per key within the last `windowMs` (default: one hour,
 * the website form limit of SPEC 4.3). Returns true and records the request when it is allowed.
 *
 * The check and the insert run in one transaction under an advisory lock on the key,
 * so parallel requests from the same client cannot slip past the limit.
 */
export async function takeRateLimit(key: string, limit = 5, windowMs = HOUR_MS): Promise<boolean> {
  const since = new Date(Date.now() - windowMs).toISOString();
  const keepSince = new Date(Date.now() - Math.max(windowMs, KEEP_MS)).toISOString();

  const [, , inserted] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`),
    db.execute(sql`delete from ${inboundRateLimits} where ${inboundRateLimits.createdAt} < ${keepSince}::timestamptz`),
    db.execute(sql`
      insert into ${inboundRateLimits} (key)
      select ${key}
      where (
        select count(*) from ${inboundRateLimits}
        where ${inboundRateLimits.key} = ${key} and ${inboundRateLimits.createdAt} >= ${since}::timestamptz
      ) < ${limit}
      returning id
    `),
  ]);

  return inserted.rows.length > 0;
}
