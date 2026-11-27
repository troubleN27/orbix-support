import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";

import { EmptyState, PageHeader } from "@/components/panel/page-header";
import { getAnalytics, parsePeriod, PERIODS } from "@/lib/panel/analytics";
import { cn } from "@/lib/utils";

import { ChannelVolumeChart, ComplaintsList, SentimentChart, TopicsChart } from "./charts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.analytics");
  return { title: t("title") };
}

export default async function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  const period = parsePeriod((await searchParams).period);
  const [t, tPage, format, data] = await Promise.all([
    getTranslations("panel.analytics"),
    getTranslations("pages.analytics"),
    getFormatter(),
    getAnalytics(period),
  ]);

  const percent = (value: number | null) =>
    value == null ? "—" : format.number(value, { style: "percent", maximumFractionDigits: 0 });
  const duration = (minutes: number | null) => {
    if (minutes == null) return "—";
    return minutes >= 60
      ? t("hours", { value: format.number(minutes / 60, { maximumFractionDigits: 1 }) })
      : t("minutes", { value: Math.max(1, Math.round(minutes)) });
  };

  const kpis = [
    { label: t("kpi.total"), value: format.number(data.total), hint: t("kpi.totalHint", { spam: data.spam }) },
    { label: t("kpi.negative"), value: percent(data.negativeShare) },
    {
      label: t("kpi.firstResponse"),
      value: duration(data.avgFirstResponseMinutes),
      hint: data.responded ? t("kpi.firstResponseHint", { count: data.responded }) : t("kpi.noResponses"),
    },
    { label: t("kpi.resolved"), value: percent(data.resolvedShare) },
    {
      label: t("kpi.aiQuality"),
      value: percent(data.aiShare),
      hint: data.aiReplies ? t("kpi.aiQualityHint", { used: data.aiUsedAsIs, total: data.aiReplies }) : t("kpi.noReplies"),
    },
  ];

  return (
    <>
      <PageHeader title={tPage("title")} description={tPage("description")} />

      <nav aria-label={t("period")} className="mb-5 inline-flex rounded-md border bg-card p-0.5 text-sm">
        {PERIODS.map((value) => (
          <Link
            key={value}
            href={value === 30 ? "/admin/analytics" : `/admin/analytics?period=${value}`}
            aria-current={value === period ? "page" : undefined}
            className={cn(
              "rounded px-3 py-1 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
              value === period ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`periods.${value}`)}
          </Link>
        ))}
      </nav>

      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="rounded-lg border bg-card px-4 py-3">
            <dt className="text-xs text-muted-foreground">{kpi.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{kpi.value}</dd>
            {kpi.hint ? <dd className="mt-0.5 text-xs text-muted-foreground">{kpi.hint}</dd> : null}
          </div>
        ))}
      </dl>

      {data.total === 0 ? (
        <div className="mt-5">
          <EmptyState>{t("empty")}</EmptyState>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 xl:grid-cols-2">
          <ChannelVolumeChart data={data.byDay} />
          <TopicsChart data={data.topics} />
          <SentimentChart data={data.sentiment} />
          <ComplaintsList data={data.complaintProducts} />
        </div>
      )}
    </>
  );
}
