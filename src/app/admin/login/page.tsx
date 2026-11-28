import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { Wordmark } from "@/components/wordmark";
import { isLocale, PANEL_LOCALE_COOKIE } from "@/i18n/config";
import { getSession } from "@/lib/auth";

import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("metaTitle") };
}

export default async function LoginPage({ searchParams }: PageProps<"/admin/login">) {
  const session = await getSession();
  const { next } = await searchParams;
  const target = safeNextPath(typeof next === "string" ? next : undefined);
  if (session) redirect(target);

  const t = await getTranslations("login");
  const chosen = (await cookies()).get(PANEL_LOCALE_COOKIE)?.value;
  const tCommon = await getTranslations("common");

  return (
    <div className="flex min-h-svh flex-col bg-sidebar">
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Wordmark className="text-base" suffix={tCommon("productSuffix")} />
        <LocaleSwitcher persist="cookie" />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-10 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm rounded-lg border bg-card p-6 sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{t("description")}</p>
          <LoginForm redirectTo={target} chosenLocale={isLocale(chosen) ? chosen : null} className="mt-6" />
        </div>
      </main>
    </div>
  );
}

/** Only allow redirects back into the panel to avoid open redirects. */
function safeNextPath(next: string | undefined) {
  if (next && /^\/admin\/[a-z0-9/_-]*$/i.test(next) && !next.startsWith("/admin/login")) {
    return next;
  }
  return "/admin/inbox";
}
