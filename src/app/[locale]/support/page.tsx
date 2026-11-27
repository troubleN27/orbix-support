import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { Wordmark } from "@/components/wordmark";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/support">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "support" });
  return { title: { absolute: t("metaTitle") } };
}

// The full support page (FAQ and request form) is built in stage 3.
export default async function SupportPage({ params }: PageProps<"/[locale]/support">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("support");

  return (
    <div className="mx-auto flex min-h-svh max-w-3xl flex-col px-4 py-6 sm:px-6">
      <header>
        <Wordmark className="text-lg" />
      </header>
      <main className="py-12">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-3 max-w-prose text-muted-foreground">{t("description")}</p>
      </main>
    </div>
  );
}
