import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { getSession } from "@/lib/auth";

export default async function NotFound() {
  const [t, locale, session] = await Promise.all([
    getTranslations("common.notFound"),
    getLocale(),
    getSession().catch(() => null),
  ]);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-sidebar px-4 text-center">
      <Wordmark className="text-base" />
      <p className="mt-8 text-5xl font-semibold tracking-tight text-primary">404</p>
      <h1 className="mt-3 text-xl font-semibold">{t("title")}</h1>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{t("description")}</p>
      <Button asChild className="mt-6">
        {session ? (
          <Link href="/admin/inbox">{t("toPanel")}</Link>
        ) : (
          <Link href={`/${locale}/support`}>{t("toSupport")}</Link>
        )}
      </Button>
    </main>
  );
}
