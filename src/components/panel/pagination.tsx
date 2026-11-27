"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";

export function Pagination({ page, total, pageSize }: { page: number; total: number; pageSize: number }) {
  const t = useTranslations("panel.inbox");
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams(searchParams.toString());
    if (target <= 1) params.delete("page");
    else params.set("page", String(target));
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  return (
    <nav aria-label={t("pageOf", { page, pages })} className="mt-4 flex items-center justify-between gap-2">
      <span className="text-sm text-muted-foreground">{t("pageOf", { page, pages })}</span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" asChild disabled={page <= 1} aria-disabled={page <= 1}>
          {page <= 1 ? (
            <span>
              <ChevronLeft aria-hidden />
              {t("prev")}
            </span>
          ) : (
            <Link href={hrefFor(page - 1)}>
              <ChevronLeft aria-hidden />
              {t("prev")}
            </Link>
          )}
        </Button>
        <Button variant="outline" size="sm" asChild aria-disabled={page >= pages}>
          {page >= pages ? (
            <span>
              {t("next")}
              <ChevronRight aria-hidden />
            </span>
          ) : (
            <Link href={hrefFor(page + 1)}>
              {t("next")}
              <ChevronRight aria-hidden />
            </Link>
          )}
        </Button>
      </div>
    </nav>
  );
}
