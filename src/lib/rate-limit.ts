import { and, count, eq, gte, lt } from "drizzle-orm";

import { db } from "@/db";
import { inboundRateLimits } from "@/db/schema";

const WINDOW_MS = 60 * 60 * 1000;

/**
 * Allows at most `limit` accepted requests per key within the last hour (SPEC 4.3).
 * Returns true and records the request when it is allowed.
 */
export async function takeRateLimit(key: string, limit = 5): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS);
  // Old rows are never needed again.
  await db.delete(inboundRateLimits).where(lt(inboundRateLimits.createdAt, since));

  const [{ value }] = await db
    .select({ value: count() })
    .from(inboundRateLimits)
    .where(and(eq(inboundRateLimits.key, key), gte(inboundRateLimits.createdAt, since)));
  if (value >= limit) return false;

  await db.insert(inboundRateLimits).values({ key });
  return true;
}
