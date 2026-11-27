"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CATEGORIES, THREAD_STATUSES, URGENCIES } from "@/lib/panel/constants";
import { cn } from "@/lib/utils";

import { retryAnalysis, updateThread, type ActionResult } from "../actions";

function useActionToast() {
  const tErrors = useTranslations("panel.errors");
  return (result: ActionResult<unknown>, success?: string) => {
    if (result.ok) {
      if (success) toast.success(success);
    } else {
      toast.error(tErrors(result.error));
    }
  };
}

export function ThreadControls(props: {
  threadId: string;
  status: string;
  category: string | null;
  urgency: string | null;
}) {
  const t = useTranslations("panel.thread.manage");
  const tLabels = useTranslations("labels");
  const report = useActionToast();
  const [pending, startTransition] = useTransition();

  const fields = [
    { key: "status", value: props.status, values: THREAD_STATUSES, labels: "threadStatus" },
    { key: "category", value: props.category, values: CATEGORIES, labels: "category" },
    { key: "urgency", value: props.urgency, values: URGENCIES, labels: "urgency" },
  ] as const;

  return (
    <section className={cn("rounded-lg border bg-card", pending && "opacity-70")}>
      <h2 className="border-b px-4 py-2.5 text-sm font-semibold">{t("title")}</h2>
      <div className="flex flex-col gap-2 px-4 py-3">
        {fields.map((field) => (
          <label key={field.key} className="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t(field.key)}</span>
            <Select
              value={field.value ?? undefined}
              disabled={pending}
              onValueChange={(value) =>
                startTransition(async () => {
                  report(await updateThread({ threadId: props.threadId, [field.key]: value }), t("saved"));
                })
              }
            >
              <SelectTrigger size="sm" className="w-full" aria-label={t(field.key)}>
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                {field.values.map((value) => (
                  <SelectItem key={value} value={value}>
                    {tLabels(`${field.labels}.${value}` as "urgency.low")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ))}
      </div>
    </section>
  );
}

export function RetryAnalysisButton({
  threadId,
  className,
  variant = "outline",
}: {
  threadId: string;
  className?: string;
  variant?: "outline" | "ghost";
}) {
  const t = useTranslations("panel.thread.analysis");
  const report = useActionToast();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant={variant}
      className={className}
      disabled={pending}
      onClick={() => startTransition(async () => report(await retryAnalysis({ threadId })))}
    >
      <RefreshCw aria-hidden className={cn(pending && "animate-spin")} />
      {pending ? t("retrying") : t("retry")}
    </Button>
  );
}
