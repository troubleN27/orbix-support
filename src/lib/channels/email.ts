import { randomUUID } from "node:crypto";

import { ImapFlow } from "imapflow";
import { simpleParser, type ParsedMail } from "mailparser";
import nodemailer, { type Mail } from "nodemailer";

import type { InboundMessage } from "@/lib/pipeline/types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function mailConfig() {
  const user = process.env.SUPPORT_EMAIL;
  const pass = process.env.EMAIL_APP_PASSWORD;
  if (!user || !pass) throw new Error("SUPPORT_EMAIL and EMAIL_APP_PASSWORD must be set");
  return {
    user,
    pass,
    imapHost: process.env.IMAP_HOST || "imap.gmail.com",
    imapPort: Number(process.env.IMAP_PORT) || 993,
    smtpHost: process.env.SMTP_HOST || "smtp.gmail.com",
    smtpPort: Number(process.env.SMTP_PORT) || 465,
  };
}

// ---------------------------------------------------------------------------
// Sending (SMTP)
// ---------------------------------------------------------------------------

/** Domains reserved by RFC 2606 / RFC 6761 that never receive mail. */
const RESERVED_DOMAIN = /(^|\.)(example\.(com|net|org)|test|example|invalid|localhost)$/i;

export function isDeliverableAddress(email: string | null | undefined): email is string {
  const domain = email?.split("@")[1];
  return Boolean(domain && !RESERVED_DOMAIN.test(domain));
}

export class UndeliverableAddressError extends Error {
  constructor(address: string | null | undefined) {
    super(`Email address cannot receive mail: ${address ?? "(empty)"}`);
    this.name = "UndeliverableAddressError";
  }
}

let transporter: Mail | null = null;

function getTransporter() {
  if (!transporter) {
    const config = mailConfig();
    transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth: { user: config.user, pass: config.pass },
    });
  }
  return transporter;
}

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string[];
  /** Sender name shown to the customer, e.g. "Поддержка Orbix". */
  fromName?: string;
};

/** Sends a plain-text email from the support mailbox and returns its Message-ID. */
export async function sendEmail(email: OutgoingEmail): Promise<{ messageId: string }> {
  if (!isDeliverableAddress(email.to)) throw new UndeliverableAddressError(email.to);
  const { user } = mailConfig();
  const domain = user.split("@")[1];
  const messageId = `<${randomUUID()}@${domain}>`;
  await getTransporter().sendMail({
    from: { name: email.fromName || "Orbix", address: user },
    to: email.to,
    subject: email.subject,
    text: email.text,
    messageId,
    inReplyTo: email.inReplyTo ?? undefined,
    references: email.references?.length ? email.references : undefined,
  });
  return { messageId };
}

// ---------------------------------------------------------------------------
// Parsing inbound mail (pure functions)
// ---------------------------------------------------------------------------

const QUOTE_MARKERS: RegExp[] = [
  /^>/,
  /^On\s.+\swrote:\s*$/i,
  /^\s*wrote:\s*$/i,
  /\s(пишет|написал|написала|написал\(а\)):\s*$/i,
  /^-{2,}\s*(original message|forwarded message|исходное сообщение|пересылаемое сообщение)/i,
  /^-{5,}\s*$/,
  /^(from|от|от кого):\s.*@/i,
  // Russian webmail reply header: "Понедельник, 24 ноября 2026, 10:15 +03:00 от Ирина <irina@example.com>:"
  /\sот\s.*<[^<>\s]+@[^<>\s]+>:?\s*$/i,
];

/**
 * Lines that may open a Gmail reply header which Gmail wraps onto the next line(s):
 * "On Sat, Nov 28, 2026 at 9:43 AM …", "On Sat, 28 Nov 2026 at 09:43, …", "On Sat, Nov 28, 2026, 9:43 AM …",
 * "сб, 28 нояб. 2026 г. в 09:43, …", "сб, 28 нояб. 2026 г., 09:43 …", "…, Orbix <support@orbix-shop.ru".
 * Customer text can look the same, so such a line only counts when the header end follows.
 */
const WRAPPED_HEADER_STARTS: RegExp[] = [
  /^On\s(mon|tue|wed|thu|fri|sat|sun),\s.*\d{4}\D{1,6}\d{1,2}:\d{2}/i,
  /^[а-яё]{2},\s\d{1,2}\s[а-яё]+\.?\s\d{4}\s?г\.,?\s(в\s)?\d{1,2}:\d{2}/i,
  /<[^<>\s]+@[^<>\s]*$/,
];

/** End of a reply header: "… <a@b.c> wrote:", "… <a@b.c>:", "… пишет:". */
const HEADER_END = /(\swrote|\sпишет|\sнаписал(а|\(а\))?|>)\s*:\s*$/i;

/** The header opened at `index` ends on the same line or one of the next two lines. */
function isWrappedHeader(lines: string[], index: number): boolean {
  if (!WRAPPED_HEADER_STARTS.some((m) => m.test(lines[index].trim()))) return false;
  return lines.slice(index, index + 3).some((line) => HEADER_END.test(line.trim()));
}

/** Cuts the quoted previous conversation and keeps only the new text of a reply. */
export function stripQuotes(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const cut = lines.findIndex(
    (line, index) => index > 0 && (QUOTE_MARKERS.some((m) => m.test(line.trim())) || isWrappedHeader(lines, index)),
  );
  const kept = (cut === -1 ? lines : lines.slice(0, cut)).join("\n").trim();
  return kept || text.trim();
}

/** Rough text from HTML for messages without a plain-text part. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

type MailView = Pick<
  ParsedMail,
  "headers" | "from" | "messageId" | "inReplyTo" | "references" | "subject" | "text" | "html" | "attachments"
>;

export type SkipReason = "auto-reply" | "mailing-list" | "own-address" | "no-reply" | "no-sender";

/** Service senders that never expect an answer: no-reply@, donotreply@, mailer-daemon@, postmaster@. */
const NO_REPLY_SENDER = /^(no[-_.]?reply|do[-_.]?not[-_.]?reply|mailer-daemon|postmaster)\b/i;

/** Messages that must not become customer requests (SPEC 4.5). */
export function shouldSkip(mail: MailView, supportEmail: string): SkipReason | null {
  const header = (name: string) => mail.headers.get(name);
  const sender = mail.from?.value[0]?.address?.toLowerCase();
  if (!sender) return "no-sender";
  if (sender === supportEmail.toLowerCase()) return "own-address";
  if (NO_REPLY_SENDER.test(sender.split("@")[0])) return "no-reply";

  const autoSubmitted = String(header("auto-submitted") ?? "").trim().toLowerCase();
  const precedence = String(header("precedence") ?? "").trim().toLowerCase();
  if (
    (autoSubmitted && autoSubmitted !== "no") ||
    header("x-autoreply") !== undefined ||
    header("x-autorespond") !== undefined ||
    ["auto_reply", "bulk", "junk"].includes(precedence)
  ) {
    return "auto-reply";
  }
  if (header("list-unsubscribe") !== undefined || header("list-id") !== undefined) return "mailing-list";
  return null;
}

/**
 * Removes NUL and other control characters (keeping tabs and line breaks).
 * Postgres rejects NUL in text, so such a message would otherwise fail on every run.
 */
export function cleanText(value: string): string {
  return (
    value
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
  );
}

const cleanOptional = (value: string | null | undefined) => (value ? cleanText(value).trim() || null : null);

/** Converts a parsed email into the pipeline's common message shape. */
export function toInboundMessage(mail: MailView, fallbackId: string): InboundMessage {
  const sender = mail.from?.value[0];
  const text = mail.text?.trim() || (typeof mail.html === "string" ? htmlToText(mail.html) : "");
  const references = Array.isArray(mail.references) ? mail.references.join(" ") : mail.references;
  // Inline images referenced from the HTML body (logos, signatures) are not attachments.
  const attachments = (mail.attachments ?? []).filter((a) => !a.related);

  return {
    channel: "email",
    externalId: cleanOptional(mail.messageId) ?? fallbackId,
    customer: {
      name: cleanOptional(sender?.name),
      email: cleanOptional(sender?.address)?.toLowerCase() ?? null,
    },
    subject: cleanOptional(mail.subject),
    body: stripQuotes(cleanText(text)),
    emailHeaders: {
      messageId: cleanOptional(mail.messageId),
      inReplyTo: cleanOptional(mail.inReplyTo),
      references: cleanOptional(references),
    },
    hasAttachments: attachments.length > 0,
  };
}

// ---------------------------------------------------------------------------
// Reading the mailbox (IMAP)
// ---------------------------------------------------------------------------

export type MailboxClient = Pick<
  ImapFlow,
  "connect" | "getMailboxLock" | "search" | "fetchOne" | "messageFlagsAdd" | "logout"
> & { mailbox: ImapFlow["mailbox"] };

export function createImapClient(): MailboxClient {
  const config = mailConfig();
  return new ImapFlow({
    host: config.imapHost,
    port: config.imapPort,
    secure: true,
    auth: { user: config.user, pass: config.pass },
    logger: false,
  });
}

export type FetchSummary = { found: number; processed: number; skipped: number; failed: number };

/**
 * Processes up to `limit` unread messages from INBOX. A message is marked as read only
 * after `processMessage` succeeds (or when it is skipped), so failures are retried next run.
 * Failed messages do not use up the `limit`: the run keeps going (up to `limit * 2` attempts),
 * so a few broken emails can never block newer ones.
 * When the mailbox has no unread mail, `processMessage` — and therefore the database — is never touched.
 */
export async function processUnreadEmails(
  processMessage: (message: InboundMessage) => Promise<void>,
  { limit = 20, client = createImapClient() }: { limit?: number; client?: MailboxClient } = {},
): Promise<FetchSummary> {
  const supportEmail = mailConfig().user;
  const summary: FetchSummary = { found: 0, processed: 0, skipped: 0, failed: 0 };

  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  try {
    const uids = (await client.search({ seen: false }, { uid: true })) || [];
    summary.found = uids.length;
    const uidValidity = client.mailbox ? String(client.mailbox.uidValidity) : "0";

    let attempts = 0;
    for (const uid of uids) {
      if (summary.processed + summary.skipped >= limit || attempts >= limit * 2) break;
      attempts++;
      const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
      if (!message || !message.source) continue;
      const markSeen = () => client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });

      try {
        const mail = await simpleParser(message.source);
        if (shouldSkip(mail, supportEmail)) {
          await markSeen();
          summary.skipped++;
          continue;
        }
        await processMessage(toInboundMessage(mail, `${uidValidity}:${uid}`));
        await markSeen();
        summary.processed++;
      } catch (error) {
        summary.failed++;
        const reason = error instanceof Error ? error.message : String(error);
        console.error(`Failed to process email uid ${uid}: ${reason}`);
      }
    }
  } finally {
    lock.release();
    await client.logout();
  }
  return summary;
}
