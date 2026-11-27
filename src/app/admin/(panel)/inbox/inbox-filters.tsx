"use client";

import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CATEGORIES, CHANNELS, SENTIMENTS, THREAD_STATUSES, URGENCIES } from "@/lib/panel/constants";
import type { InboxFilters as Filters } from "@/lib/panel/inbox-query";
import { cn } from "@/lib/utils";

const ALL = "all";

type FilterKey = "channel" | "category" | "urgency" | "sentiment" | "status";

const FILTERS: Array<{ key: FilterKey; values: readonly string[]; labels: string }> = [
  { key: "status", values: THREAD_STATUSES, labels: "threadStatus" },
  { key: "urgency", values: URGENCIES, labels: "urgency" },
  { key: "category", values: CATEGORIES, labels: "category" },
  { key: "channel", values: CHANNELS, labels: "channel" },
  { key: "sentiment", values: SENTIMENTS, labels: "sentiment" },
];

export function InboxFilters({ filters }: { filters: Filters }) {
  const t = useTranslations("panel.inbox.filters");
  const tLabels = useTranslations("labels");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(filters.q ?? "");
  const [pending, startTransition] = useTransition();

  function apply(changes: Record<string, string | undefined>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("page");
    const queryString = params.toString();
    startTransition(() => router.push(queryString ? `${pathname}?${queryString}` : pathname));
  }

  const hasFilters = FILTERS.some(({ key }) => filters[key]) || Boolean(filters.q);

  return (
    <div className={cn("flex flex-col gap-2", pending && "opacity-70")}>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply({ q: query.trim() || undefined });
        }}
      >
        <div className="relative flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            className="pl-8"
          />
        </div>
        <Button type="submit" variant="secondary">
          {t("searchButton")}
        </Button>
      </form>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {FILTERS.map(({ key, values, labels }) => (
          <Select
            key={key}
            value={filters[key] ?? ALL}
            onValueChange={(value) => apply({ [key]: value === ALL ? undefined : value })}
          >
            <SelectTrigger size="sm" aria-label={t(key)} className="w-full sm:w-auto sm:min-w-36">
              <span className="text-muted-foreground">{t(key)}:</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("all")}</SelectItem>
              {values.map((value) => (
                <SelectItem key={value} value={value}>
                  {tLabels(`${labels}.${value}` as "urgency.low")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ))}
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setQuery("");
              startTransition(() => router.push(pathname));
            }}
          >
            <X aria-hidden />
            {t("reset")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
