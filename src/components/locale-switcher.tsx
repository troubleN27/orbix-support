"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { setPanelLocale } from "@/app/admin/actions";
import { locales, type Locale } from "@/i18n/config";
import { rememberPanelLocale } from "@/lib/panel-locale-cookie";
import { cn } from "@/lib/utils";

/**
 * RU / EN switch for the panel.
 * `persist="user"` saves the choice to the signed-in user's profile;
 * `persist="cookie"` is used on the login page before sign-in.
 */
export function LocaleSwitcher({
  persist,
  className,
}: {
  persist: "user" | "cookie";
  className?: string;
}) {
  const current = useLocale();
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(locale: Locale) {
    if (locale === current || pending) return;
    startTransition(async () => {
      if (persist === "user") {
        const result = await setPanelLocale(locale).catch(() => ({ ok: false }));
        if (!result.ok) {
          toast.error(t("panel.localeError"));
          return;
        }
      } else {
        rememberPanelLocale(locale, { pickedOnLogin: true });
      }
      router.refresh();
    });
  }

  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={cn(
        "inline-flex h-8 items-center rounded-[9px] border bg-background/70 p-0.5 text-xs font-medium",
        pending && "opacity-70",
        className,
      )}
    >
      {locales.map((locale) => {
        const active = locale === current;
        return (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-pressed={active}
            title={t(`common.languages.${locale}`)}
            onClick={() => choose(locale)}
            className={cn(
              "h-full rounded-[7px] px-2.5 uppercase outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-elevated text-ice shadow-[inset_0_0_0_1px_var(--input)]"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {locale}
          </button>
        );
      })}
    </div>
  );
}
