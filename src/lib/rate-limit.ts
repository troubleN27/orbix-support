import { sql } from "drizzle-orm";

import { db } from "@/db";
import { inboundRateLimits } from "@/db/schema";

const WINDOW_MS = 60 * 60 * 1000;

/**
 * Allows at most `limit` accepted requests per key within the last hour (SPEC 4.3).
 * Returns true and records the request when it is allowed.
 *
 * The check and the insert run in one transaction under an advisory lock on the key,
 * so parallel requests from the same client cannot slip past the limit.
 */
export async function takeRateLimit(key: string, limit = 5): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();

  const [, , inserted] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`),
    // Old rows are never needed again.
    db.execute(sql`delete from ${inboundRateLimits} where ${inboundRateLimits.createdAt} < ${since}::timestamptz`),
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
