"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";

export default function SupportError({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("common.errorPage");
  return (
    <main role="alert" className="flex min-h-svh flex-col items-center justify-center bg-sidebar px-4 text-center">
      <Wordmark className="text-base" />
      <h1 className="mt-8 text-xl font-semibold">{t("supportTitle")}</h1>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{t("supportDescription")}</p>
      <Button className="mt-6" onClick={reset}>
        <RefreshCw aria-hidden />
        {t("retry")}
      </Button>
    </main>
  );
}
