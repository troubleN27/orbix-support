"use client";

import { Eye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { signInAsGuest } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";

/** "Sign in as guest": one click into the panel, the password stays on the server. */
export function GuestSignIn({ redirectTo }: { redirectTo: string }) {
  const t = useTranslations("login.guest");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function signIn() {
    setError(null);
    startTransition(async () => {
      const result = await signInAsGuest(locale).catch(() => ({ ok: false as const, error: "failed" as const }));
      if (!result.ok) {
        setError(t(`errors.${result.error}`));
        return;
      }
      router.replace(redirectTo);
      router.refresh();
    });
  }

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-xs text-muted-foreground uppercase">
        <span className="h-px flex-1 bg-border" />
        {t("or")}
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variant="ai" className="mt-5 w-full" disabled={pending} onClick={signIn}>
        <Eye aria-hidden />
        {pending ? t("pending") : t("button")}
      </Button>
      <p className="mt-3 text-center text-xs text-balance text-muted-foreground">{t("hint")}</p>
      {error ? (
        <p role="alert" className="mt-2 text-center text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
