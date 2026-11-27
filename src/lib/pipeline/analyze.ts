import { google } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { analyses, customers, messages, settings, threads } from "@/db/schema";

import { extractOrderNumbers, findOrder, normalizeOrderNumber, type Order } from "./orders";
import {
  buildSystemPrompt,
  buildUserPrompt,
  type HistoryEntry,
  type OrderState,
  type PromptMessage,
  type StoreSettings,
  withSignature,
} from "./prompts";

export const AnalysisSchema = z.object({
  category: z.enum([
    "order_status",
    "return_exchange",
    "product_question",
    "payment",
    "complaint",
    "review",
    "partnership",
    "other",
  ]),
  urgency: z.enum(["low", "normal", "high", "critical"]),
  urgencyReasonRu: z.string(),
  urgencyReasonEn: z.string(),
  sentiment: z.enum(["positive", "neutral", "negative"]),
  language: z.enum(["ru", "en"]),
  orderNumber: z.string().nullable(),
  product: z.string().nullable(),
  rating: z.number().int().min(1).max(5).nullable(),
  isSpam: z.boolean(),
  summaryRu: z.string(),
  summaryEn: z.string(),
  draftReply: z.string(),
});

export type AnalysisOutput = z.infer<typeof AnalysisSchema>;

export type AnalysisInput = {
  settings: StoreSettings;
  message: PromptMessage;
  history: HistoryEntry[];
  orderNumberHint?: string | null;
  /** Sender's email; order details are shared only when it matches the order's email. */
  customerEmail?: string | null;
  now?: Date;
};

export type AnalysisDeps = {
  generate: (prompt: { system: string; prompt: string }) => Promise<AnalysisOutput>;
  findOrder: (number: string) => Promise<Order | null>;
  sleep: (ms: number) => Promise<void>;
};

export type AnalysisResult = AnalysisOutput & {
  /** The order found by number (shown to the manager), whether or not the sender owns it. */
  order: Order | null;
  /** True when the sender's email matches the order, so its details went into the draft. */
  orderVerified: boolean;
  model: string;
  latencyMs: number;
};

const RETRY_DELAYS_MS = [1000, 3000];

export function modelId() {
  return process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
}

export const defaultDeps: AnalysisDeps = {
  async generate({ system, prompt }) {
    const { output } = await generateText({
      model: google(modelId()),
      system,
      prompt,
      output: Output.object({ schema: AnalysisSchema }),
      maxRetries: 0,
    });
    return output;
  },
  findOrder,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

async function withRetries<T>(fn: () => Promise<T>, sleep: AnalysisDeps["sleep"]): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < RETRY_DELAYS_MS.length) await sleep(RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastError;
}

/** Whether the sender is the customer on the order (case-insensitive email match). */
export function isOrderOwner(order: Order, customerEmail: string | null | undefined): boolean {
  const sender = customerEmail?.trim().toLowerCase();
  return Boolean(sender && order.customerEmail?.trim().toLowerCase() === sender);
}

/** The order number we know before calling the model: form hint, then the message, then history. */
export function findKnownOrderNumber(input: AnalysisInput): string | null {
  const fromHint = normalizeOrderNumber(input.orderNumberHint);
  if (fromHint) return fromHint;
  const fromMessage = extractOrderNumbers(input.message.subject, input.message.body)[0];
  if (fromMessage) return fromMessage;
  const newestFirst = [...input.history].reverse().map((entry) => entry.body);
  return extractOrderNumbers(...newestFirst)[0] ?? null;
}

/**
 * Classifies a message and drafts a reply (SPEC 5.1). Reads orders through `deps`
 * and never writes to the database, so it is shared by the pipeline and `npm run eval`.
 */
export async function runAnalysis(
  input: AnalysisInput,
  deps: AnalysisDeps = defaultDeps,
): Promise<AnalysisResult> {
  const startedAt = Date.now();
  const now = input.now ?? new Date();
  const system = buildSystemPrompt(input.settings);

  const call = async (orderNumber: string | null) => {
    const order = orderNumber ? await deps.findOrder(orderNumber) : null;
    const verified = Boolean(order && isOrderOwner(order, input.customerEmail));
    const orderState: OrderState = !orderNumber
      ? "not_provided"
      : !order
        ? "not_found"
        : verified
          ? "found"
          : "unverified";
    const prompt = buildUserPrompt({
      settings: input.settings,
      message: input.message,
      history: input.history,
      order,
      orderNumber,
      orderState,
      now,
    });
    const output = await withRetries(() => deps.generate({ system, prompt }), deps.sleep);
    return { output, order, verified };
  };

  const knownNumber = findKnownOrderNumber(input);
  let { output, order, verified } = await call(knownNumber);
  let orderNumber = knownNumber;

  // The model may recognise a number our regex missed (e.g. "OB 104582"): load it and redo once.
  const modelNumber = normalizeOrderNumber(output.orderNumber?.replace(/\s+/g, "-"));
  if (!knownNumber && modelNumber) {
    ({ output, order, verified } = await call(modelNumber));
    orderNumber = modelNumber;
  }

  return {
    ...output,
    orderNumber,
    draftReply: output.isSpam ? "" : withSignature(output.draftReply, output.language, input.settings),
    order,
    orderVerified: verified,
    model: modelId(),
    latencyMs: Date.now() - startedAt,
  };
}

const HISTORY_LIMIT = 6;

/**
 * Runs the analysis for a stored inbound message, saves it and updates the thread.
 * Errors are stored as a failed analysis (the panel offers "Retry analysis").
 */
export async function analyzeMessage(messageId: string): Promise<void> {
  const [row] = await db
    .select({ message: messages, thread: threads, customer: customers })
    .from(messages)
    .innerJoin(threads, eq(messages.threadId, threads.id))
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(messages.id, messageId))
    .limit(1);
  if (!row) throw new Error(`Message ${messageId} not found`);
  const { message, thread, customer } = row;

  await db
    .insert(analyses)
    .values({ messageId, threadId: thread.id, status: "pending" })
    .onConflictDoUpdate({ target: analyses.messageId, set: { status: "pending", error: null } });

  try {
    const [storeSettings] = await db.select().from(settings).where(eq(settings.id, 1));
    if (!storeSettings) throw new Error("Store settings are missing — run `npm run seed`");

    const history = await db
      .select({ direction: messages.direction, body: messages.body, createdAt: messages.createdAt })
      .from(messages)
      .where(and(eq(messages.threadId, thread.id), lt(messages.createdAt, message.createdAt)))
      .orderBy(desc(messages.createdAt))
      .limit(HISTORY_LIMIT);

    const result = await runAnalysis({
      settings: storeSettings,
      message: {
        channel: message.channel,
        subject: thread.subject,
        body: message.body,
        hasAttachments: thread.hasAttachments,
        customerName: customer.name,
      },
      history: history.reverse(),
      orderNumberHint: thread.orderNumber,
      customerEmail: customer.email,
    });

    await db
      .update(analyses)
      .set({
        status: "done",
        error: null,
        category: result.category,
        urgency: result.urgency,
        urgencyReasonRu: result.urgencyReasonRu,
        urgencyReasonEn: result.urgencyReasonEn,
        sentiment: result.sentiment,
        language: result.language,
        orderNumber: result.orderNumber,
        product: result.product,
        rating: result.rating,
        isSpam: result.isSpam,
        summaryRu: result.summaryRu,
        summaryEn: result.summaryEn,
        draftReply: result.draftReply,
        model: result.model,
        latencyMs: result.latencyMs,
      })
      .where(eq(analyses.messageId, messageId));

    await db
      .update(threads)
      .set({
        ...(thread.categoryManual ? {} : { category: result.category }),
        ...(thread.urgencyManual ? {} : { urgency: result.urgency }),
        sentiment: result.sentiment,
        ...(result.orderNumber ? { orderNumber: result.orderNumber } : {}),
        // Only a brand-new thread is moved to spam, so an ongoing conversation never disappears.
        ...(result.isSpam && thread.status === "new" ? { status: "spam" as const } : {}),
      })
      .where(eq(threads.id, thread.id));

    if (!customer.language) {
      await db.update(customers).set({ language: result.language }).where(eq(customers.id, customer.id));
    }
  } catch (error) {
    await db
      .update(analyses)
      .set({ status: "failed", error: errorMessage(error) })
      .where(eq(analyses.messageId, messageId));
    throw error;
  }
}

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 1000);
}
