import type { Channel, EmailHeaders, ThreadStatus } from "./types";

/** Reply / forward prefixes in English and Russian mail clients. */
const SUBJECT_PREFIX = /^\s*(re|fwd?|aw|ответ|отв|пересл|переслать)\s*(\[\d+\])?\s*:\s*/i;

/** Removes any number of leading Re:/Fwd:/Ответ: prefixes. */
export function normalizeSubject(subject: string | null | undefined): string {
  let result = (subject ?? "").trim();
  while (SUBJECT_PREFIX.test(result)) {
    result = result.replace(SUBJECT_PREFIX, "").trim();
  }
  return result;
}

/** Finds the request number in a subject like "Order question [#128]". */
export function extractThreadNumber(subject: string | null | undefined): number | null {
  const match = normalizeSubject(subject).match(/\[#(\d{1,9})\]/);
  return match ? Number(match[1]) : null;
}

/** Extracts message ids ("<id@host>") from In-Reply-To / References header values. */
export function parseReferences(...values: Array<string | null | undefined>): string[] {
  const ids = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const bracketed = value.match(/<[^<>\s]+>/g);
    const tokens = bracketed ?? value.split(/\s+/).filter(Boolean).map((id) => `<${id}>`);
    for (const token of tokens) ids.add(token.trim());
  }
  return [...ids];
}

export type ThreadRef = { id: string; number: number; status: ThreadStatus; customerId: string };

export type ThreadLookups = {
  /** Thread that contains a message with one of these email Message-IDs. */
  byEmailMessageIds(ids: string[]): Promise<ThreadRef | null>;
  /** Thread by its public number. */
  byNumber(number: number): Promise<ThreadRef | null>;
  /** Most recent thread of a Telegram chat. */
  latestTelegramThread(chatId: number): Promise<ThreadRef | null>;
};

export type ThreadInput = {
  channel: Channel;
  /** The sender, already identified by email or Telegram chat. */
  customerId: string;
  subject?: string | null;
  emailHeaders?: EmailHeaders;
  telegramChatId?: number | null;
};

const CLOSED_STATUSES: ThreadStatus[] = ["resolved", "spam"];

/**
 * Decides which existing thread a new inbound message belongs to (SPEC 4.2).
 * Returns null when a new thread must be created.
 * A message is only attached to a thread of the same customer, so nobody can
 * write into someone else's conversation by guessing a request number.
 */
export async function resolveThread(
  input: ThreadInput,
  lookups: ThreadLookups,
): Promise<ThreadRef | null> {
  const ownThread = (ref: ThreadRef | null) => (ref && ref.customerId === input.customerId ? ref : null);

  switch (input.channel) {
    case "web":
      return null;

    case "email": {
      const ids = parseReferences(input.emailHeaders?.inReplyTo, input.emailHeaders?.references);
      if (ids.length > 0) {
        const byHeaders = ownThread(await lookups.byEmailMessageIds(ids));
        if (byHeaders) return byHeaders;
      }
      const number = extractThreadNumber(input.subject);
      if (number !== null) {
        return ownThread(await lookups.byNumber(number));
      }
      return null;
    }

    case "telegram": {
      if (input.telegramChatId == null) return null;
      const latest = ownThread(await lookups.latestTelegramThread(input.telegramChatId));
      return latest && !CLOSED_STATUSES.includes(latest.status) ? latest : null;
    }
  }
}
