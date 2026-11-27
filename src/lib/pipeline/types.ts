export type Channel = "web" | "email" | "telegram";
export type Language = "ru" | "en";

export type EmailHeaders = {
  messageId?: string | null;
  inReplyTo?: string | null;
  references?: string | null;
};

/** A message from any channel, normalized before it enters the pipeline (SPEC 4.1). */
export type InboundMessage = {
  channel: Channel;
  externalId: string;
  customer: {
    name?: string | null;
    email?: string | null;
    telegramChatId?: number | null;
    telegramUsername?: string | null;
    language?: Language | null;
  };
  subject?: string | null;
  body: string;
  emailHeaders?: EmailHeaders;
  hasAttachments?: boolean;
  orderNumberHint?: string | null;
};

export type ThreadStatus = "new" | "in_progress" | "waiting" | "resolved" | "spam";
