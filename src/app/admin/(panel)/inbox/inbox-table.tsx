"use client";

import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { Paperclip } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ChannelIcon, SentimentLabel, StatusBadge, UrgencyBadge } from "@/components/panel/badges";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { InboxRow } from "@/lib/panel/inbox-query";
import { cn } from "@/lib/utils";

const features = tableFeatures({});
const columnHelper = createColumnHelper<typeof features, InboxRow>();

function Summary({ row, locale }: { row: InboxRow; locale: "ru" | "en" }) {
  const t = useTranslations("panel.inbox");
  if (row.analysisStatus === "pending") return <span className="italic">{t("analysisPending")}</span>;
  const summary = locale === "ru" ? row.summaryRu : row.summaryEn;
  if (summary) return <>{summary}</>;
  if (row.analysisStatus === "failed") return <span className="text-destructive">{t("analysisFailed")}</span>;
  return <>—</>;
}

function CustomerCell({ row }: { row: InboxRow }) {
  const t = useTranslations("panel.inbox");
  const isNew = row.status === "new";
  return (
    <div className="flex min-w-0 items-start gap-2">
      <ChannelIcon channel={row.channel} className="mt-0.5" />
      <div className="min-w-0">
        <div className={cn("flex items-center gap-1.5 truncate", isNew && "font-semibold")}>
          {isNew ? <span aria-label={t("newBadge")} className="size-2 shrink-0 rounded-full bg-glow" /> : null}
          <span className="truncate">{row.customerName || t("noCustomerName")}</span>
        </div>
        <div className="truncate text-xs text-muted-foreground">
          #{row.number}
          {row.customerContact ? ` · ${row.customerContact}` : ""}
        </div>
      </div>
    </div>
  );
}

export function InboxTable({
  rows,
  locale,
  nowIso,
}: {
  rows: InboxRow[];
  locale: "ru" | "en";
  /** Server time of this render, so relative times match between server and browser. */
  nowIso: string;
}) {
  const t = useTranslations("panel.inbox.columns");
  const tInbox = useTranslations("panel.inbox");
  const tCategory = useTranslations("labels.category");
  const format = useFormatter();
  const now = new Date(nowIso);
  const router = useRouter();

  const topic = (row: InboxRow) => (row.category ? tCategory(row.category as "other") : row.subject ?? "—");
  const time = (row: InboxRow) => format.relativeTime(new Date(row.lastMessageAt), now);

  const columns = columnHelper.columns([
    columnHelper.display({
      id: "customer",
      header: () => t("customer"),
      cell: ({ row }) => <CustomerCell row={row.original} />,
    }),
    columnHelper.display({
      id: "topic",
      header: () => t("topic"),
      cell: ({ row }) => <span className="block max-w-36 whitespace-normal">{topic(row.original)}</span>,
    }),
    columnHelper.display({
      id: "summary",
      header: () => t("summary"),
      cell: ({ row }) => (
        <span className="line-clamp-2 text-muted-foreground">
          {row.original.hasAttachments ? (
            <Paperclip aria-label={tInbox("attachment")} className="mr-1 inline size-3.5" />
          ) : null}
          <Summary row={row.original} locale={locale} />
        </span>
      ),
    }),
    columnHelper.display({
      id: "urgency",
      header: () => t("urgency"),
      cell: ({ row }) => <UrgencyBadge urgency={row.original.urgency} />,
    }),
    columnHelper.display({
      id: "sentiment",
      header: () => t("sentiment"),
      cell: ({ row }) => <SentimentLabel sentiment={row.original.sentiment} />,
    }),
    columnHelper.display({
      id: "status",
      header: () => t("status"),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    }),
    columnHelper.display({
      id: "updated",
      header: () => t("updated"),
      cell: ({ row }) => (
        <time dateTime={new Date(row.original.lastMessageAt).toISOString()} className="whitespace-nowrap text-muted-foreground">
          {time(row.original)}
        </time>
      ),
    }),
  ]);

  const table = useTable({ features, columns, data: rows }, (state) => state);
  const href = (row: InboxRow) => `/admin/inbox/${row.id}`;

  return (
    <>
      {/* Desktop: table. Rows are clickable; the customer name is the real link for keyboard users. */}
      <div className="hidden overflow-x-auto rounded-[14px] border bg-card md:block">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="h-10">
                    {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow
                key={row.id}
                onClick={() => router.push(href(row.original))}
                className={cn("cursor-pointer", row.original.status === "new" && "bg-glow/[0.04] [&>td:first-child]:shadow-[inset_2px_0_0_var(--glow)]")}
              >
                {row.getAllCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={cn("py-3 align-top", cell.column.id === "summary" && "max-w-xs min-w-48 whitespace-normal",
                      cell.column.id === "customer" && "max-w-56")}
                  >
                    {cell.column.id === "customer" ? (
                      <Link
                        href={href(row.original)}
                        onClick={(event) => event.stopPropagation()}
                        className="block rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <table.FlexRender cell={cell} />
                      </Link>
                    ) : (
                      <table.FlexRender cell={cell} />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile: compact cards. */}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={href(row)}
              className={cn(
                "block rounded-xl border bg-card p-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                row.status === "new" && "border-glow/40 shadow-[inset_2px_0_0_var(--glow)]",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <CustomerCell row={row} />
                <time className="shrink-0 text-xs text-muted-foreground">{time(row)}</time>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                <Summary row={row} locale={locale} />
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <UrgencyBadge urgency={row.urgency} />
                <StatusBadge status={row.status} />
                <span className="text-xs text-muted-foreground">{topic(row)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
