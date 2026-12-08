"use server";

import { and, asc, eq, gt, isNotNull, isNull, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";

import { db } from "@/db";
import { settings, threads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  extractSpreadsheetId,
  openSheetSession,
  rewriteHeaders,
  sheetErrorCode,
  syncThread,
  testSpreadsheet,
  type SheetErrorCode,
  type SheetSession,
} from "@/lib/sheets";
import { createSettingsSchema, type SettingsFormValues } from "@/lib/validations/settings";

type Unauthorized = { ok: false; error: "unauthorized" | "invalid" | "guest_forbidden" };

/** Saves store settings; they apply to the next drafts, acknowledgements and notifications. */
export async function saveSettings(input: SettingsFormValues): Promise<{ ok: true } | Unauthorized> {
  const admin = await requireAdmin();
  if (admin.error) return { ok: false, error: admin.error };
  const parsed = createSettingsSchema().safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const values = parsed.data;

  const [before] = await db
    .select({ language: settings.sheetsLanguage, spreadsheetId: settings.sheetsSpreadsheetId, enabled: settings.sheetsEnabled })
    .from(settings)
    .where(eq(settings.id, 1));

  const spreadsheetId = extractSpreadsheetId(values.sheetsSpreadsheetId);
  await db
    .update(settings)
    .set({
      ...values,
      signatureRu: values.signatureRu || null,
      signatureEn: values.signatureEn || null,
      sheetsSpreadsheetId: spreadsheetId,
    })
    .where(eq(settings.id, 1));

  // New language or spreadsheet: rewrite the header row (rows update on their next change).
  const sheetsChanged =
    values.sheetsEnabled &&
    (!before?.enabled || before.language !== values.sheetsLanguage || before.spreadsheetId !== spreadsheetId);
  if (sheetsChanged) {
    after(async () => {
      await rewriteHeaders();
    });
  }

  revalidatePath("/admin/settings");
  return { ok: true };
}

const testSchema = z.object({ spreadsheet: z.string().max(300), language: z.enum(["ru", "en"]) });

/** "Check" button: can the service account open and write the spreadsheet? */
export async function testSheetsConnection(
  input: z.input<typeof testSchema>,
): Promise<{ ok: true; title: string } | { ok: false; error: SheetErrorCode | "unauthorized" | "invalid" | "guest_forbidden" }> {
  const admin = await requireAdmin();
  if (admin.error) return { ok: false, error: admin.error };
  const parsed = testSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const result = await testSpreadsheet(parsed.data.spreadsheet, parsed.data.language);
  return result.ok ? result : { ok: false, error: result.code };
}

const BATCH_SIZE = 12;

/**
 * Exports requests that are not in the spreadsheet yet (or failed before), a batch at a time
 * so each call stays short; the page calls it again until `done`.
 */
export async function syncPendingThreads(input: { afterNumber: number }): Promise<
  | { ok: true; synced: number; failed: number; lastNumber: number; done: boolean; error?: SheetErrorCode }
  | Unauthorized
> {
  const admin = await requireAdmin();
  if (admin.error) return { ok: false, error: admin.error };
  const afterNumber = z.number().int().min(0).safeParse(input.afterNumber);
  if (!afterNumber.success) return { ok: false, error: "invalid" };

  const batch = await db
    .select({ id: threads.id, number: threads.number })
    .from(threads)
    .where(
      and(
        gt(threads.number, afterNumber.data),
        eq(threads.isGuestSeed, false),
        or(isNull(threads.sheetRow), isNotNull(threads.sheetSyncError)),
      ),
    )
    .orderBy(asc(threads.number))
    .limit(BATCH_SIZE);

  let synced = 0;
  let failed = 0;
  let lastError: SheetErrorCode | undefined;

  // One opened sheet for the whole batch: the sheet list and column A are read once.
  let session: SheetSession | null = null;
  try {
    session = batch.length ? await openSheetSession() : null;
  } catch (error) {
    return { ok: true, synced: 0, failed: batch.length, lastNumber: afterNumber.data, done: true, error: sheetErrorCode(error) };
  }

  for (const thread of batch) {
    const result = await syncThread(thread.id, { session: session ?? undefined });
    if (result.status === "synced") synced++;
    if (result.status === "failed") {
      failed++;
      lastError = result.code;
      // A configuration problem fails every row the same way: stop early.
      if (result.code !== "failed" && result.code !== "quota") break;
    }
    // Stay well under the Sheets API per-minute quota.
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  revalidatePath("/admin/settings");
  revalidatePath("/admin/inbox");
  const stoppedEarly = Boolean(lastError && lastError !== "failed" && lastError !== "quota");
  return {
    ok: true,
    synced,
    failed,
    lastNumber: batch.at(-1)?.number ?? afterNumber.data,
    done: stoppedEarly || batch.length < BATCH_SIZE,
    error: lastError,
  };
}
