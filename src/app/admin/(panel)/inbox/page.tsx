import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { AutoRefresh } from "@/components/panel/auto-refresh";
import { EmptyState, PageHeader } from "@/components/panel/page-header";
import { Pagination } from "@/components/panel/pagination";
import { PAGE_SIZE } from "@/lib/panel/constants";
import { getInbox, parseInboxFilters } from "@/lib/panel/inbox-query";

import { InboxFilters } from "./inbox-filters";
import { InboxTable } from "./inbox-table";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.inbox");
  return { title: t("title") };
}

export default async function InboxPage({ searchParams }: PageProps<"/admin/inbox">) {
  const filters = parseInboxFilters(await searchParams);
  const [t, tPage, locale] = await Promise.all([
    getTranslations("panel.inbox"),
    getTranslations("pages.inbox"),
    getLocale(),
  ]);
  const { rows, total } = await getInbox(filters);
  const filtered = Boolean(
    filters.channel || filters.category || filters.urgency || filters.sentiment || filters.status || filters.q,
  );

  return (
    <>
      <PageHeader title={tPage("title")} description={tPage("description")} />
      <AutoRefresh intervalMs={30_000} />
      <InboxFilters filters={filters} />
      <p className="mt-4 mb-2 text-sm text-muted-foreground">{t("total", { count: total })}</p>
      {rows.length ? (
        <>
          <InboxTable rows={rows} locale={locale as "ru" | "en"} nowIso={new Date().toISOString()} />
          <Pagination page={filters.page} total={total} pageSize={PAGE_SIZE} />
        </>
      ) : (
        <EmptyState>{filtered ? t("emptyFiltered") : t("empty")}</EmptyState>
      )}
    </>
  );
}
