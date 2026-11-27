import { Mail, MessageCircle, Search } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { z } from "zod";

import { EmptyState, PageHeader } from "@/components/panel/page-header";
import { Pagination } from "@/components/panel/pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PAGE_SIZE } from "@/lib/panel/constants";
import { getCustomers } from "@/lib/panel/thread";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.customers");
  return { title: t("title") };
}

const paramsSchema = z.object({
  q: z.string().trim().max(200).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const raw = await searchParams;
  const { q, page } = paramsSchema.parse({
    q: typeof raw.q === "string" ? raw.q : undefined,
    page: typeof raw.page === "string" ? raw.page : 1,
  });
  const [t, tPage, tLang, format] = await Promise.all([
    getTranslations("panel.customers"),
    getTranslations("pages.customers"),
    getTranslations("common.languages"),
    getFormatter(),
  ]);
  const { rows, total } = await getCustomers(q || undefined, page, PAGE_SIZE);
  const now = new Date();

  return (
    <>
      <PageHeader title={tPage("title")} description={tPage("description")} />
      <form role="search" className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" name="q" defaultValue={q} placeholder={t("search")} aria-label={t("search")} className="pl-8" />
        </div>
        <Button type="submit" variant="secondary">
          <Search aria-hidden />
          <span className="sr-only sm:not-sr-only">{t("search")}</span>
        </Button>
      </form>

      {rows.length === 0 ? (
        <EmptyState>{q ? t("emptyFiltered") : t("empty")}</EmptyState>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader className="bg-sidebar">
                <TableRow>
                  <TableHead className="h-9 text-xs">{t("columns.name")}</TableHead>
                  <TableHead className="h-9 text-xs">{t("columns.contacts")}</TableHead>
                  <TableHead className="hidden h-9 text-xs sm:table-cell">{t("columns.language")}</TableHead>
                  <TableHead className="h-9 text-right text-xs">{t("columns.threads")}</TableHead>
                  <TableHead className="hidden h-9 text-xs md:table-cell">{t("columns.last")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((customer) => (
                  <TableRow key={customer.id}>
                    <TableCell className="py-2">
                      <Link href={`/admin/customers/${customer.id}`} className="font-medium hover:text-primary hover:underline">
                        {customer.name || "—"}
                      </Link>
                    </TableCell>
                    <TableCell className="py-2 text-muted-foreground">
                      <div className="flex flex-col gap-0.5">
                        {customer.email ? (
                          <span className="inline-flex items-center gap-1">
                            <Mail aria-hidden className="size-3.5" />
                            {customer.email}
                          </span>
                        ) : null}
                        {customer.telegramChatId ? (
                          <span className="inline-flex items-center gap-1">
                            <MessageCircle aria-hidden className="size-3.5" />
                            {customer.telegramUsername ? `@${customer.telegramUsername}` : "Telegram"}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="hidden py-2 sm:table-cell">
                      {customer.language ? tLang(customer.language) : "—"}
                    </TableCell>
                    <TableCell className="py-2 text-right tabular-nums">{customer.threadCount}</TableCell>
                    <TableCell className="hidden py-2 text-muted-foreground md:table-cell">
                      {customer.lastAt ? format.relativeTime(new Date(customer.lastAt), now) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={page} total={total} pageSize={PAGE_SIZE} />
        </>
      )}
    </>
  );
}
