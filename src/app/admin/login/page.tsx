import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { OrbixMark } from "@/components/orbix-mark";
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
    <div className="relative isolate flex min-h-svh flex-col overflow-hidden">
      {/* Oversized aperture as a quiet backdrop, echoing the logo stage. */}
      <OrbixMark className="pointer-events-none absolute -right-40 -bottom-48 -z-10 size-[560px] text-glow opacity-[0.06] sm:-right-24 sm:-bottom-32" />
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Wordmark className="font-heading text-base" suffix={tCommon("productSuffix")} />
        <LocaleSwitcher persist="cookie" />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-10 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-sm rounded-[18px] border bg-card/90 p-6 shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_0_0_1px_rgb(96_165_250/0.08),0_24px_60px_-20px_rgb(37_99_235/0.45)] backdrop-blur sm:p-8">
          <span className="mb-5 grid size-11 place-items-center rounded-xl bg-primary text-white shadow-[0_8px_24px_-8px_rgb(37_99_235/0.8)]">
            <OrbixMark className="size-6 [&_circle]:fill-white/0" />
          </span>
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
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
