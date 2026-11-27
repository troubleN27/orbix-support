import { Globe, Mail, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

const pill = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset";

const URGENCY_STYLES: Record<string, string> = {
  critical: "bg-red-50 text-red-700 ring-red-200",
  high: "bg-orange-50 text-orange-700 ring-orange-200",
  normal: "bg-blue-50 text-blue-700 ring-blue-200",
  low: "bg-slate-50 text-slate-600 ring-slate-200",
};

const URGENCY_DOTS: Record<string, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  normal: "bg-blue-500",
  low: "bg-slate-400",
};

export function UrgencyBadge({ urgency, className }: { urgency: string | null; className?: string }) {
  const t = useTranslations("labels.urgency");
  if (!urgency) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={cn(pill, URGENCY_STYLES[urgency] ?? URGENCY_STYLES.low, className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", URGENCY_DOTS[urgency])} />
      {t(urgency as "low")}
    </span>
  );
}

const SENTIMENT_STYLES: Record<string, string> = {
  positive: "text-emerald-700",
  neutral: "text-slate-600",
  negative: "text-red-700",
};

export function SentimentLabel({ sentiment }: { sentiment: string | null }) {
  const t = useTranslations("labels.sentiment");
  if (!sentiment) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={cn("text-xs font-medium whitespace-nowrap", SENTIMENT_STYLES[sentiment])}>
      {t(sentiment as "neutral")}
    </span>
  );
}

const STATUS_STYLES: Record<string, string> = {
  new: "bg-primary/10 text-primary ring-primary/20",
  in_progress: "bg-amber-50 text-amber-800 ring-amber-200",
  waiting: "bg-violet-50 text-violet-700 ring-violet-200",
  resolved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  spam: "bg-slate-100 text-slate-500 ring-slate-200",
};

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("labels.threadStatus");
  return <span className={cn(pill, STATUS_STYLES[status])}>{t(status as "new")}</span>;
}

const CHANNEL_ICONS = { web: Globe, email: Mail, telegram: MessageCircle } as const;

export function ChannelIcon({ channel, className }: { channel: keyof typeof CHANNEL_ICONS; className?: string }) {
  const t = useTranslations("labels.channel");
  const Icon = CHANNEL_ICONS[channel];
  return (
    <span title={t(channel)} className={cn("inline-flex text-muted-foreground", className)}>
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{t(channel)}</span>
    </span>
  );
}
