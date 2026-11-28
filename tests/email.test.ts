import type { ParsedMail } from "mailparser";
import { describe, expect, it, vi } from "vitest";

import {
  cleanText,
  htmlToText,
  isDeliverableAddress,
  processUnreadEmails,
  shouldSkip,
  stripQuotes,
  toInboundMessage,
  type MailboxClient,
} from "@/lib/channels/email";

const SUPPORT = "support@orbix-shop.ru";

function mail(overrides: Partial<ParsedMail> & { headerValues?: Record<string, unknown> } = {}) {
  const { headerValues = {}, ...rest } = overrides;
  return {
    headers: new Map(Object.entries(headerValues)),
    from: { value: [{ address: "Irina@Gmail.com", name: "Ирина" }], html: "", text: "" },
    messageId: "<m1@gmail.com>",
    inReplyTo: undefined,
    references: undefined,
    subject: "Где мой заказ?",
    text: "Здравствуйте! Заказ OB-104582 не пришёл.",
    html: false,
    attachments: [],
    ...rest,
  } as unknown as ParsedMail;
}

describe("stripQuotes", () => {
  it("cuts a Gmail-style English quote", () => {
    const text = "Thanks, any news?\n\nOn Mon, 24 Nov 2026 at 10:00, Orbix Support <s@x.ru> wrote:\n> Hello";
    expect(stripQuotes(text)).toBe("Thanks, any news?");
  });

  it("cuts a Russian quote and a Russian webmail reply header", () => {
    expect(stripQuotes("Спасибо!\n\n24.11.2026, 10:00, Orbix пишет:\n> Добрый день")).toBe("Спасибо!");
    expect(
      stripQuotes("Есть новости?\n\nПонедельник, 24 ноября 2026, 10:15 +03:00 от Orbix <support@orbix-shop.ru>:\nТекст"),
    ).toBe("Есть новости?");
  });

  // Gmail reply headers in English and Russian, web and mobile, wrapped at different places.
  const gmailHeaders: Array<[string, string]> = [
    ["en, one line", "Thanks\n\nOn Sat, Nov 28, 2026 at 9:43 AM Orbix Support <s@x.com> wrote:\n\n> Hi"],
    ["en, wrapped before the address", "Thanks\n\nOn Sat, Nov 28, 2026 at 9:43 AM Orbix Support\n<s@x.com> wrote:\n\n> Hi"],
    ["en, wrapped after <", "Thanks\n\nOn Sat, Nov 28, 2026 at 9:43 AM Orbix Support <\ns@x.com> wrote:\n\n> Hi"],
    ["en, wrapped after the address", "Thanks\n\nOn Sat, Nov 28, 2026 at 9:43 AM Orbix Support <s@x.com\n> wrote:\n\n> Hi"],
    ["en, UK date", "Thanks\n\nOn Sat, 28 Nov 2026 at 09:43, Orbix Support <s@x.com> wrote:\n\n> Hi"],
    ["en, mobile", "Thanks\n\nOn Sat, Nov 28, 2026, 9:43 AM Orbix Support <s@x.com> wrote:\n\n> Hi"],
    ["ru, wrapped after the address", "Thanks\n\nсб, 28 нояб. 2026 г. в 09:43, Поддержка Orbix <s@x.com\n>:\n\n> Текст"],
    ["ru, wrapped before the address", "Thanks\n\nсб, 28 нояб. 2026 г. в 09:43, Поддержка Orbix\n<s@x.com>:\n\n> Текст"],
    ["ru, mobile", "Thanks\n\nсб, 28 нояб. 2026 г., 09:43 Поддержка Orbix <s@x.com>:\n\n> Текст"],
    ["ru, one line", "Thanks\n\nпн, 1 дек. 2026 г. в 10:05, Orbix <s@x.com>:\n\n> Текст"],
  ];
  it.each(gmailHeaders)("cuts a Gmail reply header: %s", (_name, text) => {
    expect(stripQuotes(text)).toBe("Thanks");
  });

  it("does not cut customer text that only looks like a header start", () => {
    const texts = [
      "Hi\nOn Monday, Nov 23, 2026 at 9:43 I placed order OB-104582.\nWhere is it?",
      "Hello\nOn Mon, Nov 23, 2026 at 9:43 I paid for OB-104582 but it was charged twice.\nPlease refund.",
      "Здравствуйте\nЗаказ от 28 нояб. 2026 г. в 09:43 ещё не пришёл.",
      "Здравствуйте\nпн, 23 нояб. 2026 г. в 09:43 я оплатил заказ.\nДеньги списали дважды.",
      "Добрый день\nПишите мне на <ivan@mail.ru\nили звоните.",
    ];
    for (const text of texts) expect(stripQuotes(text)).toBe(text);
  });

  it("cuts Outlook-style original message blocks and > quotes", () => {
    expect(stripQuotes("Ok\n-----Original Message-----\nFrom: a@b.c")).toBe("Ok");
    expect(stripQuotes("Ответ\n> цитата\n> ещё")).toBe("Ответ");
  });

  it("keeps the whole text when there is no quote or only a quote", () => {
    expect(stripQuotes("Первая строка\nВторая строка")).toBe("Первая строка\nВторая строка");
    expect(stripQuotes("> only quoted")).toBe("> only quoted");
  });
});

describe("htmlToText", () => {
  it("turns simple HTML into readable text", () => {
    expect(htmlToText("<p>Hello&nbsp;there</p><style>p{}</style><br>Line &amp; more")).toBe(
      "Hello there\n\nLine & more",
    );
  });
});

describe("shouldSkip", () => {
  it("accepts a normal customer email", () => {
    expect(shouldSkip(mail(), SUPPORT)).toBeNull();
    expect(shouldSkip(mail({ headerValues: { "auto-submitted": "no" } }), SUPPORT)).toBeNull();
  });

  it("skips auto-replies, mailing lists and the mailbox itself", () => {
    expect(shouldSkip(mail({ headerValues: { "auto-submitted": "auto-replied" } }), SUPPORT)).toBe("auto-reply");
    expect(shouldSkip(mail({ headerValues: { "x-autoreply": "yes" } }), SUPPORT)).toBe("auto-reply");
    expect(shouldSkip(mail({ headerValues: { precedence: "bulk" } }), SUPPORT)).toBe("auto-reply");
    expect(shouldSkip(mail({ headerValues: { "list-unsubscribe": { url: "x" } } }), SUPPORT)).toBe("mailing-list");
    const own = mail({ from: { value: [{ address: "Support@Orbix-Shop.ru", name: "" }], html: "", text: "" } });
    expect(shouldSkip(own, SUPPORT)).toBe("own-address");
  });

  it("skips service senders that expect no answer", () => {
    const from = (address: string) => mail({ from: { value: [{ address, name: "" }], html: "", text: "" } });
    for (const address of ["no-reply@accounts.google.com", "noreply@shop.com", "No_Reply+alerts@x.com", "donotreply@bank.com", "do-not-reply@x.com", "MAILER-DAEMON@googlemail.com", "postmaster@x.com"]) {
      expect(shouldSkip(from(address), SUPPORT)).toBe("no-reply");
    }
    for (const address of ["norma@gmail.com", "replyme@x.com", "info@noreply-shop.com"]) {
      expect(shouldSkip(from(address), SUPPORT)).toBeNull();
    }
  });
});

describe("toInboundMessage", () => {
  it("maps headers, sender and attachments", () => {
    const message = toInboundMessage(
      mail({
        inReplyTo: "<out-1@orbix-shop.ru>",
        references: ["<m0@gmail.com>", "<out-1@orbix-shop.ru>"],
        attachments: [{ related: false }, { related: true }] as ParsedMail["attachments"],
      }),
      "1:42",
    );
    expect(message).toMatchObject({
      channel: "email",
      externalId: "<m1@gmail.com>",
      customer: { name: "Ирина", email: "irina@gmail.com" },
      emailHeaders: { messageId: "<m1@gmail.com>", inReplyTo: "<out-1@orbix-shop.ru>", references: "<m0@gmail.com> <out-1@orbix-shop.ru>" },
      hasAttachments: true,
    });
  });

  it("falls back to the IMAP id and to HTML text", () => {
    const message = toInboundMessage(mail({ messageId: undefined, text: "", html: "<p>Привет</p>" }), "7:9");
    expect(message.externalId).toBe("7:9");
    expect(message.body).toBe("Привет");
    expect(message.hasAttachments).toBe(false);
  });
});

describe("cleanText", () => {
  it("removes NUL and control characters but keeps tabs and line breaks", () => {
    expect(cleanText("Hi\u0000 there\u0007\r\nnext\tline")).toBe("Hi there\nnext\tline");
  });

  it("is applied to every stored field", () => {
    const message = toInboundMessage(
      mail({
        subject: "Тема\u0000",
        text: "Текст\u0000 письма",
        from: { value: [{ address: "a@gmail.com", name: "Имя\u0001" }], html: "", text: "" },
      }),
      "1:1",
    );
    expect(message.subject).toBe("Тема");
    expect(message.body).toBe("Текст письма");
    expect(message.customer.name).toBe("Имя");
  });
});

describe("isDeliverableAddress", () => {
  it("rejects reserved example and test domains", () => {
    expect(isDeliverableAddress("irina@gmail.com")).toBe(true);
    expect(isDeliverableAddress("a@example.com")).toBe(false);
    expect(isDeliverableAddress("a@shop.test")).toBe(false);
    expect(isDeliverableAddress(null)).toBe(false);
  });
});

describe("processUnreadEmails", () => {
  function fakeClient(uids: number[]) {
    const release = vi.fn();
    const client = {
      connect: vi.fn(async () => {}),
      getMailboxLock: vi.fn(async () => ({ path: "INBOX", release })),
      search: vi.fn(async () => uids),
      fetchOne: vi.fn(async (uid: string) => ({
        source: Buffer.from(
          `Message-ID: <u${uid}@gmail.com>\r\nFrom: Ирина <irina@gmail.com>\r\nSubject: Вопрос\r\n\r\nТекст письма ${uid}\r\n`,
        ),
      })),
      messageFlagsAdd: vi.fn(async () => true),
      logout: vi.fn(async () => {}),
      mailbox: { uidValidity: BigInt(5) },
    };
    return { client: client as unknown as MailboxClient, raw: client, release };
  }

  it("does nothing else when there are no unread emails", async () => {
    vi.stubEnv("SUPPORT_EMAIL", SUPPORT);
    vi.stubEnv("EMAIL_APP_PASSWORD", "x");
    const { client, raw, release } = fakeClient([]);
    const processMessage = vi.fn();
    const summary = await processUnreadEmails(processMessage, { client });
    expect(summary).toEqual({ found: 0, processed: 0, skipped: 0, failed: 0 });
    expect(processMessage).not.toHaveBeenCalled();
    expect(raw.fetchOne).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalled();
    expect(raw.logout).toHaveBeenCalled();
  });

  it("marks an email as read only after it was saved", async () => {
    vi.stubEnv("SUPPORT_EMAIL", SUPPORT);
    vi.stubEnv("EMAIL_APP_PASSWORD", "x");
    const { client, raw } = fakeClient([1, 2]);
    const processMessage = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("db down"));
    const summary = await processUnreadEmails(processMessage, { client });
    expect(summary).toMatchObject({ found: 2, processed: 1, failed: 1 });
    expect(raw.messageFlagsAdd).toHaveBeenCalledTimes(1);
    expect(raw.messageFlagsAdd).toHaveBeenCalledWith("1", ["\\Seen"], { uid: true });
    expect(processMessage.mock.calls[0][0]).toMatchObject({ externalId: "<u1@gmail.com>", body: "Текст письма 1" });
  });

  it("does not let failing emails block newer ones", async () => {
    vi.stubEnv("SUPPORT_EMAIL", SUPPORT);
    vi.stubEnv("EMAIL_APP_PASSWORD", "x");
    const { client } = fakeClient(Array.from({ length: 30 }, (_, i) => i + 1));
    let call = 0;
    const processMessage = vi.fn(async () => {
      call++;
      if (call <= 5) throw new Error("broken email");
    });
    const summary = await processUnreadEmails(processMessage, { client });
    expect(summary).toMatchObject({ failed: 5, processed: 20 });
  });

  it("stops after twice the limit of attempts when everything fails", async () => {
    vi.stubEnv("SUPPORT_EMAIL", SUPPORT);
    vi.stubEnv("EMAIL_APP_PASSWORD", "x");
    const { client } = fakeClient(Array.from({ length: 60 }, (_, i) => i + 1));
    const processMessage = vi.fn(async () => {
      throw new Error("db down");
    });
    const summary = await processUnreadEmails(processMessage, { client });
    expect(processMessage).toHaveBeenCalledTimes(40);
    expect(summary.failed).toBe(40);
  });

  it("processes at most 20 emails per run", async () => {
    vi.stubEnv("SUPPORT_EMAIL", SUPPORT);
    vi.stubEnv("EMAIL_APP_PASSWORD", "x");
    const { client } = fakeClient(Array.from({ length: 25 }, (_, i) => i + 1));
    const processMessage = vi.fn(async () => {});
    const summary = await processUnreadEmails(processMessage, { client });
    expect(summary.found).toBe(25);
    expect(processMessage).toHaveBeenCalledTimes(20);
  });
});
