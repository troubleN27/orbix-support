import { describe, expect, it, vi } from "vitest";

import {
  extractThreadNumber,
  normalizeSubject,
  parseReferences,
  resolveThread,
  type ThreadLookups,
  type ThreadRef,
} from "@/lib/pipeline/threading";

const ME = "customer-me";
const OTHER = "customer-other";

const thread = (
  number: number,
  status: ThreadRef["status"] = "in_progress",
  customerId = ME,
): ThreadRef => ({
  id: `thread-${number}`,
  number,
  status,
  customerId,
});

function lookups(overrides: Partial<ThreadLookups> = {}): ThreadLookups {
  return {
    byEmailMessageIds: vi.fn(async () => null),
    byNumber: vi.fn(async () => null),
    latestTelegramThread: vi.fn(async () => null),
    ...overrides,
  };
}

describe("normalizeSubject", () => {
  it("removes nested reply and forward prefixes in both languages", () => {
    expect(normalizeSubject("Re: RE: Fwd: Где мой заказ?")).toBe("Где мой заказ?");
    expect(normalizeSubject("Ответ: Re[2]: Возврат наушников")).toBe("Возврат наушников");
    expect(normalizeSubject("  FW: Пересл: Refund  ")).toBe("Refund");
  });

  it("keeps subjects without prefixes and handles empty values", () => {
    expect(normalizeSubject("Reply needed about order")).toBe("Reply needed about order");
    expect(normalizeSubject(null)).toBe("");
  });
});

describe("extractThreadNumber", () => {
  it("finds the request number after prefixes", () => {
    expect(extractThreadNumber("Re: Where is my order? [#128]")).toBe(128);
    expect(extractThreadNumber("Ответ: Обращение #42: Возврат [#42]")).toBe(42);
  });

  it("ignores subjects without a bracketed number", () => {
    expect(extractThreadNumber("Order #128")).toBeNull();
    expect(extractThreadNumber(undefined)).toBeNull();
  });
});

describe("parseReferences", () => {
  it("collects unique bracketed ids from several headers", () => {
    expect(parseReferences("<a@x>", "<b@x> <a@x>\r\n <c@x>")).toEqual(["<a@x>", "<b@x>", "<c@x>"]);
  });

  it("wraps bare ids and skips empty values", () => {
    expect(parseReferences("a@x", null, "")).toEqual(["<a@x>"]);
  });
});

describe("resolveThread", () => {
  it("always creates a new thread for the web form", async () => {
    const l = lookups();
    expect(await resolveThread({ channel: "web", customerId: ME, subject: "[#5]" }, l)).toBeNull();
    expect(l.byNumber).not.toHaveBeenCalled();
  });

  it("matches email by In-Reply-To / References first", async () => {
    const l = lookups({ byEmailMessageIds: vi.fn(async () => thread(7)) });
    const result = await resolveThread(
      { channel: "email", customerId: ME, subject: "Re: hello [#9]", emailHeaders: { inReplyTo: "<m1@orbix>", references: "<m0@orbix> <m1@orbix>" } },
      l,
    );
    expect(result?.number).toBe(7);
    expect(l.byEmailMessageIds).toHaveBeenCalledWith(["<m1@orbix>", "<m0@orbix>"]);
    expect(l.byNumber).not.toHaveBeenCalled();
  });

  it("falls back to the [#number] in the subject", async () => {
    const l = lookups({ byNumber: vi.fn(async () => thread(9)) });
    const result = await resolveThread(
      { channel: "email", customerId: ME, subject: "Re: Order question [#9]", emailHeaders: { inReplyTo: "<unknown@x>" } },
      l,
    );
    expect(result?.number).toBe(9);
    expect(l.byNumber).toHaveBeenCalledWith(9);
  });

  it("creates a new email thread when nothing matches", async () => {
    expect(await resolveThread({ channel: "email", customerId: ME, subject: "Question about warranty" }, lookups())).toBeNull();
  });

  it("does not query by headers when there are none", async () => {
    const l = lookups();
    await resolveThread({ channel: "email", customerId: ME, subject: "Hi" }, l);
    expect(l.byEmailMessageIds).not.toHaveBeenCalled();
  });

  it("continues an open Telegram thread", async () => {
    for (const status of ["new", "in_progress", "waiting"] as const) {
      const l = lookups({ latestTelegramThread: vi.fn(async () => thread(3, status)) });
      expect((await resolveThread({ channel: "telegram", customerId: ME, telegramChatId: 555 }, l))?.number).toBe(3);
    }
  });

  it("starts a new Telegram thread after the previous one is resolved or spam", async () => {
    for (const status of ["resolved", "spam"] as const) {
      const l = lookups({ latestTelegramThread: vi.fn(async () => thread(3, status)) });
      expect(await resolveThread({ channel: "telegram", customerId: ME, telegramChatId: 555 }, l)).toBeNull();
    }
  });

  it("starts a new Telegram thread for a chat without history", async () => {
    expect(await resolveThread({ channel: "telegram", customerId: ME, telegramChatId: 555 }, lookups())).toBeNull();
  });

  it("never attaches an email to another customer's thread by [#number]", async () => {
    const l = lookups({ byNumber: vi.fn(async () => thread(9, "in_progress", OTHER)) });
    expect(await resolveThread({ channel: "email", customerId: ME, subject: "Re: [#9]" }, l)).toBeNull();
  });

  it("never attaches an email to another customer's thread by Message-ID", async () => {
    const l = lookups({
      byEmailMessageIds: vi.fn(async () => thread(7, "in_progress", OTHER)),
      byNumber: vi.fn(async () => thread(7, "in_progress", OTHER)),
    });
    const result = await resolveThread(
      { channel: "email", customerId: ME, subject: "Re: [#7]", emailHeaders: { inReplyTo: "<m1@orbix>" } },
      l,
    );
    expect(result).toBeNull();
  });

  it("ignores a Telegram thread that belongs to another customer", async () => {
    const l = lookups({ latestTelegramThread: vi.fn(async () => thread(3, "new", OTHER)) });
    expect(await resolveThread({ channel: "telegram", customerId: ME, telegramChatId: 555 }, l)).toBeNull();
  });
});
