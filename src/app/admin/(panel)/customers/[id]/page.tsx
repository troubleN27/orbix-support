import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { ChannelIcon, StatusBadge, UrgencyBadge } from "@/components/panel/badges";
import { EmptyState } from "@/components/panel/page-header";
import { getCustomer } from "@/lib/panel/thread";

type Props = PageProps<"/admin/customers/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const details = z.uuid().safeParse(id).success ? await getCustomer(id) : null;
  return { title: details?.customer.name || details?.customer.email || "—" };
}

export default async function CustomerPage({ params }: Props) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const details = await getCustomer(id);
  if (!details) notFound();
  const { customer } = details;

  const [t, tLabels, tLang, format] = await Promise.all([
    getTranslations("panel.customers.card"),
    getTranslations("labels"),
    getTranslations("labels.language"),
    getFormatter(),
  ]);
  const date = (value: Date | string) => format.dateTime(new Date(value), { dateStyle: "medium" });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link href="/admin/customers" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden className="size-4" />
          {t("back")}
        </Link>
        <h1 className="mt-2 text-xl font-semibold tracking-tight">{customer.name || customer.email || "—"}</h1>
        <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
          {customer.email ? <span>{customer.email}</span> : null}
          {customer.telegramUsername ? <span>@{customer.telegramUsername}</span> : null}
          {customer.language ? <span>{tLang(customer.language)}</span> : null}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="customer-threads" className="rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
          <h2 id="customer-threads" className="border-b px-5 py-3 text-[11.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            {t("threads")} · {details.threads.length}
          </h2>
          {details.threads.length ? (
            <ul className="divide-y">
              {details.threads.map((thread) => (
                <li key={thread.id}>
                  <Link href={`/admin/inbox/${thread.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-highlight/70">
                    <ChannelIcon channel={thread.channel} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        #{thread.number} · {thread.category ? tLabels(`category.${thread.category}` as "category.other") : thread.subject ?? "—"}
                      </p>
                      <p className="text-xs text-muted-foreground">{date(thread.lastMessageAt)}</p>
                    </div>
                    <UrgencyBadge urgency={thread.urgency} />
                    <StatusBadge status={thread.status} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4">
              <EmptyState>{t("noThreads")}</EmptyState>
            </div>
          )}
        </section>

        <section aria-labelledby="customer-orders" className="rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
          <h2 id="customer-orders" className="border-b px-5 py-3 text-[11.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">
            {t("orders")} · {details.orders.length}
          </h2>
          {details.orders.length ? (
            <ul className="divide-y">
              {details.orders.map((order) => (
                <li key={order.number} className="px-4 py-2.5 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{order.number}</span>
                    <span className="tabular-nums">
                      {format.number(Number(order.total), { style: "currency", currency: order.currency })}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tLabels(`orderStatus.${order.status}`)} · {date(order.createdAt)}
                    {!order.ownerVerified ? ` · ${t("notOwner")}` : ""}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {order.items.map((item) => item.name).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="p-4">
              <EmptyState>{t("noOrders")}</EmptyState>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
