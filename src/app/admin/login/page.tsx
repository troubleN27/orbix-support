import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { LocaleSwitcher } from "@/components/locale-switcher";
import { OrbixMark } from "@/components/orbix-mark";
import { Wordmark } from "@/components/wordmark";
import { isLocale, PANEL_LOCALE_COOKIE, PANEL_LOCALE_PICKED_COOKIE } from "@/i18n/config";
import { getSession } from "@/lib/auth";

import { GuestSignIn } from "./guest-sign-in";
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
  const cookieStore = await cookies();
  // Only a language picked here goes to the profile, not one left by the previous sign-out.
  const chosen =
    cookieStore.get(PANEL_LOCALE_PICKED_COOKIE)?.value === "1" ? cookieStore.get(PANEL_LOCALE_COOKIE)?.value : null;
  const tCommon = await getTranslations("common");
  // The guest button appears only when the guest account is configured on the server.
  const guestEnabled = Boolean(process.env.GUEST_EMAIL && process.env.GUEST_PASSWORD);

  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-hidden">
      {/* Oversized aperture as a quiet backdrop, echoing the logo stage. */}
      <OrbixMark className="pointer-events-none absolute -right-40 -bottom-48 -z-10 size-[560px] text-glow opacity-[0.06] sm:-right-24 sm:-bottom-32" />
      <header className="flex items-center justify-between px-4 py-4 sm:px-8">
        <Wordmark className="font-heading text-base" suffix={tCommon("productSuffix")} />
        <LocaleSwitcher persist="cookie" />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-10 pb-16 sm:items-center sm:pt-0">
        <div className="w-full max-w-[400px] rounded-[18px] border bg-card/90 p-6 shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_0_0_1px_rgb(96_165_250/0.08),0_24px_60px_-20px_rgb(37_99_235/0.45)] backdrop-blur sm:p-8">
          <div className="flex flex-col items-center text-center">
            <span className="grid size-14 place-items-center rounded-2xl border border-input bg-linear-to-br from-[#1d3a7a] to-background text-foreground shadow-[0_12px_32px_-12px_rgb(37_99_235/0.8)]">
              <OrbixMark className="size-8" />
            </span>
            <h1 className="mt-5 text-[22px] leading-tight font-semibold">{t("title")}</h1>
            <p className="mt-2 max-w-[17rem] text-sm text-balance text-muted-foreground">{t("description")}</p>
          </div>
          <LoginForm redirectTo={target} chosenLocale={isLocale(chosen) ? chosen : null} className="mt-6" />
          {guestEnabled ? <GuestSignIn redirectTo={target} /> : null}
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
