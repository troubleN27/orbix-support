"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { threads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { UndeliverableAddressError } from "@/lib/channels/email";
import { sendToCustomer } from "@/lib/channels/send-reply";
import { CATEGORIES, THREAD_STATUSES, URGENCIES } from "@/lib/panel/constants";
import { getLastInboundMessageId } from "@/lib/panel/thread";
import { analyzeMessage } from "@/lib/pipeline/analyze";
import { generateDraft } from "@/lib/pipeline/rewrite";
import { syncThread } from "@/lib/sheets";

export type ActionError =
  | "unauthorized"
  | "invalid"
  | "not_found"
  | "send_failed"
  | "undeliverable"
  | "ai_failed"
  | "sheets_failed";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: ActionError };

const threadId = z.uuid();

/** Updates the request's spreadsheet row after the response is sent. */
function syncLater(id: string) {
  after(async () => {
    await syncThread(id);
  });
}

function revalidateThread(id: string) {
  revalidatePath("/admin/inbox");
  revalidatePath(`/admin/inbox/${id}`);
  // Sidebar counters live in the panel layout.
  revalidatePath("/admin", "layout");
}

function logError(action: string, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`${action} failed: ${reason}`);
}

const sendReplySchema = z.object({
  threadId,
  text: z.string().trim().min(1).max(10_000),
  draftText: z.string().max(10_000).nullable(),
});

/** Sends the manager's reply to the customer's original channel (SPEC 6). */
export async function sendReply(input: z.input<typeof sendReplySchema>): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = sendReplySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };

  try {
    await sendToCustomer({
      threadId: parsed.data.threadId,
      text: parsed.data.text,
      userId: user.id,
      draftText: parsed.data.draftText,
    });
  } catch (error) {
    logError("Reply", error);
    return { ok: false, error: error instanceof UndeliverableAddressError ? "undeliverable" : "send_failed" };
  }
  syncLater(parsed.data.threadId);
  revalidateThread(parsed.data.threadId);
  return { ok: true };
}

const rewriteSchema = z.object({
  threadId,
  currentText: z.string().max(10_000),
  mode: z.enum(["regenerate", "shorter", "formal", "warmer"]),
});

/** Regenerates or rewrites the draft without changing the analysis (SPEC 5.5). */
export async function rewriteDraft(input: z.input<typeof rewriteSchema>): Promise<ActionResult<string>> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = rewriteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (parsed.data.mode !== "regenerate" && !parsed.data.currentText.trim()) {
    return { ok: false, error: "invalid" };
  }

  try {
    const text = await generateDraft(parsed.data);
    return { ok: true, data: text };
  } catch (error) {
    logError("Draft rewrite", error);
    return { ok: false, error: "ai_failed" };
  }
}

const updateSchema = z.object({
  threadId,
  status: z.enum(THREAD_STATUSES).optional(),
  category: z.enum(CATEGORIES).optional(),
  urgency: z.enum(URGENCIES).optional(),
});

/** Manual correction of status, topic and urgency; manual values survive re-analysis. */
export async function updateThread(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const { threadId: id, status, category, urgency } = parsed.data;
  if (!status && !category && !urgency) return { ok: false, error: "invalid" };

  const updated = await db
    .update(threads)
    .set({
      ...(status ? { status } : {}),
      ...(category ? { category, categoryManual: true } : {}),
      ...(urgency ? { urgency, urgencyManual: true } : {}),
    })
    .where(eq(threads.id, id))
    .returning({ id: threads.id });
  if (!updated.length) return { ok: false, error: "not_found" };

  syncLater(id);
  revalidateThread(id);
  return { ok: true };
}

/** Runs the AI analysis again for the latest customer message. */
export async function retryAnalysis(input: { threadId: string }): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = threadId.safeParse(input.threadId);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const messageId = await getLastInboundMessageId(parsed.data);
  if (!messageId) return { ok: false, error: "not_found" };
  try {
    await analyzeMessage(messageId);
  } catch (error) {
    logError("Analysis retry", error);
    revalidateThread(parsed.data);
    return { ok: false, error: "ai_failed" };
  }
  syncLater(parsed.data);
  revalidateThread(parsed.data);
  return { ok: true };
}

/** "Retry" for a failed spreadsheet sync. */
export async function retrySheetSync(input: { threadId: string }): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = threadId.safeParse(input.threadId);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const result = await syncThread(parsed.data);
  revalidateThread(parsed.data);
  return result.status === "failed" ? { ok: false, error: "sheets_failed" } : { ok: true };
}

/** Opening a new thread moves it to "In progress", so the "New" counter reflects unread work. */
export async function markOpened(input: { threadId: string }): Promise<ActionResult> {
  const user = await requireUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const parsed = threadId.safeParse(input.threadId);
  if (!parsed.success) return { ok: false, error: "invalid" };

  const updated = await db
    .update(threads)
    .set({ status: "in_progress" })
    .where(and(eq(threads.id, parsed.data), eq(threads.status, "new")))
    .returning({ id: threads.id });
  if (updated.length) {
    syncLater(parsed.data);
    revalidateThread(parsed.data);
  }
  return { ok: true };
}
