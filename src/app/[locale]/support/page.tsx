import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { OrbixMark } from "@/components/orbix-mark";
import { Wordmark } from "@/components/wordmark";
import { locales, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";

import { SupportForm } from "./support-form";

const FAQ_KEYS = ["delivery", "payment", "returns", "warranty"] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/support">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "support" });
  return { title: { absolute: t("metaTitle") }, description: t("metaDescription") };
}

export default async function SupportPage({ params }: PageProps<"/[locale]/support">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("support");

  return (
    <div className="relative isolate min-h-svh overflow-x-clip">
      {/* Oversized aperture as a quiet backdrop behind the intro, echoing the logo stage. */}
      <OrbixMark className="pointer-events-none absolute -top-24 -right-48 -z-10 size-[520px] text-glow opacity-[0.06] lg:-right-20" />
      <header className="sticky top-0 z-20 border-b bg-background/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Wordmark className="font-heading text-lg" />
          <nav
            aria-label={t("nav.language")}
            className="flex items-center rounded-[10px] border bg-background/70 p-[3px] text-xs"
          >
            {locales.map((code) => (
              // Plain link: a full load re-renders the root layout, so <html lang> and the
              // client-side texts of the form switch language too.
              <a
                key={code}
                href={`/${code}/support`}
                hrefLang={code}
                aria-current={code === locale ? "page" : undefined}
                className={cn(
                  "rounded-[7px] px-2.5 py-1.5 font-medium uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  code === locale
                    ? "bg-elevated text-ice shadow-[inset_0_0_0_1px_var(--input)]"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {code}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:grid-rows-[auto_1fr] lg:gap-x-14 lg:py-20">
        <div className="lg:col-start-1 lg:pt-2">
          <h1 className="text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-4 max-w-xl text-base text-pretty text-[#b4bed0]">{t("description")}</p>
        </div>

        <section
          aria-labelledby="support-form-title"
          className="rounded-[18px] border bg-card/90 p-5 shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_0_0_1px_rgb(96_165_250/0.08),0_24px_60px_-20px_rgb(37_99_235/0.45)] backdrop-blur sm:p-7 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
        >
          <SupportForm locale={locale as Locale} />
        </section>

        <section aria-labelledby="faq-title" className="lg:col-start-1">
          <h2 id="faq-title" className="text-xl font-semibold">{t("faq.title")}</h2>
          <Accordion type="single" collapsible className="mt-3 border-t">
            {FAQ_KEYS.map((key) => (
              <AccordionItem key={key} value={key}>
                <AccordionTrigger className="py-4 text-base hover:no-underline hover:text-ice">{t(`faq.items.${key}.q`)}</AccordionTrigger>
                <AccordionContent className="max-w-xl text-[#b4bed0]">
                  {t(`faq.items.${key}.a`)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      </main>
    </div>
  );
}
