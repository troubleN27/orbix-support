import { lt } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, inboundRateLimits, messages, orders, threads } from "@/db/schema";

import inboundJson from "./data/inbound.json";
import type { GuestInbound } from "./inbound";
import { DAY_MS } from "./rules";
import { generateGuestData } from "./seed";

export type GuestResetSummary = {
  customers: number;
  orders: number;
  threads: number;
  messages: number;
};

/**
 * Daily guest reset (SPEC-guest 5): replaces all requests, customers and orders with a
 * fresh generated set in one transaction. Only the database is touched — no AI, email,
 * Telegram or Google Sheets. Settings and users stay; thread numbering continues.
 */
export async function resetGuestData(now = new Date()): Promise<GuestResetSummary> {
  const data = generateGuestData(now, inboundJson as GuestInbound[]);
  const dayAgo = new Date(now.getTime() - DAY_MS);

  await db.batch([
    db.delete(analyses),
    db.delete(messages),
    db.delete(threads),
    db.delete(customers),
    db.delete(orders),
    db.delete(inboundRateLimits).where(lt(inboundRateLimits.createdAt, dayAgo)),
    db.insert(customers).values(data.customers),
    db.insert(orders).values(data.orders),
    db.insert(threads).values(data.threads),
    db.insert(messages).values(data.messages),
    db.insert(analyses).values(data.analyses),
  ]);

  return {
    customers: data.customers.length,
    orders: data.orders.length,
    threads: data.threads.length,
    messages: data.messages.length,
  };
}
