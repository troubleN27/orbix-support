import { beforeEach, describe, expect, it, vi } from "vitest";

// Guest mode on the data layer: a simulated reply never reaches email or Telegram,
// and guest-panel requests never reach Google Sheets.
const selectResults: unknown[][] = [];
const inserted: Record<string, unknown>[] = [];

function chain() {
  const result = () => selectResults.shift() ?? [];
  const c: Record<string, unknown> = {};
  for (const name of ["from", "innerJoin", "where", "orderBy"]) c[name] = () => c;
  c.limit = async () => result();
  c.then = (resolve: (value: unknown) => unknown) => resolve(result());
  return c;
}

vi.mock("@/db", () => ({
  db: {
    select: () => chain(),
    insert: () => ({
      values: (values: Record<string, unknown>) => {
        inserted.push(values);
        return { returning: async () => [{ id: "saved-1" }] };
      },
    }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));
const sendEmail = vi.fn();
vi.mock("@/lib/channels/email", () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
const sendTelegramMessage = vi.fn();
vi.mock("@/lib/channels/telegram", () => ({ sendTelegramMessage: (...args: unknown[]) => sendTelegramMessage(...args) }));

const THREAD = { id: "t1", number: 1042, channel: "email", subject: "Где мой заказ?" };
const CUSTOMER = { id: "c1", email: "anna@example.com", telegramChatId: 12345, language: "ru" };

beforeEach(() => {
  vi.clearAllMocks();
  selectResults.length = 0;
  inserted.length = 0;
});

describe("simulated reply", () => {
  it.each(["email", "telegram", "web"])("is stored but never sent (%s)", async (channel) => {
    selectResults.push([{ thread: { ...THREAD, channel }, customer: CUSTOMER }]);
    const { sendToCustomer } = await import("@/lib/channels/send-reply");
    await sendToCustomer({ threadId: "t1", text: "Ответ", userId: "g1", draftText: "Ответ", simulate: true });

    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendTelegramMessage).not.toHaveBeenCalled();
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ direction: "out", simulated: true, draftUsedAsIs: true, sentByUserId: "g1" });
    expect(String(inserted[0].externalId)).toMatch(/^guest:/);
  });
});

describe("Google Sheets", () => {
  it("skips requests of the guest panel", async () => {
    selectResults.push([{ enabled: true, spreadsheetId: "1lFymATv01RUQPNv6kMCLUu2AXQaud2MjQZaXGTZKPnU", language: "ru" }]);
    selectResults.push([{ isGuestSeed: true }]);
    const client = new Proxy({}, { get: () => { throw new Error("Sheets API must not be called"); } });
    const { syncThread } = await import("@/lib/sheets");
    expect(await syncThread("t1", { client: client as never })).toEqual({ status: "skipped" });
  });
});
