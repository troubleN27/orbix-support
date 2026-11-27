import { google } from "@ai-sdk/google";
import { generateText } from "ai";
import { and, desc, eq, lt } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, messages, settings, threads } from "@/db/schema";

import { isOrderOwner, modelId } from "./analyze";
import { extractOrderNumbers, findOrder } from "./orders";
import {
  buildRewriteSystemPrompt,
  buildRewriteUserPrompt,
  withSignature,
  type AnalysisPromptInput,
  type OrderState,
  rewriteSatisfiesMode,
  type RewriteMode,
} from "./prompts";

export type DraftGenerator = (prompt: { system: string; prompt: string }) => Promise<string>;

const defaultGenerator: DraftGenerator = async ({ system, prompt }) => {
  const { text } = await generateText({ model: google(modelId()), system, prompt, maxRetries: 2 });
  return text;
};

/** Removes quotes or a code fence the model may wrap the reply in. */
export function cleanDraftText(text: string): string {
  return text
    .trim()
    .replace(/^```[a-z]*\n?|\n?```$/gi, "")
    .replace(/^["«“]([\s\S]*)["»”]$/, "$1")
    .trim();
}

type DraftContext = { input: AnalysisPromptInput; language: "ru" | "en"; settings: AnalysisPromptInput["settings"] };

/** Everything the model needs to write a reply for the thread's latest customer message. */
async function loadDraftContext(threadId: string): Promise<DraftContext> {
  const [row] = await db
    .select({ thread: threads, customer: customers })
    .from(threads)
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(threads.id, threadId))
    .limit(1);
  if (!row) throw new Error(`Thread ${threadId} not found`);

  const [storeSettings] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!storeSettings) throw new Error("Store settings are missing");

  const [latest] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.threadId, threadId), eq(messages.direction, "in")))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  if (!latest) throw new Error("Thread has no customer messages");

  const history = await db
    .select({ direction: messages.direction, body: messages.body, createdAt: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.threadId, threadId), lt(messages.createdAt, latest.createdAt)))
    .orderBy(desc(messages.createdAt))
    .limit(6);

  const [analysis] = await db
    .select({ language: analyses.language })
    .from(analyses)
    .where(eq(analyses.messageId, latest.id))
    .limit(1);

  const orderNumber =
    row.thread.orderNumber ?? extractOrderNumbers(latest.body, ...history.map((h) => h.body))[0] ?? null;
  const order = orderNumber ? await findOrder(orderNumber) : null;
  const verified = Boolean(order && isOrderOwner(order, row.customer.email));
  const orderState: OrderState = !orderNumber
    ? "not_provided"
    : !order
      ? "not_found"
      : verified
        ? "found"
        : "unverified";

  const language =
    analysis?.language === "en" || analysis?.language === "ru"
      ? analysis.language
      : row.customer.language === "en"
        ? "en"
        : "ru";

  return {
    settings: storeSettings,
    language,
    input: {
      settings: storeSettings,
      order: verified ? order : null,
      orderNumber,
      orderState,
      history: history.reverse(),
      message: {
        channel: latest.channel,
        subject: row.thread.subject,
        body: latest.body,
        hasAttachments: row.thread.hasAttachments,
        customerName: row.customer.name,
      },
      now: new Date(),
    },
  };
}

/**
 * Writes a new draft or rewrites the manager's current one (SPEC 5.5).
 * A separate model call: the stored analysis is not changed.
 */
export async function generateDraft(
  params: { threadId: string; mode: RewriteMode; currentText: string },
  generate: DraftGenerator = defaultGenerator,
): Promise<string> {
  const context = await loadDraftContext(params.threadId);
  const current = params.mode === "regenerate" ? "" : params.currentText;
  const prompt = buildRewriteUserPrompt(context.input, current);

  const attempt = async (insist: boolean) => {
    const text = cleanDraftText(
      await generate({
        system: buildRewriteSystemPrompt(context.settings, params.mode, context.language, { insist }),
        prompt,
      }),
    );
    return text ? withSignature(text, context.language, context.settings) : "";
  };

  let draft = await attempt(false);
  // The model sometimes returns the same text or barely shortens it: insist once.
  if (!rewriteSatisfiesMode(params.mode, params.currentText, draft)) {
    const retry = await attempt(true);
    if (retry) draft = retry;
  }
  if (!draft) throw new Error("The model returned an empty draft");
  return draft;
}
