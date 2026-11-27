import { eq } from "drizzle-orm";

import { db } from "@/db";
import { orders } from "@/db/schema";

export type Order = typeof orders.$inferSelect;

const ORDER_NUMBER = /(?<![A-Za-z0-9])OB-(\d{6})(?!\d)/gi;

/** All distinct order numbers (OB-123456) mentioned in the texts, in order of appearance. */
export function extractOrderNumbers(...texts: Array<string | null | undefined>): string[] {
  const found = new Set<string>();
  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(ORDER_NUMBER)) found.add(`OB-${match[1]}`);
  }
  return [...found];
}

/** Normalizes a single order number, or returns null if it has the wrong format. */
export function normalizeOrderNumber(value: string | null | undefined): string | null {
  return extractOrderNumbers(value)[0] ?? null;
}

export async function findOrder(number: string): Promise<Order | null> {
  const [order] = await db.select().from(orders).where(eq(orders.number, number)).limit(1);
  return order ?? null;
}
