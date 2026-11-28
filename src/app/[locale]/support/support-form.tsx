"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Locale } from "@/i18n/config";
import {
  createSupportSchema,
  SUPPORT_TOPICS,
  type SupportFormValues,
} from "@/lib/validations/support";

type Sent = { number: number | null; email: string };

export function SupportForm({ locale }: { locale: Locale }) {
  const t = useTranslations("support");
  const [sent, setSent] = useState<Sent | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const schema = useMemo(
    () =>
      createSupportSchema({
        name: t("form.errors.name"),
        email: t("form.errors.email"),
        orderNumber: t("form.errors.orderNumber"),
        topic: t("form.errors.topic"),
        messageShort: t("form.errors.messageShort"),
        messageLong: t("form.errors.messageLong"),
        consent: t("form.errors.consent"),
      }),
    [t],
  );

  const form = useForm<SupportFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      email: "",
      orderNumber: "",
      topic: undefined,
      message: "",
      consent: false as unknown as true,
      website: "",
    },
  });
  const { errors, isSubmitting } = form.formState;

  // Move focus to the confirmation so screen readers announce it.
  useEffect(() => {
    if (sent) titleRef.current?.focus();
  }, [sent]);

  async function onSubmit(values: SupportFormValues) {
    setFormError(null);
    try {
      const response = await fetch("/api/inbound/web", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, locale }),
      });
      if (response.status === 429) {
        setFormError(t("form.errors.rateLimited"));
        return;
      }
      if (!response.ok) {
        setFormError(t("form.errors.generic"));
        return;
      }
      const data = (await response.json()) as { number: number | null };
      setSent({ number: data.number, email: values.email });
      form.reset();
    } catch {
      setFormError(t("form.errors.generic"));
    }
  }

  if (sent) {
    return (
      <div role="status" className="py-4">
        <div className="flex items-center gap-2.5">
          <h2
            id="support-form-title"
            ref={titleRef}
            tabIndex={-1}
            className="text-xl font-semibold tracking-tight outline-none"
          >
            {sent.number ? t("success.title", { number: sent.number }) : t("success.titleNoNumber")}
          </h2>
          <CircleCheck aria-hidden className="size-6 shrink-0 text-emerald-400" />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{t("success.text", { email: sent.email })}</p>
        <Button variant="outline" className="mt-6" onClick={() => setSent(null)}>
          {t("success.another")}
        </Button>
      </div>
    );
  }

  return (
    <>
      <h2 id="support-form-title" className="text-xl font-semibold tracking-tight">
        {t("form.title")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("form.description")}</p>

      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="mt-5">
        <FieldGroup className="gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.name)}>
              <FieldLabel htmlFor="support-name">{t("form.name")}</FieldLabel>
              <Input
                id="support-name"
                autoComplete="name"
                aria-invalid={Boolean(errors.name)}
                {...form.register("name")}
              />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={Boolean(errors.email)}>
              <FieldLabel htmlFor="support-email">{t("form.email")}</FieldLabel>
              <Input
                id="support-email"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(errors.email)}
                {...form.register("email")}
              />
              <FieldError errors={[errors.email]} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={Boolean(errors.orderNumber)}>
              <FieldLabel htmlFor="support-order">{t("form.orderNumber")}</FieldLabel>
              <Input
                id="support-order"
                placeholder="OB-104582"
                autoCapitalize="characters"
                aria-invalid={Boolean(errors.orderNumber)}
                aria-describedby="support-order-hint"
                {...form.register("orderNumber")}
              />
              {errors.orderNumber ? (
                <FieldError errors={[errors.orderNumber]} />
              ) : (
                <FieldDescription id="support-order-hint">{t("form.orderNumberHint")}</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.topic)}>
              <FieldLabel htmlFor="support-topic">{t("form.topic")}</FieldLabel>
              <Controller
                control={form.control}
                name="topic"
                render={({ field }) => (
                  <Select value={field.value ?? ""} onValueChange={field.onChange}>
                    <SelectTrigger
                      id="support-topic"
                      className="w-full"
                      aria-invalid={Boolean(errors.topic)}
                      onBlur={field.onBlur}
                    >
                      <SelectValue placeholder={t("form.topicPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORT_TOPICS.map((topic) => (
                        <SelectItem key={topic} value={topic}>
                          {t(`form.topics.${topic}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <FieldError errors={[errors.topic]} />
            </Field>
          </div>

          <Field data-invalid={Boolean(errors.message)}>
            <FieldLabel htmlFor="support-message">{t("form.message")}</FieldLabel>
            <Textarea
              id="support-message"
              rows={6}
              className="min-h-32"
              placeholder={t("form.messagePlaceholder")}
              aria-invalid={Boolean(errors.message)}
              {...form.register("message")}
            />
            <FieldError errors={[errors.message]} />
          </Field>

          {/* Honeypot: invisible to people and screen readers. */}
          <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label htmlFor="support-website">{t("form.honeypot")}</label>
            <input id="support-website" tabIndex={-1} autoComplete="off" {...form.register("website")} />
          </div>

          <Field orientation="horizontal" data-invalid={Boolean(errors.consent)}>
            <Controller
              control={form.control}
              name="consent"
              render={({ field }) => (
                <Checkbox
                  id="support-consent"
                  checked={field.value === true}
                  onCheckedChange={(checked) => field.onChange(checked === true)}
                  onBlur={field.onBlur}
                  aria-invalid={Boolean(errors.consent)}
                />
              )}
            />
            <div className="grid gap-1">
              <FieldLabel htmlFor="support-consent" className="font-normal leading-snug">
                {t("form.consent")}
              </FieldLabel>
              <FieldError errors={[errors.consent]} />
            </div>
          </Field>

          {formError ? (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? t("form.submitting") : t("form.submit")}
          </Button>
        </FieldGroup>
      </form>
    </>
  );
}
