import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, messages, orders, threads } from "@/db/schema";
import { isOrderOwner } from "@/lib/pipeline/analyze";

export type ThreadDetails = NonNullable<Awaited<ReturnType<typeof getThread>>>;

/** Everything the thread page shows: conversation, latest analysis, order and customer. */
export async function getThread(threadId: string) {
  const [row] = await db
    .select({ thread: threads, customer: customers })
    .from(threads)
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(threads.id, threadId))
    .limit(1);
  if (!row) return null;

  const conversation = await db
    .select({
      id: messages.id,
      direction: messages.direction,
      channel: messages.channel,
      body: messages.body,
      isAutoAck: messages.isAutoAck,
      simulated: messages.simulated,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .where(eq(messages.threadId, threadId))
    .orderBy(asc(messages.createdAt));

  // Analysis of the latest customer message: its status drives "Retry analysis".
  const lastInbound = [...conversation].reverse().find((m) => m.direction === "in") ?? null;
  const [latestAnalysis] = lastInbound
    ? await db.select().from(analyses).where(eq(analyses.messageId, lastInbound.id)).limit(1)
    : [];
  // The newest successful analysis provides the summary and the draft.
  const [lastDone] = await db
    .select()
    .from(analyses)
    .where(and(eq(analyses.threadId, threadId), eq(analyses.status, "done")))
    .orderBy(desc(analyses.createdAt))
    .limit(1);

  const [order] = row.thread.orderNumber
    ? await db.select().from(orders).where(eq(orders.number, row.thread.orderNumber)).limit(1)
    : [];

  const answeredAfterDraft = Boolean(
    lastDone &&
      conversation.some((m) => m.direction === "out" && !m.isAutoAck && m.createdAt > lastDone.createdAt),
  );

  return {
    thread: row.thread,
    customer: row.customer,
    conversation,
    latestAnalysis: latestAnalysis ?? null,
    analysis: lastDone ?? null,
    // A draft already answered by the manager is not offered again.
    draft: lastDone && !answeredAfterDraft ? (lastDone.draftReply ?? "") : "",
    order: order ?? null,
    orderOwnerVerified: Boolean(order && isOrderOwner(order, row.customer.email)),
  };
}

/** Sidebar counters (SPEC 9): new threads and open urgent ones. */
export async function getCounters(): Promise<{ newCount: number; urgentCount: number }> {
  const [result] = await db
    .select({
      newCount: sql<number>`count(*) filter (where ${threads.status} = 'new')`.mapWith(Number),
      urgentCount: sql<number>`count(*) filter (where ${threads.urgency} in ('high', 'critical') and ${threads.status} not in ('resolved', 'spam'))`.mapWith(Number),
    })
    .from(threads);
  return result ?? { newCount: 0, urgentCount: 0 };
}

/** The latest customer message of a thread (for "Retry analysis"). */
export async function getLastInboundMessageId(threadId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.threadId, threadId), eq(messages.direction, "in")))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return row?.id ?? null;
}

// ---------------------------------------------------------------------------
// Customers (SPEC 6.4)
// ---------------------------------------------------------------------------

export async function getCustomers(q: string | undefined, page: number, pageSize: number) {
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const where = like
    ? sql`(${customers.name} ilike ${like} or ${customers.email} ilike ${like} or ${customers.telegramUsername} ilike ${like})`
    : undefined;

  const stats = db
    .select({
      customerId: threads.customerId,
      threadCount: sql<number>`count(*)`.mapWith(Number).as("thread_count"),
      lastAt: sql<Date>`max(${threads.lastMessageAt})`.as("last_at"),
    })
    .from(threads)
    .groupBy(threads.customerId)
    .as("stats");

  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        id: customers.id,
        name: customers.name,
        email: customers.email,
        telegramUsername: customers.telegramUsername,
        telegramChatId: customers.telegramChatId,
        language: customers.language,
        threadCount: sql<number>`coalesce(${stats.threadCount}, 0)`.mapWith(Number),
        lastAt: stats.lastAt,
      })
      .from(customers)
      .leftJoin(stats, eq(stats.customerId, customers.id))
      .where(where)
      .orderBy(sql`${stats.lastAt} desc nulls last`)
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ total: sql<number>`count(*)`.mapWith(Number) })
      .from(customers)
      .where(where),
  ]);
  return { rows, total };
}

export async function getCustomer(customerId: string) {
  const [customer] = await db.select().from(customers).where(eq(customers.id, customerId)).limit(1);
  if (!customer) return null;

  const customerThreads = await db
    .select({
      id: threads.id,
      number: threads.number,
      channel: threads.channel,
      status: threads.status,
      category: threads.category,
      urgency: threads.urgency,
      subject: threads.subject,
      lastMessageAt: threads.lastMessageAt,
    })
    .from(threads)
    .where(eq(threads.customerId, customerId))
    .orderBy(desc(threads.lastMessageAt));

  // Orders by the customer's email, plus orders mentioned in their requests.
  const mentioned = await db
    .selectDistinct({ number: threads.orderNumber })
    .from(threads)
    .where(and(eq(threads.customerId, customerId), isNotNull(threads.orderNumber)));
  const numbers = mentioned.map((m) => m.number!).filter(Boolean);

  const conditions = [
    customer.email ? sql`lower(${orders.customerEmail}) = ${customer.email.toLowerCase()}` : null,
    numbers.length ? inArray(orders.number, numbers) : null,
  ].filter(Boolean) as ReturnType<typeof sql>[];

  const customerOrders = conditions.length
    ? await db
        .select()
        .from(orders)
        .where(sql.join(conditions, sql` or `))
        .orderBy(desc(orders.createdAt))
    : [];

  return {
    customer,
    threads: customerThreads,
    orders: customerOrders.map((order) => ({ ...order, ownerVerified: isOrderOwner(order, customer.email) })),
  };
}
