import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import BridgesContent from "./BridgesContent";
import { Footer } from "@/components/layout";
import { Link } from "@/i18n/navigation";
import { localeAlternates } from "@/lib/seo";

type Props = {
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "bridges" });

  return {
    title: t("title"),
    description: t("metaDescription"),
    alternates: localeAlternates(locale, "/bridges"),
  };
}

export default async function BridgesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "bridges" });

  return (
    <>
      <BridgesContent />
      {/* Server-rendered directory below the full-viewport map: without it the
          page is an empty client-side shell to crawlers (the map is ssr:false),
          which is why the fr/es variants sat in "Crawled - currently not indexed". */}
      <section className="bg-[var(--dark-bg)] text-white border-t border-white/10">
        <div className="mx-auto max-w-7xl px-6 lg:px-8 py-12 lg:py-16">
          <h2 className="text-xl font-semibold mb-4">{t("directoryTitle")}</h2>
          <div className="max-w-3xl space-y-3 text-sm leading-relaxed text-[var(--dark-text-muted)]">
            <p>{t("directoryBody1")}</p>
            <p>{t("directoryBody2")}</p>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/bridges/welland-canal"
              className="rounded-full bg-white/10 px-4 py-2 text-sm text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              {t("directoryWellandLink")}
            </Link>
            <Link
              href="/bridges/list"
              className="rounded-full bg-white/10 px-4 py-2 text-sm text-white/90 transition-colors hover:bg-white/15 hover:text-white"
            >
              {t("directoryListLink")}
            </Link>
          </div>
        </div>
      </section>
      <Footer />
    </>
  );
}
