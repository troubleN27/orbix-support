import { z } from "zod";

import { extractSpreadsheetIdLoose } from "./spreadsheet-id";

export type SettingsErrorMessages = {
  required: string;
  tooLong: string;
  hours: string;
  placeholders: string;
  spreadsheet: string;
};

const text = (max: number, messages?: Partial<SettingsErrorMessages>) =>
  z.string().trim().max(max, messages?.tooLong);

/** Store settings form (SPEC 3.1 `settings`), shared by the page and the Server Action. */
export function createSettingsSchema(messages?: Partial<SettingsErrorMessages>) {
  return z
    .object({
      storeName: text(100, messages).min(1, messages?.required),
      signatureRu: text(500, messages),
      signatureEn: text(500, messages),
      policyDelivery: text(4000, messages),
      policyPayment: text(4000, messages),
      policyReturns: text(4000, messages),
      policyWarranty: text(4000, messages),
      tone: z.enum(["friendly", "neutral", "formal"]),
      responseTimeHours: z.coerce
        .number(messages?.hours)
        .int(messages?.hours)
        .min(1, messages?.hours)
        .max(168, messages?.hours),
      autoAckEnabled: z.boolean(),
      autoAckRu: text(1000, messages),
      autoAckEn: text(1000, messages),
      notifyMinUrgency: z.enum(["low", "normal", "high", "critical"]),
      notifyNegativeReviews: z.boolean(),
      notifyLanguage: z.enum(["ru", "en"]),
      sheetsEnabled: z.boolean(),
      sheetsSpreadsheetId: text(300, messages),
      sheetsLanguage: z.enum(["ru", "en"]),
    })
    .superRefine((values, ctx) => {
      if (values.autoAckEnabled) {
        for (const field of ["autoAckRu", "autoAckEn"] as const) {
          if (!values[field].includes("{number}")) {
            ctx.addIssue({ code: "custom", path: [field], message: messages?.placeholders });
          }
        }
      }
      if (values.sheetsSpreadsheetId && !extractSpreadsheetIdLoose(values.sheetsSpreadsheetId)) {
        ctx.addIssue({ code: "custom", path: ["sheetsSpreadsheetId"], message: messages?.spreadsheet });
      }
    });
}

export type SettingsFormValues = z.input<ReturnType<typeof createSettingsSchema>>;
export type SettingsValues = z.output<ReturnType<typeof createSettingsSchema>>;
