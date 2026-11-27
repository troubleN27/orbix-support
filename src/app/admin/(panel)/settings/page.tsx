import { count, eq, isNotNull } from "drizzle-orm";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/panel/page-header";
import { db } from "@/db";
import { settings, threads } from "@/db/schema";
import { serviceAccountEmail } from "@/lib/sheets";

import { SettingsForm } from "./settings-form";

// Exporting requests to Google Sheets waits out API limits; give the actions time.
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settings");
  return { title: t("title") };
}

export default async function SettingsPage() {
  const t = await getTranslations("pages.settings");
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  const [{ value: syncErrors }] = await db
    .select({ value: count() })
    .from(threads)
    .where(isNotNull(threads.sheetSyncError));

  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <SettingsForm
        initial={{
          storeName: row?.storeName ?? "",
          signatureRu: row?.signatureRu ?? "",
          signatureEn: row?.signatureEn ?? "",
          policyDelivery: row?.policyDelivery ?? "",
          policyPayment: row?.policyPayment ?? "",
          policyReturns: row?.policyReturns ?? "",
          policyWarranty: row?.policyWarranty ?? "",
          tone: row?.tone ?? "friendly",
          responseTimeHours: row?.responseTimeHours ?? 4,
          autoAckEnabled: row?.autoAckEnabled ?? true,
          autoAckRu: row?.autoAckRu ?? "",
          autoAckEn: row?.autoAckEn ?? "",
          notifyMinUrgency: row?.notifyMinUrgency ?? "high",
          notifyNegativeReviews: row?.notifyNegativeReviews ?? true,
          notifyLanguage: row?.notifyLanguage ?? "ru",
          sheetsEnabled: row?.sheetsEnabled ?? false,
          sheetsSpreadsheetId: row?.sheetsSpreadsheetId
            ? `https://docs.google.com/spreadsheets/d/${row.sheetsSpreadsheetId}/edit`
            : "",
          sheetsLanguage: row?.sheetsLanguage ?? "ru",
        }}
        serviceAccountEmail={serviceAccountEmail()}
        syncErrors={syncErrors}
      />
    </>
  );
}
