import { getTranslations, setRequestLocale } from "next-intl/server";
import { Metadata } from "next";
import BridgesContent from "./BridgesContent";
import { Footer } from "@/components/layout";
import { Link } from "@/i18n/navigation";
import { localeAlternates } from "@/lib/seo";
import { Locale } from "@/i18n/routing";
import { fetchBridgeStatics } from "@/lib/bridgeStats";
import { regionBridgeCards } from "@/lib/bridgeCards";
import { REGION_PAGE_ORDER } from "@/lib/bridgeSlugs";
import { getRegionDisplay } from "@/content/regions";
import { BridgeCard } from "@/components/bridges/BridgeCard";

// Daily ISR — the directory's closure averages refresh with the stats fetch.
export const revalidate = 86400;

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
  const loc = locale as Locale;
  const t = await getTranslations({ locale, namespace: "bridges" });
  const tl = await getTranslations({ locale, namespace: "bridgeList" });

  const statics = await fetchBridgeStatics();
  const regions = REGION_PAGE_ORDER.map((regionId) => {
    const display = getRegionDisplay(regionId, loc);
    const cards = regionBridgeCards(regionId, statics, loc, (avg) =>
      tl("cardStat", { avg })
    );
    return display && cards.length > 0 ? { regionId, display, cards } : null;
  }).filter((r) => r !== null);

  return (
    <>
      <BridgesContent />
      {/* Server-rendered directory below the full-viewport map: without it the
          page is an empty client-side shell to crawlers (the map is ssr:false),
          which is why the fr/es variants sat in "Crawled - currently not indexed". */}
      <section className="surface-dark bg-[var(--dark-bg)] text-white border-t border-white/10">
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <h1 className="text-xl font-semibold mb-4">{t("directoryTitle")}</h1>
          <div className="space-y-3 text-sm leading-relaxed text-[var(--dark-text-muted)]">
            <p>{t("directoryBody1")}</p>
            <p>{t("directoryBody2")}</p>
          </div>

          {regions.map(({ regionId, display, cards }) => (
            <div key={regionId} className="mt-12">
              <h2 className="text-lg font-semibold">
                <Link
                  href={`/bridges/${regionId}`}
                  className="transition-colors hover:text-[var(--primary-light)]"
                >
                  {display.name}
                </Link>
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--dark-text-muted)]">
                {display.description}
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {cards.map((c) => (
                  <BridgeCard
                    key={c.apiId}
                    apiId={c.apiId}
                    href={c.href}
                    name={c.name}
                    statText={c.statText}
                    spans={c.spans}
                  />
                ))}
              </div>
            </div>
          ))}

          <div className="mt-14">
            <h2 className="text-lg font-semibold">{t("howTitle")}</h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-[var(--dark-text-muted)]">
              <p>{t("howBody1")}</p>
              <p>{t("howBody2")}</p>
              <p>{t("howBody3")}</p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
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
