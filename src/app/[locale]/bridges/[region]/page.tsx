import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { routing, Locale } from "@/i18n/routing";
import { REGION_PAGE_ORDER } from "@/lib/bridgeSlugs";
import { getRegionDisplay } from "@/content/regions";
import { canalContext, fill, inRegion, listing, trail } from "@/canal/content";
import { regionPage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { jsonLdHtml } from "@/lib/seo";
import "@/canal/cssPlain";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string; region: string }> };

export function generateStaticParams() {
  return REGION_PAGE_ORDER.flatMap((region) => routing.locales.map((locale) => ({ locale, region })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, region } = await params;
  const display = getRegionDisplay(region, locale as Locale);
  if (!display || !(REGION_PAGE_ORDER as readonly string[]).includes(region)) return {};
  const c = await canalContext(locale as Locale);
  const list = inRegion(c, region);
  return canalMeta({
    locale,
    path: `/bridges/${region}`,
    title: fill(c.M.regionHub.titleTemplate, { region: display.name }),
    description: fill(c.M.regionHub.metaDescription, { count: list.length, waterway: display.waterway, region: display.name }),
  });
}

export default async function RegionPage({ params }: Props) {
  const { locale, region } = await params;
  setRequestLocale(locale);
  if (!(REGION_PAGE_ORDER as readonly string[]).includes(region)) notFound();
  const c = await canalContext(locale as Locale);
  const list = inRegion(c, region);
  if (!list.length) notFound();
  const display = getRegionDisplay(region, locale as Locale)!;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      listing(c, fill(c.M.regionHub.h1Template, { region: display.name }), `/bridges/${region}`, list),
      trail(c, [c.M.bridgePages.breadcrumbBridges, "/bridges/list"], [display.name, `/bridges/${region}`]),
    ],
  };
  return <CanalShell c={c} path={`/bridges/${region}`} html={regionPage(c, region)} graph={jsonLdHtml(graph)} />;
}
