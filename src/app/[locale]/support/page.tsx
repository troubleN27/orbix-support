import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import Link from "next/link";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
    <div className="min-h-svh bg-sidebar">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Wordmark className="text-base" />
          <nav aria-label={t("nav.language")} className="flex items-center gap-1 text-sm">
            {locales.map((code) => (
              <Link
                key={code}
                href={`/${code}/support`}
                hrefLang={code}
                aria-current={code === locale ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  code === locale
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {code}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:py-14">
        <div className="lg:col-start-1 lg:pt-2">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {t("title")}
          </h1>
          <p className="mt-3 max-w-xl text-pretty text-muted-foreground">{t("description")}</p>
        </div>

        <section
          aria-labelledby="support-form-title"
          className="rounded-lg border bg-card p-5 sm:p-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start"
        >
          <SupportForm locale={locale as Locale} />
        </section>

        <section aria-labelledby="faq-title" className="lg:col-start-1">
          <h2 id="faq-title" className="text-lg font-semibold">{t("faq.title")}</h2>
          <Accordion type="single" collapsible className="mt-2 border-t">
            {FAQ_KEYS.map((key) => (
              <AccordionItem key={key} value={key}>
                <AccordionTrigger className="text-base">{t(`faq.items.${key}.q`)}</AccordionTrigger>
                <AccordionContent className="max-w-xl text-muted-foreground">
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
