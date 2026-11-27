import { z } from "zod";

import { locales } from "@/i18n/config";

export const SUPPORT_TOPICS = ["order", "return", "product", "payment", "other"] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export type SupportErrorMessages = {
  name: string;
  email: string;
  orderNumber: string;
  topic: string;
  messageShort: string;
  messageLong: string;
  consent: string;
};

const ORDER_NUMBER = /^OB-\d{6}$/i;

/** Support form schema, shared by the page (with translated messages) and the API. */
export function createSupportSchema(errors?: Partial<SupportErrorMessages>) {
  return z.object({
    name: z.string().trim().min(1, errors?.name).max(100, errors?.name),
    email: z.email(errors?.email).trim().max(254, errors?.email),
    orderNumber: z
      .string()
      .trim()
      .refine((value) => value === "" || ORDER_NUMBER.test(value), errors?.orderNumber)
      .optional(),
    topic: z.enum(SUPPORT_TOPICS, errors?.topic),
    message: z.string().trim().min(10, errors?.messageShort).max(5000, errors?.messageLong),
    consent: z.literal(true, errors?.consent),
    /** Honeypot: hidden from people, bots tend to fill it. */
    website: z.string().max(200).optional(),
  });
}

export const supportRequestSchema = createSupportSchema().extend({
  locale: z.enum(locales),
});

export type SupportFormValues = z.input<ReturnType<typeof createSupportSchema>>;
export type SupportRequest = z.output<typeof supportRequestSchema>;
