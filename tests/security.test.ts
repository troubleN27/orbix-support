import { beforeEach, describe, expect, it, vi } from "vitest";

// Nothing behind the secret checks may run: these mocks fail the test if they are reached.
const ingest = vi.fn();
vi.mock("@/lib/pipeline/ingest", () => ({ ingest: (...args: unknown[]) => ingest(...args) }));
const processUnreadEmails = vi.fn();
vi.mock("@/lib/channels/email", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  processUnreadEmails: (...args: unknown[]) => processUnreadEmails(...args),
}));
const getSession = vi.fn();
vi.mock("@/lib/auth", () => ({ getSession: () => getSession(), requireUser: async () => null }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  after: vi.fn(),
}));

const telegramUpdate = JSON.stringify({
  update_id: 1,
  message: { message_id: 1, chat: { id: 1, type: "private" }, text: "Привет" },
});

beforeEach(() => {
  ingest.mockReset();
  processUnreadEmails.mockReset();
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "expected-secret");
  vi.stubEnv("CRON_SECRET", "cron-secret");
});

describe("Telegram webhook", () => {
  it("rejects requests without or with a wrong secret header", async () => {
    const { POST } = await import("@/app/api/inbound/telegram/route");
    for (const headers of [{}, { "x-telegram-bot-api-secret-token": "wrong" }] as Record<string, string>[]) {
      const response = await POST(new Request("http://localhost/api/inbound/telegram", { method: "POST", headers, body: telegramUpdate }));
      expect(response.status).toBe(401);
    }
    expect(ingest).not.toHaveBeenCalled();
  });

  it("rejects everything when the secret is not configured", async () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
    const { POST } = await import("@/app/api/inbound/telegram/route");
    const response = await POST(
      new Request("http://localhost/api/inbound/telegram", {
        method: "POST",
        headers: { "x-telegram-bot-api-secret-token": "" },
        body: telegramUpdate,
      }),
    );
    expect(response.status).toBe(401);
  });
});

describe("mailbox check endpoint", () => {
  it("rejects requests without or with a wrong bearer token", async () => {
    const { POST } = await import("@/app/api/cron/email/route");
    for (const headers of [{}, { authorization: "Bearer wrong" }, { authorization: "cron-secret" }] as Record<string, string>[]) {
      const response = await POST(new Request("http://localhost/api/cron/email", { method: "POST", headers }));
      expect(response.status).toBe(401);
    }
    expect(processUnreadEmails).not.toHaveBeenCalled();
  });

  it("runs the check with the right token", async () => {
    processUnreadEmails.mockResolvedValue({ found: 0, processed: 0, skipped: 0, failed: 0 });
    const { POST } = await import("@/app/api/cron/email/route");
    const response = await POST(
      new Request("http://localhost/api/cron/email", { method: "POST", headers: { authorization: "Bearer cron-secret" } }),
    );
    expect(response.status).toBe(200);
    expect(processUnreadEmails).toHaveBeenCalledTimes(1);
  });
});

describe("panel language action", () => {
  it("does nothing without a session", async () => {
    getSession.mockResolvedValue(null);
    const { setPanelLocale } = await import("@/app/admin/actions");
    expect(await setPanelLocale("en")).toEqual({ ok: false });
  });

  it("rejects unknown languages even with a session", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } });
    const { setPanelLocale } = await import("@/app/admin/actions");
    expect(await setPanelLocale("de")).toEqual({ ok: false });
  });
});
