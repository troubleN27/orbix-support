"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { setPanelLocale } from "@/app/admin/actions";
import type { Locale } from "@/i18n/config";
import { authClient } from "@/lib/auth-client";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";

export function LoginForm({
  redirectTo,
  chosenLocale,
  className,
}: {
  redirectTo: string;
  /** Language picked in this browser before sign-in; it becomes the profile language. */
  chosenLocale: Locale | null;
  className?: string;
}) {
  const t = useTranslations("login");
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);

  const schema = useMemo(
    () =>
      loginSchema.extend({
        email: z.email(t("errors.invalidEmail")),
        password: z.string().min(8, t("errors.passwordLength")).max(128, t("errors.passwordLength")),
      }),
    [t],
  );

  const form = useForm<LoginInput>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: LoginInput) {
    setFormError(null);
    try {
      const { error } = await authClient.signIn.email({
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });
      if (error) {
        setFormError(
          error.status === 401 || error.code === "INVALID_EMAIL_OR_PASSWORD"
            ? t("errors.invalidCredentials")
            : t("errors.unknown"),
        );
        return;
      }
      // The last language the manager picked wins over the one saved earlier.
      if (chosenLocale) await setPanelLocale(chosenLocale).catch(() => null);
      router.replace(redirectTo);
      router.refresh();
    } catch {
      setFormError(t("errors.unknown"));
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className={className}>
      <FieldGroup>
        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="email">{t("email")}</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            aria-invalid={Boolean(errors.email)}
            {...form.register("email")}
          />
          <FieldError errors={[errors.email]} />
        </Field>
        <Field data-invalid={Boolean(errors.password)}>
          <FieldLabel htmlFor="password">{t("password")}</FieldLabel>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            aria-invalid={Boolean(errors.password)}
            {...form.register("password")}
          />
          <FieldError errors={[errors.password]} />
        </Field>
        {formError ? (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? t("submitting") : t("submit")}
        </Button>
      </FieldGroup>
    </form>
  );
}
