import { beforeEach, describe, expect, it, vi } from "vitest";

import inboundJson from "@/lib/guest/data/inbound.json";
import type { GuestInbound } from "@/lib/guest/inbound";
import { GUEST_NEW_WINDOW_MS, GUEST_ORDER_DAYS, GUEST_THREAD_DAYS, generateGuestData } from "@/lib/guest/seed";

// Guest data (SPEC-guest 4.2, 5): a deterministic set of requests for any day,
// refreshed without AI, email, Telegram or Google Sheets.

const inbound = inboundJson as GuestInbound[];
const NOW = new Date("2026-12-08T22:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const data = generateGuestData(NOW, inbound);
const share = (part: number, total: number) => part / total;

describe("generateGuestData", () => {
  it("is the same for the same day and differs on another day", () => {
    expect(generateGuestData(new Date(NOW), inbound)).toEqual(data);
    const other = generateGuestData(new Date(NOW.getTime() + DAY), inbound);
    expect(other.threads.map((t) => t.createdAt)).not.toEqual(data.threads.map((t) => t.createdAt));
  });

  it("covers every prepared conversation with 120–160 requests and 60–80 orders", () => {
    expect(data.threads).toHaveLength(inbound.length);
    expect(data.threads.length).toBeGreaterThanOrEqual(120);
    expect(data.threads.length).toBeLessThanOrEqual(160);
    expect(data.orders.length).toBeGreaterThanOrEqual(60);
    expect(data.orders.length).toBeLessThanOrEqual(80);
  });

  it("keeps dates within the last 6 weeks (requests) and 60 days (orders)", () => {
    for (const thread of data.threads) {
      const at = (thread.createdAt as Date).getTime();
      expect(at).toBeLessThanOrEqual(NOW.getTime());
      expect(at).toBeGreaterThanOrEqual(NOW.getTime() - (GUEST_THREAD_DAYS + 1) * DAY);
    }
    for (const message of data.messages) expect((message.createdAt as Date).getTime()).toBeLessThanOrEqual(NOW.getTime());
    for (const order of data.orders) {
      const at = (order.createdAt as Date).getTime();
      expect(at).toBeGreaterThanOrEqual(NOW.getTime() - (GUEST_ORDER_DAYS + 1) * DAY);
      expect(at).toBeLessThanOrEqual(NOW.getTime());
    }
  });

  it("marks as new only requests of the last day and a half", () => {
    const fresh = data.threads.filter((t) => t.status === "new");
    expect(fresh.length).toBeGreaterThan(0);
    for (const thread of fresh) {
      expect(NOW.getTime() - (thread.createdAt as Date).getTime()).toBeLessThan(GUEST_NEW_WINDOW_MS);
    }
  });

  it("links each request's order to the customer when the sender owns it", () => {
    const orders = new Map(data.orders.map((o) => [o.number, o]));
    const customers = new Map(data.customers.map((c) => [c.id, c]));
    inbound.forEach((item, index) => {
      if (!item.order) return;
      const thread = data.threads[index];
      const order = orders.get(thread.orderNumber!);
      expect(order, item.id).toBeDefined();
      const customer = customers.get(thread.customerId)!;
      if (item.order.owner) expect(order!.customerEmail).toBe(customer.email);
      else expect(order!.customerEmail).not.toBe(customer.email);
    });
    expect(new Set(data.orders.map((o) => o.number)).size).toBe(data.orders.length);
  });

  it("gives every request its own author", () => {
    const customers = new Map(data.customers.map((c) => [c.id, c]));
    inbound.forEach((item, index) => {
      const customer = customers.get(data.threads[index].customerId)!;
      expect(customer.email ?? null, item.id).toBe(item.customerEmail);
      expect(customer.telegramUsername ?? null, item.id).toBe(item.telegramUsername);
    });
    // Different people never share a Telegram username.
    const names = new Map<string, string>();
    for (const item of inbound.filter((i) => i.telegramUsername)) {
      expect(names.get(item.telegramUsername!) ?? item.customerName, item.id).toBe(item.customerName);
      names.set(item.telegramUsername!, item.customerName);
    }
  });

  it("leaves no placeholders in texts", () => {
    const texts = [
      ...data.messages.map((m) => m.body),
      ...data.threads.map((t) => t.subject ?? ""),
      ...data.analyses.flatMap((a) => [a.draftReply, a.summaryRu, a.summaryEn, a.urgencyReasonRu, a.urgencyReasonEn, a.orderNumber]),
    ];
    for (const text of texts) expect(text ?? "").not.toMatch(/\{\{[A-Z]+\}\}/);
  });

  it("keeps the shares of channels, answers and follow-ups", () => {
    const total = data.threads.length;
    const byChannel = (channel: string) => share(data.threads.filter((t) => t.channel === channel).length, total);
    expect(byChannel("web")).toBeCloseTo(0.45, 1);
    expect(byChannel("email")).toBeCloseTo(0.35, 1);
    expect(byChannel("telegram")).toBeCloseTo(0.2, 1);

    const replies = data.messages.filter((m) => m.direction === "out");
    const answered = share(new Set(replies.map((m) => m.threadId)).size, total);
    expect(answered).toBeGreaterThanOrEqual(0.4);
    expect(answered).toBeLessThanOrEqual(0.5);
    const asIs = share(replies.filter((m) => m.draftUsedAsIs).length, replies.length);
    expect(asIs).toBeGreaterThanOrEqual(0.7);
    expect(asIs).toBeLessThanOrEqual(0.8);

    const inboundCount = new Map<string, number>();
    for (const m of data.messages) if (m.direction === "in") inboundCount.set(m.threadId, (inboundCount.get(m.threadId) ?? 0) + 1);
    const followUps = share([...inboundCount.values()].filter((n) => n > 1).length, total);
    expect(followUps).toBeGreaterThanOrEqual(0.1);
    expect(followUps).toBeLessThanOrEqual(0.15);
  });

  it("answers within 10 minutes to 6 hours and never really sends anything", () => {
    for (const thread of data.threads) {
      if (!thread.firstResponseAt) continue;
      const delay = (thread.firstResponseAt as Date).getTime() - (thread.createdAt as Date).getTime();
      expect(delay).toBeGreaterThanOrEqual(10 * 60 * 1000 - 1);
      expect(delay).toBeLessThanOrEqual(6 * 60 * 60 * 1000);
    }
    for (const m of data.messages.filter((m) => m.direction === "out")) expect(m.simulated).toBe(true);
    for (const c of data.customers) expect(c.telegramChatId).toBeNull();
  });

  it("puts spam into Spam and marks everything as guest data", () => {
    const spamIds = new Set(data.analyses.filter((a) => a.isSpam).map((a) => a.threadId));
    expect(spamIds.size).toBeGreaterThan(0);
    for (const thread of data.threads) {
      expect(thread.isGuestSeed).toBe(true);
      if (spamIds.has(thread.id!)) expect(thread.status).toBe("spam");
    }
    for (const customer of data.customers) expect(customer.isGuestSeed).toBe(true);
  });
});

// ---------------------------------------------------------------------------

const batches: unknown[][] = [];
vi.mock("@/db", () => {
  const op = (kind: string, table?: unknown) => ({ kind, table, where: () => ({ kind, table }), values: (rows: unknown[]) => ({ kind, table, rows }) });
  return {
    db: {
      delete: (table: unknown) => op("delete", table),
      insert: (table: unknown) => op("insert", table),
      batch: async (queries: unknown[]) => {
        batches.push(queries);
        return [];
      },
    },
  };
});
const generateText = vi.fn();
vi.mock("ai", () => ({ generateText: (...args: unknown[]) => generateText(...args), Output: { object: vi.fn() } }));
const sendEmail = vi.fn();
vi.mock("@/lib/channels/email", () => ({ sendEmail: (...args: unknown[]) => sendEmail(...args) }));
const sendTelegramMessage = vi.fn();
vi.mock("@/lib/channels/telegram", () => ({ sendTelegramMessage: (...args: unknown[]) => sendTelegramMessage(...args) }));
const syncThread = vi.fn();
vi.mock("@/lib/sheets", () => ({ syncThread: (...args: unknown[]) => syncThread(...args) }));

describe("resetGuestData", () => {
  beforeEach(() => {
    batches.length = 0;
    vi.clearAllMocks();
  });

  it("replaces the data in one transaction without any external calls", async () => {
    const { resetGuestData } = await import("@/lib/guest/reset");
    const summary = await resetGuestData(NOW);

    expect(batches).toHaveLength(1);
    const kinds = (batches[0] as Array<{ kind: string }>).map((q) => q.kind);
    expect(kinds).toEqual([...Array(6).fill("delete"), ...Array(5).fill("insert")]);
    expect(summary.threads).toBe(inbound.length);
    expect(generateText).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(sendTelegramMessage).not.toHaveBeenCalled();
    expect(syncThread).not.toHaveBeenCalled();
  });
});

describe("GET /api/cron/guest-reset", () => {
  beforeEach(() => {
    batches.length = 0;
  });

  it.each([
    ["without a secret", {}],
    ["with a wrong secret", { authorization: "Bearer wrong" }],
  ])("returns 401 %s", async (_, headers) => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret-value");
    const { GET } = await import("@/app/api/cron/guest-reset/route");
    const response = await GET(new Request("http://localhost/api/cron/guest-reset", { headers }));
    expect(response.status).toBe(401);
    expect(batches).toHaveLength(0);
    vi.unstubAllEnvs();
  });

  it("does nothing while guest mode is off", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret-value");
    vi.stubEnv("GUEST_EMAIL", "");
    vi.stubEnv("GUEST_PASSWORD", "");
    const { GET } = await import("@/app/api/cron/guest-reset/route");
    const headers = { authorization: "Bearer test-cron-secret-value" };
    const response = await GET(new Request("http://localhost/api/cron/guest-reset", { headers }));
    expect(response.status).toBe(404);
    expect(batches).toHaveLength(0);
    vi.unstubAllEnvs();
  });

  it("resets the data when guest mode is on", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret-value");
    vi.stubEnv("GUEST_EMAIL", "guest@orbix.local");
    vi.stubEnv("GUEST_PASSWORD", "test-guest-password");
    const { GET } = await import("@/app/api/cron/guest-reset/route");
    const headers = { authorization: "Bearer test-cron-secret-value" };
    const response = await GET(new Request("http://localhost/api/cron/guest-reset", { headers }));
    expect(response.status).toBe(200);
    expect(batches).toHaveLength(1);
    vi.unstubAllEnvs();
  });
});
