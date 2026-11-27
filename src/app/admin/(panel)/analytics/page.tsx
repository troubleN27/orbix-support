import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { EmptyState, PageHeader } from "@/components/panel/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.analytics");
  return { title: t("title") };
}

export default async function AnalyticsPage() {
  const t = await getTranslations("pages.analytics");
  return (
    <>
      <PageHeader title={t("title")} description={t("description")} />
      <EmptyState>{t("empty")}</EmptyState>
    </>
  );
}
