import { auth, sheets as sheetsApi } from "@googleapis/sheets";
import { desc, eq, and } from "drizzle-orm";

import { db } from "@/db";
import { analyses, customers, settings, threads } from "@/db/schema";
import { STORE_TIME_ZONE, type Locale } from "@/i18n/config";
import { getTranslator } from "@/i18n/translator";
import { extractSpreadsheetIdLoose } from "@/lib/validations/spreadsheet-id";

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** Accepts a full Google Sheets link or a bare spreadsheet ID. */
export const extractSpreadsheetId = extractSpreadsheetIdLoose;

export const SHEET_COLUMNS = [
  "number",
  "date",
  "channel",
  "customer",
  "contact",
  "category",
  "urgency",
  "sentiment",
  "order",
  "summary",
  "status",
  "firstResponse",
  "link",
] as const;

const LAST_COLUMN = String.fromCharCode("A".charCodeAt(0) + SHEET_COLUMNS.length - 1);

export function sheetTitle(language: Locale): string {
  return getTranslator(language)("sheets.title");
}

export function sheetHeaders(language: Locale): string[] {
  const t = getTranslator(language);
  return SHEET_COLUMNS.map((column) => t(`sheets.headers.${column}`));
}

/** "2026-11-28 01:29" in the store time zone: readable and sorts correctly as text. */
export function formatSheetDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: STORE_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

export type SheetRowData = {
  id: string;
  number: number;
  createdAt: Date;
  channel: string;
  customerName: string | null;
  customerEmail: string | null;
  telegramUsername: string | null;
  category: string | null;
  urgency: string | null;
  sentiment: string | null;
  orderNumber: string | null;
  summaryRu: string | null;
  summaryEn: string | null;
  status: string;
  firstResponseAt: Date | null;
};

/** One spreadsheet row for a request (SPEC 8), with labels in the table's language. */
export function buildSheetRow(data: SheetRowData, language: Locale, siteUrl: string): string[] {
  const t = getTranslator(language);
  const label = (group: string, key: string | null) => {
    if (!key) return "";
    const path = `labels.${group}.${key}`;
    return t.has(path as never) ? t(path as never) : key;
  };
  const contact = data.customerEmail ?? (data.telegramUsername ? `@${data.telegramUsername}` : "");

  return [
    String(data.number),
    formatSheetDate(data.createdAt),
    label("channel", data.channel),
    data.customerName ?? "",
    contact,
    label("category", data.category),
    label("urgency", data.urgency),
    label("sentiment", data.sentiment),
    data.orderNumber ?? "",
    (language === "ru" ? data.summaryRu : data.summaryEn) ?? "",
    label("threadStatus", data.status),
    formatSheetDate(data.firstResponseAt),
    `${siteUrl.replace(/\/$/, "")}/admin/inbox/${data.id}`,
  ];
}

/** Row index (1-based) of the request in column A, or null. Row 1 holds the headers. */
export function findRowByNumber(columnA: string[][], number: number): number | null {
  const index = columnA.findIndex((row, i) => i > 0 && row[0]?.trim() === String(number));
  return index === -1 ? null : index + 1;
}

/** Row number from an append response range such as "'Обращения'!A42:M42". */
export function rowFromRange(range: string | null | undefined): number | null {
  const match = range?.match(/![A-Z]+(\d+)/);
  return match ? Number(match[1]) : null;
}

export type SheetErrorCode = "no_credentials" | "no_access" | "not_found" | "invalid_id" | "quota" | "failed";

/** Maps API errors to codes the panel can explain in plain words. */
export function sheetErrorCode(error: unknown): SheetErrorCode {
  const status = (error as { code?: number; status?: number })?.code ?? (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : String(error);
  if (message === "no_credentials") return "no_credentials";
  if (status === 429 || /quota exceeded|RESOURCE_EXHAUSTED|rate limit/i.test(message)) return "quota";
  if (status === 403 || /permission|PERMISSION_DENIED/i.test(message)) return "no_access";
  if (status === 404 || /not found|NOT_FOUND/i.test(message)) return "not_found";
  if (status === 400 && /Unable to parse range|INVALID_ARGUMENT/i.test(message)) return "invalid_id";
  return "failed";
}

// ---------------------------------------------------------------------------
// Google Sheets client (thin adapter, replaced by a fake in tests)
// ---------------------------------------------------------------------------

export type SheetsClient = {
  listSheets(spreadsheetId: string): Promise<Array<{ sheetId: number; title: string }>>;
  addSheet(spreadsheetId: string, title: string): Promise<void>;
  renameSheet(spreadsheetId: string, sheetId: number, title: string): Promise<void>;
  getValues(spreadsheetId: string, range: string): Promise<string[][]>;
  updateValues(spreadsheetId: string, range: string, values: string[][]): Promise<void>;
  appendValues(spreadsheetId: string, range: string, values: string[][]): Promise<string | null>;
};

export function serviceAccountEmail(): string | null {
  return process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || null;
}

export function createSheetsClient(): SheetsClient {
  const email = serviceAccountEmail();
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("no_credentials");

  const client = sheetsApi({
    version: "v4",
    auth: new auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] }),
  });
  const values = client.spreadsheets.values;

  return {
    async listSheets(spreadsheetId) {
      const { data } = await client.spreadsheets.get({ spreadsheetId, fields: "sheets.properties(sheetId,title)" });
      return (data.sheets ?? []).map((s) => ({ sheetId: s.properties?.sheetId ?? 0, title: s.properties?.title ?? "" }));
    },
    async addSheet(spreadsheetId, title) {
      await client.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title } } }] },
      });
    },
    async renameSheet(spreadsheetId, sheetId, title) {
      await client.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{ updateSheetProperties: { properties: { sheetId, title }, fields: "title" } }],
        },
      });
    },
    async getValues(spreadsheetId, range) {
      const { data } = await values.get({ spreadsheetId, range });
      return (data.values ?? []) as string[][];
    },
    async updateValues(spreadsheetId, range, rows) {
      // RAW: customer text is never interpreted as a formula.
      await values.update({ spreadsheetId, range, valueInputOption: "RAW", requestBody: { values: rows } });
    },
    async appendValues(spreadsheetId, range, rows) {
      const { data } = await values.append({
        spreadsheetId,
        range,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values: rows },
      });
      return data.updates?.updatedRange ?? null;
    },
  };
}

const quoted = (title: string) => `'${title.replace(/'/g, "''")}'`;

/**
 * Makes sure the requests sheet exists under the title for `language` (renaming the sheet
 * of the other language if needed) and writes the header row. Returns the sheet title.
 */
export async function ensureSheet(
  client: SheetsClient,
  spreadsheetId: string,
  language: Locale,
  { forceHeaders = false }: { forceHeaders?: boolean } = {},
): Promise<string> {
  const title = sheetTitle(language);
  const otherTitle = sheetTitle(language === "ru" ? "en" : "ru");
  const existing = await client.listSheets(spreadsheetId);

  let writeHeaders = forceHeaders;
  if (!existing.some((s) => s.title === title)) {
    const other = existing.find((s) => s.title === otherTitle);
    if (other) await client.renameSheet(spreadsheetId, other.sheetId, title);
    else await client.addSheet(spreadsheetId, title);
    writeHeaders = true;
  }
  if (writeHeaders) {
    await client.updateValues(spreadsheetId, `${quoted(title)}!A1:${LAST_COLUMN}1`, [sheetHeaders(language)]);
  }
  return title;
}

/**
 * Several syncs in a row (export of all requests) share one session: the sheet and its
 * column A are read once instead of per request, which keeps within the API read quota.
 */
export type SheetSession = { client: SheetsClient; spreadsheetId: string; title: string; columnA?: string[][] };

/** Adds the request's row or updates it in place; returns the row number. */
export async function upsertRow(session: SheetSession, number: number, row: string[]): Promise<number | null> {
  const { client, spreadsheetId, title } = session;
  session.columnA ??= await client.getValues(spreadsheetId, `${quoted(title)}!A:A`);
  const existing = findRowByNumber(session.columnA, number);
  if (existing) {
    await client.updateValues(spreadsheetId, `${quoted(title)}!A${existing}:${LAST_COLUMN}${existing}`, [row]);
    return existing;
  }
  const range = await client.appendValues(spreadsheetId, `${quoted(title)}!A:${LAST_COLUMN}`, [row]);
  const rowNumber = rowFromRange(range);
  if (rowNumber) {
    // Remember the new row for the next request in this session.
    while (session.columnA.length < rowNumber - 1) session.columnA.push([]);
    session.columnA[rowNumber - 1] = [String(number)];
  }
  return rowNumber;
}

/** Opens the requests sheet for a series of syncs (or null when the sync is off). */
export async function openSheetSession(client?: SheetsClient): Promise<SheetSession | null> {
  const config = await loadSheetsSettings();
  if (!config.enabled || !config.spreadsheetId) return null;
  const sheets = client ?? createSheetsClient();
  const title = await ensureSheet(sheets, config.spreadsheetId, config.language);
  return { client: sheets, spreadsheetId: config.spreadsheetId, title };
}

// ---------------------------------------------------------------------------
// Sync entry points
// ---------------------------------------------------------------------------

type SheetsSettings = { enabled: boolean; spreadsheetId: string | null; language: Locale };

async function loadSheetsSettings(): Promise<SheetsSettings> {
  const [row] = await db
    .select({
      enabled: settings.sheetsEnabled,
      spreadsheetId: settings.sheetsSpreadsheetId,
      language: settings.sheetsLanguage,
    })
    .from(settings)
    .where(eq(settings.id, 1));
  return {
    enabled: row?.enabled ?? false,
    spreadsheetId: extractSpreadsheetId(row?.spreadsheetId),
    language: row?.language === "en" ? "en" : "ru",
  };
}

async function isGuestSeedThread(threadId: string): Promise<boolean> {
  const [row] = await db.select({ isGuestSeed: threads.isGuestSeed }).from(threads).where(eq(threads.id, threadId)).limit(1);
  return row?.isGuestSeed ?? false;
}

async function loadRowData(threadId: string): Promise<SheetRowData | null> {
  const [row] = await db
    .select({ thread: threads, customer: customers })
    .from(threads)
    .innerJoin(customers, eq(threads.customerId, customers.id))
    .where(eq(threads.id, threadId))
    .limit(1);
  if (!row) return null;
  const [analysis] = await db
    .select({ summaryRu: analyses.summaryRu, summaryEn: analyses.summaryEn })
    .from(analyses)
    .where(and(eq(analyses.threadId, threadId), eq(analyses.status, "done")))
    .orderBy(desc(analyses.createdAt))
    .limit(1);
  const { thread, customer } = row;
  return {
    id: thread.id,
    number: thread.number,
    createdAt: thread.createdAt,
    channel: thread.channel,
    customerName: customer.name,
    customerEmail: customer.email,
    telegramUsername: customer.telegramUsername,
    category: thread.category,
    urgency: thread.urgency,
    sentiment: thread.sentiment,
    orderNumber: thread.orderNumber,
    summaryRu: analysis?.summaryRu ?? null,
    summaryEn: analysis?.summaryEn ?? null,
    status: thread.status,
    firstResponseAt: thread.firstResponseAt,
  };
}

export type SyncResult = { status: "synced"; row: number | null } | { status: "skipped" } | { status: "failed"; code: SheetErrorCode };

const QUOTA_RETRY_MS = 20_000;

/**
 * Writes the request's current state to the spreadsheet (SPEC 8). Never throws: a failure is
 * stored in `threads.sheet_sync_error` and shown in the panel, and request handling continues.
 * Pass a `session` to reuse the opened sheet across several requests.
 */
export async function syncThread(
  threadId: string,
  { session, client }: { session?: SheetSession; client?: SheetsClient } = {},
): Promise<SyncResult> {
  const config = await loadSheetsSettings();
  if (!config.enabled || !config.spreadsheetId) return { status: "skipped" };

  // Guest-panel data never goes to the store's spreadsheet.
  if (await isGuestSeedThread(threadId)) return { status: "skipped" };

  const attempt = async () => {
    const data = await loadRowData(threadId);
    if (!data) return null;
    const active = session ?? (await openSheetSession(client));
    if (!active) return null;
    const row = buildSheetRow(data, config.language, process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
    return upsertRow(active, data.number, row);
  };

  try {
    let rowNumber: number | null;
    try {
      rowNumber = await attempt();
    } catch (error) {
      // The per-minute quota resets quickly: wait and try once more.
      if (sheetErrorCode(error) !== "quota") throw error;
      await new Promise((resolve) => setTimeout(resolve, QUOTA_RETRY_MS));
      if (session) session.columnA = undefined;
      rowNumber = await attempt();
    }
    await db.update(threads).set({ sheetRow: rowNumber, sheetSyncError: null }).where(eq(threads.id, threadId));
    return { status: "synced", row: rowNumber };
  } catch (error) {
    const code = sheetErrorCode(error);
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Sheet sync failed for thread ${threadId}: ${code} ${reason.slice(0, 200)}`);
    await db.update(threads).set({ sheetSyncError: code }).where(eq(threads.id, threadId));
    return { status: "failed", code };
  }
}

/** Rewrites the header row, e.g. after the table language changed. */
export async function rewriteHeaders(): Promise<SyncResult> {
  const config = await loadSheetsSettings();
  if (!config.enabled || !config.spreadsheetId) return { status: "skipped" };
  try {
    await ensureSheet(createSheetsClient(), config.spreadsheetId, config.language, { forceHeaders: true });
    return { status: "synced", row: 1 };
  } catch (error) {
    return { status: "failed", code: sheetErrorCode(error) };
  }
}

/** "Check" button in the settings: can we read and write this spreadsheet? */
export async function testSpreadsheet(input: string, language: Locale): Promise<{ ok: true; title: string } | { ok: false; code: SheetErrorCode }> {
  const spreadsheetId = extractSpreadsheetId(input);
  if (!spreadsheetId) return { ok: false, code: "invalid_id" };
  try {
    const title = await ensureSheet(createSheetsClient(), spreadsheetId, language, { forceHeaders: true });
    return { ok: true, title };
  } catch (error) {
    return { ok: false, code: sheetErrorCode(error) };
  }
}
