"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import type { ChannelDay, SentimentDay } from "@/lib/panel/analytics";

// Categorical slots 1–3 of the validated palette (fixed order: web, email, telegram).
const CHANNEL_COLORS = { web: "#2a78d6", email: "#eb6834", telegram: "#1baf7a" } as const;
// Single-series charts use the brand blue.
const PRIMARY = "#2563eb";

const axis = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: "#64748b" } } as const;

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card">
      <div className="border-b px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function useDayLabel() {
  const format = useFormatter();
  return (day: string) => format.dateTime(new Date(`${day}T12:00:00Z`), { day: "numeric", month: "short" });
}

export function ChannelVolumeChart({ data }: { data: ChannelDay[] }) {
  const t = useTranslations("panel.analytics.charts");
  const tChannel = useTranslations("labels.channel");
  const dayLabel = useDayLabel();
  const totals = {
    web: data.reduce((sum, d) => sum + d.web, 0),
    email: data.reduce((sum, d) => sum + d.email, 0),
    telegram: data.reduce((sum, d) => sum + d.telegram, 0),
  };
  // Legend names carry the totals, so the lighter channel color is never the only label.
  const config = {
    web: { label: `${tChannel("web")} · ${totals.web}`, color: CHANNEL_COLORS.web },
    email: { label: `${tChannel("email")} · ${totals.email}`, color: CHANNEL_COLORS.email },
    telegram: { label: `${tChannel("telegram")} · ${totals.telegram}`, color: CHANNEL_COLORS.telegram },
  } satisfies ChartConfig;
  const channels = (["web", "email", "telegram"] as const).filter((c) => totals[c] > 0);

  return (
    <Card title={t("volume")} hint={t("volumeHint")}>
      <ChartContainer config={config} className="aspect-auto h-64 w-full">
        <BarChart data={data} margin={{ left: -16, right: 4, top: 4 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="day" {...axis} tickFormatter={dayLabel} minTickGap={16} />
          <YAxis {...axis} allowDecimals={false} width={40} />
          <ChartTooltip cursor={{ fill: "#f1f5f9" }} content={<ChartTooltipContent labelFormatter={(value) => dayLabel(String(value))} />} />
          <ChartLegend content={<ChartLegendContent />} />
          {channels.map((channel, index) => (
            <Bar
              key={channel}
              dataKey={channel}
              stackId="channels"
              fill={`var(--color-${channel})`}
              stroke="#ffffff"
              strokeWidth={1}
              maxBarSize={28}
              isAnimationActive={false}
              radius={index === channels.length - 1 ? [4, 4, 0, 0] : 0}
            />
          ))}
        </BarChart>
      </ChartContainer>
    </Card>
  );
}

export function TopicsChart({ data }: { data: Array<{ category: string; count: number }> }) {
  const t = useTranslations("panel.analytics.charts");
  const tCategory = useTranslations("labels.category");
  const rows = data.map((d) => ({ ...d, label: tCategory(d.category as "other") }));
  const config = { count: { label: t("count"), color: PRIMARY } } satisfies ChartConfig;

  return (
    <Card title={t("topics")}>
      <ChartContainer config={config} className="aspect-auto w-full" style={{ height: Math.max(160, rows.length * 34 + 16) }}>
        <BarChart data={rows} layout="vertical" margin={{ left: 0, right: 32, top: 0, bottom: 0 }}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="label" {...axis} width={170} tick={{ fontSize: 12, fill: "#334155" }} />
          <ChartTooltip cursor={{ fill: "#f1f5f9" }} content={<ChartTooltipContent hideIndicator />} />
          <Bar
            dataKey="count"
            fill="var(--color-count)"
            radius={[0, 4, 4, 0]}
            maxBarSize={20}
            isAnimationActive={false}
            label={{ position: "right", fontSize: 11, fill: "#334155" }}
          />
        </BarChart>
      </ChartContainer>
    </Card>
  );
}

export function SentimentChart({ data }: { data: SentimentDay[] }) {
  const t = useTranslations("panel.analytics.charts");
  const format = useFormatter();
  const dayLabel = useDayLabel();
  const percent = (value: number) => format.number(value, { style: "percent", maximumFractionDigits: 0 });
  const config = { share: { label: t("negativeShare"), color: PRIMARY } } satisfies ChartConfig;

  return (
    <Card title={t("sentiment")} hint={t("sentimentHint")}>
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <LineChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="day" {...axis} tickFormatter={dayLabel} minTickGap={16} />
          <YAxis {...axis} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={percent} width={56} />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelFormatter={(value) => dayLabel(String(value))}
                formatter={(value, _name, item) => (
                  <span className="tabular-nums">
                    {percent(Number(value))} ({(item.payload as SentimentDay).negative}/{(item.payload as SentimentDay).total})
                  </span>
                )}
              />
            }
          />
          <Line
            dataKey="share"
            type="monotone"
            stroke="var(--color-share)"
            strokeWidth={2}
            connectNulls
            isAnimationActive={false}
            dot={{ r: 3, fill: "var(--color-share)", stroke: "#ffffff", strokeWidth: 2 }}
            activeDot={{ r: 5 }}
          />
        </LineChart>
      </ChartContainer>
    </Card>
  );
}

export function ComplaintsList({ data }: { data: Array<{ product: string | null; count: number }> }) {
  const t = useTranslations("panel.analytics");
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <Card title={t("charts.complaints")} hint={t("charts.complaintsHint")}>
      {data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("emptyComplaints")}</p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {data.map((item, index) => (
            <li key={item.product ?? "none"} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">
                  <span className="mr-2 text-muted-foreground tabular-nums">{index + 1}.</span>
                  {item.product ?? t("charts.noProduct")}
                </span>
                <span className="shrink-0 font-medium tabular-nums">{item.count}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-muted">
                <div className="h-1.5 rounded-full bg-primary" style={{ width: `${(item.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
