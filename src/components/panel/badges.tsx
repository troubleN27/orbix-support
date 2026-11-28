import { Check, Globe, Mail, MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

/** Tinted pill on the dark surfaces: colored text and dot, ~12% fill, soft ring. */
const pill =
  "inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-2 text-xs font-medium whitespace-nowrap ring-1 ring-inset";

const TONES = {
  red: { pill: "bg-red-400/12 text-red-400 ring-red-400/30", dot: "bg-red-400" },
  orange: { pill: "bg-orange-400/12 text-orange-400 ring-orange-400/30", dot: "bg-orange-400" },
  amber: { pill: "bg-amber-400/12 text-amber-400 ring-amber-400/30", dot: "bg-amber-400" },
  sky: { pill: "bg-glow/12 text-glow ring-glow/30", dot: "bg-glow" },
  violet: { pill: "bg-violet-400/12 text-violet-400 ring-violet-400/30", dot: "bg-violet-400" },
  emerald: { pill: "bg-emerald-400/12 text-emerald-400 ring-emerald-400/30", dot: "bg-emerald-400" },
  slate: { pill: "bg-slate-400/12 text-slate-400 ring-slate-400/30", dot: "bg-slate-400" },
  spam: { pill: "bg-spam/12 text-spam ring-spam/30", dot: "bg-spam" },
} as const;

type Tone = keyof typeof TONES;

function Pill({
  tone,
  pulse,
  icon,
  className,
  children,
}: {
  tone: Tone;
  pulse?: boolean;
  icon?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn(pill, TONES[tone].pill, className)}>
      {icon ?? (
        <span
          aria-hidden
          className={cn("size-1.5 rounded-full", TONES[tone].dot, pulse && "ring-[3px] ring-current/25")}
        />
      )}
      {children}
    </span>
  );
}

const URGENCY_TONES: Record<string, Tone> = { critical: "red", high: "orange", normal: "sky", low: "slate" };

export function UrgencyBadge({ urgency, className }: { urgency: string | null; className?: string }) {
  const t = useTranslations("labels.urgency");
  if (!urgency) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <Pill tone={URGENCY_TONES[urgency] ?? "slate"} pulse={urgency === "critical"} className={className}>
      {t(urgency as "low")}
    </Pill>
  );
}

const SENTIMENT_TONES: Record<string, Tone> = { positive: "emerald", neutral: "slate", negative: "red" };

export function SentimentLabel({ sentiment }: { sentiment: string | null }) {
  const t = useTranslations("labels.sentiment");
  if (!sentiment) return <span className="text-xs text-muted-foreground">—</span>;
  return <Pill tone={SENTIMENT_TONES[sentiment] ?? "slate"}>{t(sentiment as "neutral")}</Pill>;
}

const STATUS_TONES: Record<string, Tone> = {
  new: "sky",
  in_progress: "amber",
  waiting: "violet",
  resolved: "emerald",
  spam: "spam",
};

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("labels.threadStatus");
  return (
    <Pill
      tone={STATUS_TONES[status] ?? "slate"}
      icon={status === "resolved" ? <Check aria-hidden className="size-3" strokeWidth={3} /> : undefined}
    >
      {t(status as "new")}
    </Pill>
  );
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
