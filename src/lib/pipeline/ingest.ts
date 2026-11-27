import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { after } from "next/server";

import { db } from "@/db";
import { analyses, customers, messages, threads } from "@/db/schema";

import { sendAutoAck } from "@/lib/auto-ack";
import { notifyManager } from "@/lib/notify";
import { syncThread } from "@/lib/sheets";

import { analyzeMessage } from "./analyze";
import { normalizeOrderNumber } from "./orders";
import { resolveThread, type ThreadLookups, type ThreadRef } from "./threading";
import type { InboundMessage } from "./types";

export type IngestResult =
  | { duplicate: true }
  | {
      duplicate: false;
      threadId: string;
      threadNumber: number;
      messageId: string;
      isNewThread: boolean;
    };

export type IngestOptions = {
  /** Schedules work after the response is sent. Defaults to Next.js `after()`. */
  runInBackground?: (task: () => Promise<void>) => void;
};

const threadRef = {
  id: threads.id,
  number: threads.number,
  status: threads.status,
  customerId: threads.customerId,
};

const lookups: ThreadLookups = {
  async byEmailMessageIds(ids) {
    const [row] = await db
      .select(threadRef)
      .from(messages)
      .innerJoin(threads, eq(messages.threadId, threads.id))
      .where(inArray(messages.emailMessageId, ids))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    return row ?? null;
  },
  async byNumber(number) {
    const [row] = await db.select(threadRef).from(threads).where(eq(threads.number, number)).limit(1);
    return row ?? null;
  },
  async latestTelegramThread(chatId) {
    const [row] = await db
      .select(threadRef)
      .from(threads)
      .innerJoin(customers, eq(threads.customerId, customers.id))
      .where(and(eq(customers.telegramChatId, chatId), eq(threads.channel, "telegram")))
      .orderBy(desc(threads.createdAt))
      .limit(1);
    return row ?? null;
  },
};

/** Finds or creates the customer by email or Telegram chat; fills missing name/language. */
async function upsertCustomer(customer: InboundMessage["customer"]): Promise<string> {
  const values = {
    name: customer.name?.trim() || null,
    email: customer.email?.trim().toLowerCase() || null,
    telegramChatId: customer.telegramChatId ?? null,
    telegramUsername: customer.telegramUsername ?? null,
    language: customer.language ?? null,
  };
  const keepExisting = {
    name: sql`coalesce(${customers.name}, excluded.name)`,
    language: sql`coalesce(${customers.language}, excluded.language)`,
  };

  if (values.telegramChatId !== null) {
    const [row] = await db
      .insert(customers)
      .values(values)
      .onConflictDoUpdate({
        target: customers.telegramChatId,
        set: { ...keepExisting, telegramUsername: sql`coalesce(excluded.telegram_username, ${customers.telegramUsername})` },
      })
      .returning({ id: customers.id });
    return row.id;
  }

  if (values.email) {
    const [row] = await db
      .insert(customers)
      .values(values)
      .onConflictDoUpdate({ target: customers.email, set: keepExisting })
      .returning({ id: customers.id });
    return row.id;
  }

  throw new Error("Inbound message has neither an email nor a Telegram chat id");
}

function isUniqueViolation(error: unknown): boolean {
  const code = (error as { code?: string; cause?: { code?: string } })?.code
    ?? (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

/**
 * Common entry point for every channel (SPEC 4.1). Saves the message right away and
 * schedules the analysis in the background so the channel can be answered immediately.
 */
export async function ingest(
  inbound: InboundMessage,
  { runInBackground = after }: IngestOptions = {},
): Promise<IngestResult> {
  const [existing] = await db
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.channel, inbound.channel), eq(messages.externalId, inbound.externalId)))
    .limit(1);
  if (existing) return { duplicate: true };

  const customerId = await upsertCustomer(inbound.customer);
  const thread: ThreadRef | null = await resolveThread(
    {
      channel: inbound.channel,
      customerId,
      subject: inbound.subject,
      emailHeaders: inbound.emailHeaders,
      telegramChatId: inbound.customer.telegramChatId,
    },
    lookups,
  );

  const threadId = thread?.id ?? randomUUID();
  const messageId = randomUUID();
  const now = new Date();
  const hasAttachments = inbound.hasAttachments ?? false;

  const threadQuery = thread
    ? db
        .update(threads)
        .set({
          lastMessageAt: now,
          hasAttachments: sql`${threads.hasAttachments} or ${hasAttachments}`,
          status: sql`case when ${threads.status} = 'waiting' then 'in_progress' else ${threads.status} end`,
        })
        .where(eq(threads.id, threadId))
        .returning({ number: threads.number })
    : db
        .insert(threads)
        .values({
          id: threadId,
          customerId,
          channel: inbound.channel,
          subject: inbound.subject?.trim() || null,
          orderNumber: normalizeOrderNumber(inbound.orderNumberHint),
          hasAttachments,
          lastMessageAt: now,
          createdAt: now,
        })
        .returning({ number: threads.number });

  try {
    // One HTTP transaction: a duplicate message rolls back the new thread as well.
    const [threadRows] = await db.batch([
      threadQuery,
      db.insert(messages).values({
        id: messageId,
        threadId,
        direction: "in",
        channel: inbound.channel,
        externalId: inbound.externalId,
        emailMessageId: inbound.emailHeaders?.messageId ?? null,
        emailInReplyTo: inbound.emailHeaders?.inReplyTo ?? null,
        emailReferences: inbound.emailHeaders?.references ?? null,
        body: inbound.body,
        createdAt: now,
      }),
      db.insert(analyses).values({ messageId, threadId, status: "pending" }),
    ]);

    runInBackground(() => processInbound(messageId, { isNewThread: !thread }));

    return {
      duplicate: false,
      threadId,
      threadNumber: threadRows[0].number,
      messageId,
      isNewThread: !thread,
    };
  } catch (error) {
    if (isUniqueViolation(error)) return { duplicate: true };
    throw error;
  }
}

function logFailure(step: string, messageId: string, error: unknown) {
  // Log only the message: full error objects can contain the prompt with customer data.
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`${step} failed for message ${messageId}: ${reason}`);
}

/**
 * Background part of the pipeline for one inbound message:
 * analysis → auto-acknowledgement (new threads) → manager notification → Google Sheets.
 * Each step is independent, so a failure in one never loses the request or blocks the others.
 */
export async function processInbound(
  messageId: string,
  { isNewThread }: { isNewThread: boolean },
): Promise<void> {
  const [before] = await db
    .select({ threadId: threads.id, urgency: threads.urgency })
    .from(messages)
    .innerJoin(threads, eq(messages.threadId, threads.id))
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!before) return;

  try {
    await analyzeMessage(messageId);
  } catch (error) {
    // Stored on the analysis row; the manager can retry from the panel.
    logFailure("Analysis", messageId, error);
  }

  if (isNewThread) {
    try {
      await sendAutoAck(before.threadId);
    } catch (error) {
      logFailure("Auto-acknowledgement", messageId, error);
    }
  }

  try {
    await notifyManager(messageId, { isNewThread, previousUrgency: before.urgency });
  } catch (error) {
    logFailure("Manager notification", messageId, error);
  }

  // Never throws: failures are stored on the thread and shown in the panel.
  await syncThread(before.threadId);
}
