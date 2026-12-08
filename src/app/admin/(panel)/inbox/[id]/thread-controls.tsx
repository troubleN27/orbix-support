"use client";

import { RefreshCw, Sheet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";

import { GuestGate } from "@/components/panel/guest";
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

import { retryAnalysis, retrySheetSync, updateThread, type ActionResult } from "../actions";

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
    <section className={cn("rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]", pending && "opacity-70")}>
      <h2 className="border-b px-5 py-3 text-[11.5px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{t("title")}</h2>
      <div className="flex flex-col gap-2.5 px-5 py-4">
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
    <GuestGate>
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
    </GuestGate>
  );
}

/** Shown when the request could not be written to Google Sheets (SPEC 8). */
export function SheetSyncError({ threadId, code }: { threadId: string; code: string }) {
  const t = useTranslations("panel.sheetErrors");
  const report = useActionToast();
  const [pending, startTransition] = useTransition();
  const known = ["no_credentials", "no_access", "not_found", "invalid_id", "quota", "failed"].includes(code);
  return (
    <section role="alert" className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-300">
      <p className="flex items-center gap-1.5 font-medium">
        <Sheet aria-hidden className="size-4" />
        {t("title")}
      </p>
      <p className="mt-1">{t(known ? (code as "failed") : "failed")}</p>
      <div className="mt-2">
        <GuestGate>
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => startTransition(async () => report(await retrySheetSync({ threadId }), t("synced")))}
          >
            <RefreshCw aria-hidden className={cn(pending && "animate-spin")} />
            {pending ? t("retrying") : t("retry")}
          </Button>
        </GuestGate>
      </div>
    </section>
  );
}
