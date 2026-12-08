import { ArrowLeft, Paperclip } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ChannelIcon, SentimentLabel, StatusBadge, UrgencyBadge } from "@/components/panel/badges";
import { getThread, type ThreadDetails } from "@/lib/panel/thread";
import { cn } from "@/lib/utils";

import { MarkOpened } from "./mark-opened";
import { ReplyEditor } from "./reply-editor";
import { RetryAnalysisButton, SheetSyncError, ThreadControls } from "./thread-controls";

type Props = PageProps<"/admin/inbox/[id]">;

async function load(params: Props["params"]) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const details = await getThread(id);
  if (!details) notFound();
  return details;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const t = await getTranslations("panel.thread");
  if (!z.uuid().safeParse(id).success) return { title: t("back") };
  const details = await getThread(id);
  return { title: details ? t("title", { number: details.thread.number }) : t("back") };
}

export default async function ThreadPage({ params }: Props) {
  const details = await load(params);
  const { thread, customer } = details;
  const [t, tLabels, format, locale] = await Promise.all([
    getTranslations("panel.thread"),
    getTranslations("labels"),
    getFormatter(),
    getLocale(),
  ]);
  const dateTime = (value: Date | string) =>
    format.dateTime(new Date(value), { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="flex flex-col gap-5">
      {thread.status === "new" ? <MarkOpened threadId={thread.id} /> : null}

      <div>
        <Link
          href="/admin/inbox"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {t("back")}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ChannelIcon channel={thread.channel} />
          <h1 className="text-2xl font-semibold">{t("title", { number: thread.number })}</h1>
          <StatusBadge status={thread.status} />
          <UrgencyBadge urgency={thread.urgency} />
        </div>
        {thread.subject ? <p className="mt-1 text-sm text-muted-foreground">{thread.subject}</p> : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Conversation and reply */}
        <div className="flex min-w-0 flex-col gap-5">
          <section aria-labelledby="conversation-title" className="rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
            <h2 id="conversation-title" className="border-b px-5 py-3 text-[11.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
              {t("conversation")}
            </h2>
            <ol className="flex flex-col gap-3 p-5">
              {details.conversation.map((message) => {
                const inbound = message.direction === "in";
                return (
                  <li key={message.id} className={cn("flex", inbound ? "justify-start" : "justify-end")}>
                    <div
                      className={cn(
                        "max-w-[92%] rounded-2xl px-3.5 py-2.5 sm:max-w-[80%]",
                        inbound
                          ? "rounded-tl-sm bg-elevated ring-1 ring-border"
                          : "rounded-tr-sm bg-linear-to-b from-primary/28 to-primary/18 ring-1 ring-glow/30",
                      )}
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {inbound ? customer.name || t("customer") : t("support")}
                        </span>
                        <ChannelIcon channel={message.channel} />
                        <time dateTime={new Date(message.createdAt).toISOString()}>{dateTime(message.createdAt)}</time>
                        {message.isAutoAck ? <span className="rounded-md bg-highlight px-1.5 text-ice/90">{t("autoAck")}</span> : null}
                        {message.simulated ? (
                          <span className="rounded-md bg-amber-400/12 px-1.5 text-amber-300 ring-1 ring-amber-400/30 ring-inset">{t("simulated")}</span>
                        ) : null}
                      </div>
                      {/* Plain text only: HTML from emails is never rendered. */}
                      <p className="text-sm break-words whitespace-pre-wrap">{message.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
            {thread.hasAttachments ? (
              <p className="flex items-center gap-1.5 border-t px-4 py-2 text-xs text-muted-foreground">
                <Paperclip aria-hidden className="size-3.5" />
                {t("attachmentNote")}
              </p>
            ) : null}
          </section>

          <ReplyEditor
            key={details.draft}
            threadId={thread.id}
            draft={details.draft}
            channelLabel={tLabels(`channel.${thread.channel}`)}
            isSpam={thread.status === "spam"}
          />
        </div>

        {/* Side panel */}
        <aside className="flex min-w-0 flex-col gap-5">
          {thread.sheetSyncError ? <SheetSyncError threadId={thread.id} code={thread.sheetSyncError} /> : null}
          <ThreadControls
            threadId={thread.id}
            status={thread.status}
            category={thread.category}
            urgency={thread.urgency}
          />
          <AnalysisCard details={details} locale={locale} />
          <OrderCard details={details} />
          <CustomerCard details={details} />
        </aside>
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
      <h2 className="border-b px-5 py-3 text-[11.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{title}</h2>
      <div className="px-5 py-4 text-sm">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-2 py-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

async function AnalysisCard({ details, locale }: { details: ThreadDetails; locale: string }) {
  const t = await getTranslations("panel.thread.analysis");
  const tLabels = await getTranslations("labels");
  const { analysis, latestAnalysis, thread } = details;
  const latestStatus = latestAnalysis?.status ?? null;

  return (
    <Card title={t("title")}>
      {latestStatus === "pending" ? <p className="mb-2 text-muted-foreground">{t("pending")}</p> : null}
      {latestStatus === "failed" ? (
        <div className="mb-3 rounded-lg bg-destructive/10 p-2.5 text-destructive ring-1 ring-destructive/30 ring-inset">
          <p>{t("failed")}</p>
          <RetryAnalysisButton threadId={thread.id} className="mt-2" />
        </div>
      ) : null}
      {analysis ? (
        <dl>
          <Row label={t("category")}>
            {thread.category ? tLabels(`category.${thread.category}` as "category.other") : "—"}
            {thread.categoryManual ? <span className="ml-1 text-xs text-muted-foreground">({t("manual")})</span> : null}
          </Row>
          <Row label={t("urgency")}>
            <UrgencyBadge urgency={thread.urgency} />
            {thread.urgencyManual ? <span className="ml-1 text-xs text-muted-foreground">({t("manual")})</span> : null}
            <p className="mt-1 text-xs text-muted-foreground">
              {locale === "ru" ? analysis.urgencyReasonRu : analysis.urgencyReasonEn}
            </p>
          </Row>
          <Row label={t("sentiment")}>
            <SentimentLabel sentiment={thread.sentiment} />
          </Row>
          <Row label={t("summary")}>{locale === "ru" ? analysis.summaryRu : analysis.summaryEn}</Row>
          {analysis.rating ? <p className="py-1 text-muted-foreground">{t("rating", { rating: analysis.rating })}</p> : null}
          {analysis.isSpam ? <p className="py-1 font-medium text-muted-foreground">{t("spam")}</p> : null}
        </dl>
      ) : latestStatus !== "pending" && latestStatus !== "failed" ? (
        <p className="text-muted-foreground">{t("none")}</p>
      ) : null}
      {analysis && latestStatus === "done" ? <RetryAnalysisButton threadId={thread.id} variant="ghost" className="mt-2 -ml-2" /> : null}
    </Card>
  );
}

async function OrderCard({ details }: { details: ThreadDetails }) {
  const { thread, order, orderOwnerVerified } = details;
  if (!thread.orderNumber) return null;
  const t = await getTranslations("panel.thread.order");
  const tLabels = await getTranslations("labels.orderStatus");
  const format = await getFormatter();
  const date = (value: Date | string | null) =>
    value ? format.dateTime(new Date(value), { dateStyle: "medium" }) : "—";

  if (!order) {
    return (
      <Card title={t("title", { number: thread.orderNumber })}>
        <p className="text-muted-foreground">{t("notFound", { number: thread.orderNumber })}</p>
      </Card>
    );
  }

  return (
    <Card title={t("title", { number: order.number })}>
      {!orderOwnerVerified ? (
        <p className="mb-3 rounded-lg bg-amber-400/10 p-2.5 text-xs text-amber-300 ring-1 ring-amber-400/30 ring-inset">{t("unverified")}</p>
      ) : null}
      <dl>
        <Row label={t("status")}>{tLabels(order.status)}</Row>
        <Row label={t("items")}>
          <ul>
            {order.items.map((item) => (
              <li key={item.name}>
                {item.name} × {item.qty}
              </li>
            ))}
          </ul>
        </Row>
        <Row label={t("total")}>{format.number(Number(order.total), { style: "currency", currency: order.currency })}</Row>
        <Row label={t("carrier")}>{order.carrier ?? "—"}</Row>
        <Row label={t("tracking")}>
          <span className="font-mono text-xs text-ice">{order.trackingNumber ?? "—"}</span>
        </Row>
        <Row label={t("placed")}>{date(order.createdAt)}</Row>
        <Row label={t("estimated")}>{date(order.estimatedDelivery)}</Row>
        {order.deliveredAt ? <Row label={t("delivered")}>{date(order.deliveredAt)}</Row> : null}
      </dl>
    </Card>
  );
}

async function CustomerCard({ details }: { details: ThreadDetails }) {
  const t = await getTranslations("panel.thread.customerCard");
  const tCommon = await getTranslations("labels.language");
  const { customer } = details;
  return (
    <Card title={t("title")}>
      <p className="font-medium">{customer.name || "—"}</p>
      <dl className="mt-1">
        {customer.email ? <Row label={t("email")}>{customer.email}</Row> : null}
        {customer.telegramChatId ? (
          <Row label={t("telegram")}>{customer.telegramUsername ? `@${customer.telegramUsername}` : customer.telegramChatId}</Row>
        ) : null}
        {customer.language ? <Row label={t("language")}>{tCommon(customer.language)}</Row> : null}
      </dl>
      <Link href={`/admin/customers/${customer.id}`} className="mt-2 inline-block text-sm text-glow hover:underline">
        {t("open")}
      </Link>
    </Card>
  );
}
