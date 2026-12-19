import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { routing, Locale } from "@/i18n/routing";
import { BRIDGE_SLUGS, getBridgeIdBySlug } from "@/lib/bridgeSlugs";
import { editorialSlugs, getBridgeEditorial } from "@/content/bridges";
import { getRegionDisplay, REGION_META } from "@/content/regions";
import { canalContext, fill, trail, url } from "@/canal/content";
import { bridgePage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { jsonLdHtml } from "@/lib/seo";
import "@/canal/cssStage";
import { loadMessages } from "@/i18n/messages";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string; region: string; bridge: string }> };

export function generateStaticParams() {
  const withContent = new Set(editorialSlugs());
  return Object.values(BRIDGE_SLUGS)
    .filter((e) => e.page && withContent.has(e.slug))
    .flatMap((e) => routing.locales.map((locale) => ({ locale, region: e.regionId, bridge: e.slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, region, bridge } = await params;
  const apiId = getBridgeIdBySlug(region, bridge);
  const display = getRegionDisplay(region, locale as Locale);
  if (!apiId || !display) return {};
  const M = await loadMessages(locale);
  const ed = getBridgeEditorial(bridge, locale as Locale);
  const name = ed?.name ?? bridge;
  const titleName = ed?.aliasName ? `${name} (${ed.aliasName})` : name;
  const pic = ["lakeshore-rd", "carlton-st", "queenston-st", "glendale-ave", "highway-20", "main-st", "mellanby-ave", "clarence-st"].includes(bridge);
  return canalMeta({
    locale,
    path: `/bridges/${region}/${bridge}`,
    title: fill(M.bridgePages.titleTemplate, { bridge: titleName, region: display.name }),
    description: fill(M.bridgePages.metaDescription, { bridge: name, waterway: display.waterway, city: ed?.city ?? display.city }),
    share: pic ? bridge : "home",
  });
}

export default async function BridgePage({ params }: Props) {
  const { locale, region, bridge } = await params;
  setRequestLocale(locale);
  const apiId = getBridgeIdBySlug(region, bridge);
  if (!apiId) notFound();
  const c = await canalContext(locale as Locale);
  const b = c.bridges.find((x) => x.id === apiId);
  if (!b || !b.avg) notFound();
  const B = c.M.bridgePages;
  const map = `https://www.google.com/maps/search/?api=1&query=${b.at.lat},${b.at.lng}`;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Bridge",
        "@id": `${url(c, b.path)}#bridge`,
        name: fill(B.h1, { bridge: b.name }),
        alternateName: [b.apiName, b.alias && `${b.alias} Bridge`, b.no && `Welland Canal Bridge ${b.no}`].filter(Boolean),
        url: url(c, b.path),
        description: b.intro,
        geo: { "@type": "GeoCoordinates", latitude: b.at.lat, longitude: b.at.lng },
        hasMap: map,
        containedInPlace: { "@type": "City", name: b.city, containedInPlace: { "@type": "AdministrativeArea", name: REGION_META[b.region].province } },
        mainEntityOfPage: url(c, b.path),
      },
      trail(c, [B.breadcrumbBridges, "/bridges/list"], [b.regionName, `/bridges/${b.region}`], [fill(B.h1, { bridge: b.name }), b.path]),
    ],
  };
  return (
    <CanalShell
      c={c}
      path={b.path}
      html={bridgePage(c, b)}
      cls={b.pic ? "has-stage pictured" : ""}
      bridge={b.pic ? b.slug : undefined}
      early={b.pic}
      graph={jsonLdHtml(graph)}
    />
  );
}
