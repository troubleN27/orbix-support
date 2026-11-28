"use client";

import { RefreshCw, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/** Error boundary for panel pages: a plain explanation and a retry, no technical details. */
export default function PanelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("common.errorPage");

  useEffect(() => {
    console.error(error.digest ? `Panel error ${error.digest}` : error.message);
  }, [error]);

  return (
    <div role="alert" className="mx-auto mt-10 max-w-md rounded-[14px] border bg-card p-8 text-center">
      <TriangleAlert aria-hidden className="mx-auto size-8 text-amber-400" />
      <h1 className="mt-4 text-xl font-semibold">{t("title")}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{t("description")}</p>
      <Button className="mt-5" onClick={reset}>
        <RefreshCw aria-hidden />
        {t("retry")}
      </Button>
    </div>
  );
}
