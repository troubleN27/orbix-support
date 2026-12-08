import { describe, expect, it, vi } from "vitest";

import {
  fillChannelDays,
  negativeShareByDay,
  parsePeriod,
  periodDays,
  share,
  storeDay,
} from "@/lib/panel/analytics";
import {
  buildSheetRow,
  ensureSheet,
  extractSpreadsheetId,
  findRowByNumber,
  formatSheetDate,
  rowFromRange,
  sheetErrorCode,
  sheetHeaders,
  upsertRow,
  type SheetRowData,
  type SheetsClient,
} from "@/lib/sheets";
import { createSettingsSchema, type SettingsFormValues } from "@/lib/validations/settings";

const requireUser = vi.fn();
vi.mock("@/lib/auth", async () => (await import("./auth-mock")).authMock(() => requireUser()));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abc";

describe("extractSpreadsheetId", () => {
  it("accepts links and bare IDs", () => {
    expect(extractSpreadsheetId(`https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`)).toBe(ID);
    expect(extractSpreadsheetId(` ${ID} `)).toBe(ID);
  });

  it("rejects anything else", () => {
    expect(extractSpreadsheetId("https://example.com/sheet")).toBeNull();
    expect(extractSpreadsheetId("short")).toBeNull();
    expect(extractSpreadsheetId("")).toBeNull();
  });
});

const row: SheetRowData = {
  id: "thread-1",
  number: 42,
  createdAt: new Date("2026-11-27T21:30:00Z"),
  channel: "telegram",
  customerName: "=HYPERLINK(\"http://evil\")",
  customerEmail: null,
  telegramUsername: "irina",
  category: "complaint",
  urgency: "critical",
  sentiment: "negative",
  orderNumber: "OB-104582",
  summaryRu: "Аккумулятор вздулся.",
  summaryEn: "The power bank swelled.",
  status: "waiting",
  firstResponseAt: null,
};

describe("sheet rows", () => {
  it("has 13 columns of headers in both languages", () => {
    expect(sheetHeaders("ru")).toEqual([
      "Номер", "Дата", "Канал", "Клиент", "Контакт", "Тема", "Срочность", "Настроение", "Заказ", "Кратко", "Статус", "Первый ответ", "Ссылка",
    ]);
    expect(sheetHeaders("en")[11]).toBe("First response");
  });

  it("builds a Russian row with labels, store-time date and link", () => {
    expect(buildSheetRow(row, "ru", "https://support.orbix.app/")).toEqual([
      "42",
      "2026-11-28 00:30",
      "Telegram",
      "=HYPERLINK(\"http://evil\")",
      "@irina",
      "Жалоба",
      "Критическая",
      "Негативное",
      "OB-104582",
      "Аккумулятор вздулся.",
      "Ждём клиента",
      "",
      "https://support.orbix.app/admin/inbox/thread-1",
    ]);
  });

  it("uses English labels and summary for an English table", () => {
    const values = buildSheetRow({ ...row, firstResponseAt: new Date("2026-11-28T09:05:00Z") }, "en", "https://x.app");
    expect(values.slice(5, 12)).toEqual([
      "Complaint", "Critical", "Negative", "OB-104582", "The power bank swelled.", "Waiting for customer", "2026-11-28 12:05",
    ]);
  });

  it("formats dates and parses ranges", () => {
    expect(formatSheetDate(null)).toBe("");
    expect(rowFromRange("'Обращения'!A17:M17")).toBe(17);
    expect(rowFromRange(null)).toBeNull();
  });

  it("finds a request by number below the header", () => {
    const column = [["Номер"], ["40"], ["42"], ["420"]];
    expect(findRowByNumber(column, 42)).toBe(3);
    expect(findRowByNumber(column, 41)).toBeNull();
    expect(findRowByNumber([["42"]], 42)).toBeNull();
  });

  it("maps API errors to codes the panel explains", () => {
    expect(sheetErrorCode(new Error("no_credentials"))).toBe("no_credentials");
    expect(sheetErrorCode(Object.assign(new Error("The caller does not have permission"), { code: 403 }))).toBe("no_access");
    expect(sheetErrorCode(Object.assign(new Error("Requested entity was not found."), { code: 404 }))).toBe("not_found");
    expect(sheetErrorCode(Object.assign(new Error("Quota exceeded for quota metric Read requests"), { code: 429 }))).toBe("quota");
    expect(sheetErrorCode(new Error("socket hang up"))).toBe("failed");
  });
});

function fakeClient(sheets: Array<{ sheetId: number; title: string }>, columnA: string[][] = [["Номер"]]) {
  const client = {
    listSheets: vi.fn(async () => sheets),
    addSheet: vi.fn(async () => {}),
    renameSheet: vi.fn(async () => {}),
    getValues: vi.fn(async () => columnA),
    updateValues: vi.fn(async () => {}),
    appendValues: vi.fn(async () => "'Обращения'!A5:M5"),
  } satisfies SheetsClient;
  return client;
}

describe("spreadsheet writes", () => {
  it("creates the sheet with headers when missing", async () => {
    const client = fakeClient([{ sheetId: 0, title: "Sheet1" }]);
    expect(await ensureSheet(client, ID, "ru")).toBe("Обращения");
    expect(client.addSheet).toHaveBeenCalledWith(ID, "Обращения");
    expect(client.updateValues).toHaveBeenCalledWith(ID, "'Обращения'!A1:M1", [sheetHeaders("ru")]);
  });

  it("renames the other language's sheet instead of creating a second one", async () => {
    const client = fakeClient([{ sheetId: 7, title: "Обращения" }]);
    expect(await ensureSheet(client, ID, "en")).toBe("Requests");
    expect(client.renameSheet).toHaveBeenCalledWith(ID, 7, "Requests");
    expect(client.addSheet).not.toHaveBeenCalled();
    expect(client.updateValues).toHaveBeenCalledWith(ID, "'Requests'!A1:M1", [sheetHeaders("en")]);
  });

  it("does not touch headers of an existing sheet unless asked", async () => {
    const client = fakeClient([{ sheetId: 0, title: "Обращения" }]);
    await ensureSheet(client, ID, "ru");
    expect(client.updateValues).not.toHaveBeenCalled();
    await ensureSheet(client, ID, "ru", { forceHeaders: true });
    expect(client.updateValues).toHaveBeenCalledTimes(1);
  });

  it("updates the existing row of the request in place", async () => {
    const client = fakeClient([], [["Номер"], ["41"], ["42"]]);
    expect(await upsertRow({ client, spreadsheetId: ID, title: "Обращения" }, 42, ["42", "x"])).toBe(3);
    expect(client.updateValues).toHaveBeenCalledWith(ID, "'Обращения'!A3:M3", [["42", "x"]]);
    expect(client.appendValues).not.toHaveBeenCalled();
  });

  it("appends a new request and returns its row", async () => {
    const client = fakeClient([], [["Номер"], ["41"]]);
    expect(await upsertRow({ client, spreadsheetId: ID, title: "Обращения" }, 42, ["42"])).toBe(5);
    expect(client.appendValues).toHaveBeenCalledWith(ID, "'Обращения'!A:M", [["42"]]);
  });

  it("reads column A once per session and remembers appended rows", async () => {
    const client = fakeClient([], [["Номер"], ["41"]]);
    client.appendValues.mockResolvedValueOnce("'Обращения'!A3:M3");
    const session = { client, spreadsheetId: ID, title: "Обращения" };
    expect(await upsertRow(session, 42, ["42"])).toBe(3);
    // The same request again in the session updates row 3 without re-reading.
    expect(await upsertRow(session, 42, ["42", "new"])).toBe(3);
    expect(await upsertRow(session, 41, ["41"])).toBe(2);
    expect(client.getValues).toHaveBeenCalledTimes(1);
    expect(client.appendValues).toHaveBeenCalledTimes(1);
  });
});

const validSettings: SettingsFormValues = {
  storeName: "Orbix",
  signatureRu: "С уважением,\nкоманда поддержки Orbix",
  signatureEn: "Best regards,\nOrbix Support Team",
  policyDelivery: "Доставка 3–7 дней",
  policyPayment: "Карты",
  policyReturns: "14 дней",
  policyWarranty: "12 месяцев",
  tone: "friendly",
  responseTimeHours: 4,
  autoAckEnabled: true,
  autoAckRu: "Обращение №{number}, ответим за {hours} ч.",
  autoAckEn: "Request #{number}, reply within {hours} h.",
  notifyMinUrgency: "high",
  notifyNegativeReviews: true,
  notifyLanguage: "ru",
  sheetsEnabled: true,
  sheetsSpreadsheetId: `https://docs.google.com/spreadsheets/d/${ID}/edit`,
  sheetsLanguage: "ru",
};

describe("settings schema", () => {
  const schema = createSettingsSchema();

  it("accepts valid settings and coerces hours", () => {
    const parsed = schema.safeParse({ ...validSettings, responseTimeHours: "6" });
    expect(parsed.success && parsed.data.responseTimeHours).toBe(6);
  });

  it("rejects bad values", () => {
    expect(schema.safeParse({ ...validSettings, storeName: " " }).success).toBe(false);
    expect(schema.safeParse({ ...validSettings, responseTimeHours: 0 }).success).toBe(false);
    expect(schema.safeParse({ ...validSettings, responseTimeHours: 200 }).success).toBe(false);
    expect(schema.safeParse({ ...validSettings, tone: "rude" }).success).toBe(false);
  });

  it("requires {number} in acknowledgement texts only when enabled", () => {
    expect(schema.safeParse({ ...validSettings, autoAckRu: "Спасибо!" }).success).toBe(false);
    expect(schema.safeParse({ ...validSettings, autoAckEnabled: false, autoAckRu: "Спасибо!" }).success).toBe(true);
  });

  it("rejects an invalid spreadsheet link but allows an empty one (sync is skipped)", () => {
    expect(schema.safeParse({ ...validSettings, sheetsSpreadsheetId: "" }).success).toBe(true);
    expect(schema.safeParse({ ...validSettings, sheetsSpreadsheetId: "not a link" }).success).toBe(false);
    expect(schema.safeParse({ ...validSettings, sheetsEnabled: false, sheetsSpreadsheetId: "" }).success).toBe(true);
  });
});

describe("settings actions", () => {
  it("reject calls without a session", async () => {
    requireUser.mockResolvedValue(null);
    const actions = await import("@/app/admin/(panel)/settings/actions");
    expect(await actions.saveSettings(validSettings)).toEqual({ ok: false, error: "unauthorized" });
    expect(await actions.testSheetsConnection({ spreadsheet: ID, language: "ru" })).toEqual({ ok: false, error: "unauthorized" });
    expect(await actions.syncPendingThreads({ afterNumber: 0 })).toEqual({ ok: false, error: "unauthorized" });
  });
});

describe("analytics helpers", () => {
  const now = new Date("2026-11-28T10:00:00Z");

  it("parses the period with 30 days by default", () => {
    expect(parsePeriod("7")).toBe(7);
    expect(parsePeriod("90")).toBe(90);
    expect(parsePeriod("15")).toBe(30);
    expect(parsePeriod(undefined)).toBe(30);
  });

  it("uses store-time calendar days", () => {
    expect(storeDay(new Date("2026-11-27T22:30:00Z"))).toBe("2026-11-28");
    expect(periodDays(3, now)).toEqual(["2026-11-26", "2026-11-27", "2026-11-28"]);
  });

  it("zero-fills days and channels", () => {
    expect(
      fillChannelDays(
        [
          { day: "2026-11-28", channel: "web", count: 3 },
          { day: "2026-11-28", channel: "telegram", count: 1 },
          { day: "2026-11-01", channel: "web", count: 9 },
        ],
        ["2026-11-27", "2026-11-28"],
      ),
    ).toEqual([
      { day: "2026-11-27", web: 0, email: 0, telegram: 0 },
      { day: "2026-11-28", web: 3, email: 0, telegram: 1 },
    ]);
  });

  it("leaves a gap for days without requests in the sentiment line", () => {
    expect(negativeShareByDay([{ day: "2026-11-28", total: 4, negative: 1 }], ["2026-11-27", "2026-11-28"])).toEqual([
      { day: "2026-11-27", total: 0, negative: 0, share: null },
      { day: "2026-11-28", total: 4, negative: 1, share: 0.25 },
    ]);
  });

  it("computes shares safely", () => {
    expect(share(1, 4)).toBe(0.25);
    expect(share(0, 0)).toBeNull();
  });
});
