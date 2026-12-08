"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, RefreshCw, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { Controller, useForm, type Path } from "react-hook-form";
import { toast } from "sonner";

import { GuestGate, useIsGuest } from "@/components/panel/guest";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { createSettingsSchema, type SettingsFormValues } from "@/lib/validations/settings";

import { saveSettings, syncPendingThreads, testSheetsConnection } from "./actions";

type FieldKey = Path<SettingsFormValues>;

export function SettingsForm({
  initial,
  serviceAccountEmail,
  syncErrors,
}: {
  initial: SettingsFormValues;
  serviceAccountEmail: string | null;
  syncErrors: number;
}) {
  const t = useTranslations("panel.settings");
  const guest = useIsGuest();
  const tSheetErrors = useTranslations("panel.sheetErrors");
  const tErrors = useTranslations("panel.errors");
  const tLanguages = useTranslations("labels.language");
  const [saving, startSaving] = useTransition();
  const [checking, startChecking] = useTransition();
  const [syncing, setSyncing] = useState(false);

  const schema = useMemo(
    () =>
      createSettingsSchema({
        required: t("errors.required"),
        tooLong: t("errors.tooLong"),
        hours: t("errors.hours"),
        placeholders: t("errors.placeholders", { number: "{number}" }),
        spreadsheet: t("errors.spreadsheet"),
      }),
    [t],
  );

  const form = useForm<SettingsFormValues>({ resolver: zodResolver(schema), defaultValues: initial });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit((values) =>
    startSaving(async () => {
      const result = await saveSettings(values);
      if (result.ok) {
        toast.success(t("saved"));
        form.reset(values);
      } else {
        toast.error(tErrors(result.error));
      }
    }),
  );

  function check() {
    const { sheetsSpreadsheetId, sheetsLanguage } = form.getValues();
    startChecking(async () => {
      const result = await testSheetsConnection({ spreadsheet: sheetsSpreadsheetId, language: sheetsLanguage });
      if (result.ok) toast.success(t("checkOk", { title: result.title }));
      else if (result.error === "unauthorized" || result.error === "invalid") toast.error(tErrors(result.error));
      else toast.error(tSheetErrors(result.error));
    });
  }

  async function syncAll() {
    setSyncing(true);
    let afterNumber = 0;
    let synced = 0;
    let failed = 0;
    try {
      for (;;) {
        const result = await syncPendingThreads({ afterNumber });
        if (!result.ok) {
          toast.error(tErrors(result.error));
          return;
        }
        synced += result.synced;
        failed += result.failed;
        afterNumber = result.lastNumber;
        if (result.error && result.error !== "failed") toast.error(tSheetErrors(result.error));
        if (result.done) break;
      }
      toast.success(t("syncAllDone", { synced, failed }));
    } finally {
      setSyncing(false);
    }
  }

  const text = (name: FieldKey, options: { multiline?: boolean; rows?: number; hint?: string } = {}) => {
    const error = errors[name as keyof typeof errors];
    const id = `settings-${name}`;
    return (
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={id}>{t(`fields.${name}` as "fields.storeName")}</FieldLabel>
        {options.multiline ? (
          <Textarea
            id={id}
            rows={options.rows ?? 4}
            aria-invalid={Boolean(error)}
            defaultValue={String(initial[name as keyof SettingsFormValues] ?? "")}
            {...form.register(name)}
          />
        ) : (
          <Input
            id={id}
            aria-invalid={Boolean(error)}
            defaultValue={String(initial[name as keyof SettingsFormValues] ?? "")}
            {...form.register(name)}
          />
        )}
        {options.hint && !error ? <FieldDescription>{options.hint}</FieldDescription> : null}
        <FieldError errors={[error as { message?: string } | undefined]} />
      </Field>
    );
  };

  const select = (name: FieldKey, values: readonly string[], labelFor: (value: string) => string) => (
    <Field>
      <FieldLabel htmlFor={`settings-${name}`}>{t(`fields.${name}` as "fields.tone")}</FieldLabel>
      <Controller
        control={form.control}
        name={name}
        render={({ field }) => (
          <Select value={String(field.value)} onValueChange={field.onChange}>
            <SelectTrigger id={`settings-${name}`} className="w-full sm:max-w-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {values.map((value) => (
                <SelectItem key={value} value={value}>
                  {labelFor(value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    </Field>
  );

  const toggle = (name: FieldKey) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <label className="flex items-center gap-3 text-sm font-medium">
          <Switch checked={Boolean(field.value)} onCheckedChange={field.onChange} />
          {t(`fields.${name}` as "fields.autoAckEnabled")}
        </label>
      )}
    />
  );

  const languageLabel = (value: string) => tLanguages(value as "ru" | "en");

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-3xl flex-col gap-5 pb-24">
      {/* In guest mode the settings are read-only. */}
      <fieldset disabled={guest} className="contents">
      <Section title={t("sections.store")} hint={t("sections.storeHint")}>
        {text("storeName")}
        <div className="grid gap-4 sm:grid-cols-2">
          {text("signatureRu", { multiline: true, rows: 3 })}
          {text("signatureEn", { multiline: true, rows: 3 })}
        </div>
      </Section>

      <Section title={t("sections.policies")} hint={t("sections.policiesHint")}>
        {text("policyDelivery", { multiline: true, rows: 5 })}
        {text("policyPayment", { multiline: true, rows: 4 })}
        {text("policyReturns", { multiline: true, rows: 5 })}
        {text("policyWarranty", { multiline: true, rows: 4 })}
      </Section>

      <Section title={t("sections.replies")} hint={t("sections.repliesHint")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {select("tone", ["friendly", "neutral", "formal"], (value) => t(`fields.tones.${value}` as "fields.tones.friendly"))}
          {text("responseTimeHours")}
        </div>
        {toggle("autoAckEnabled")}
        <div className="grid gap-4 sm:grid-cols-2">
          {text("autoAckRu", { multiline: true, rows: 3, hint: t("fields.autoAckHint", { number: "{number}", hours: "{hours}" }) })}
          {text("autoAckEn", { multiline: true, rows: 3 })}
        </div>
      </Section>

      <Section title={t("sections.notifications")} hint={t("sections.notificationsHint")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {select("notifyMinUrgency", ["low", "normal", "high", "critical"], (value) =>
            t(`fields.notifyLevels.${value}` as "fields.notifyLevels.low"),
          )}
          {select("notifyLanguage", ["ru", "en"], languageLabel)}
        </div>
        {toggle("notifyNegativeReviews")}
      </Section>

      <Section title={t("sections.sheets")} hint={t("sections.sheetsHint")}>
        {toggle("sheetsEnabled")}
        {text("sheetsSpreadsheetId", {
          hint: serviceAccountEmail
            ? t("fields.sheetsSpreadsheetHint", { email: serviceAccountEmail })
            : t("fields.sheetsNoAccount"),
        })}
        {select("sheetsLanguage", ["ru", "en"], languageLabel)}
        {syncErrors > 0 ? (
          <p role="status" className="text-sm text-amber-400">
            {t("syncErrors", { count: syncErrors })}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <GuestGate>
            <Button type="button" variant="outline" size="sm" onClick={check} disabled={checking}>
              <CheckCircle2 aria-hidden />
              {checking ? t("checking") : t("check")}
            </Button>
          </GuestGate>
          <GuestGate>
            <Button type="button" variant="outline" size="sm" onClick={syncAll} disabled={syncing || isDirty}>
              {syncing ? <RefreshCw aria-hidden className="animate-spin" /> : <Upload aria-hidden />}
              {syncing ? t("syncingAll") : t("syncAll")}
            </Button>
          </GuestGate>
        </div>
      </Section>

      {/* Sticky save bar */}
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t bg-background/80 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        {isDirty ? <span className="text-sm text-muted-foreground">{t("unsaved")}</span> : null}
        <GuestGate>
          <Button type="submit" disabled={saving || !isDirty}>
            {saving ? t("saving") : t("save")}
          </Button>
        </GuestGate>
      </div>
      </fieldset>
    </form>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[14px] border bg-card shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]">
      <div className="border-b px-5 py-4">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      <div className="flex flex-col gap-4 px-5 py-5">{children}</div>
    </section>
  );
}
