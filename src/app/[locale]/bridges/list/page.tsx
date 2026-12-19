import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext, trail, url } from "@/canal/content";
import { listPage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { jsonLdHtml } from "@/lib/seo";
import "@/canal/cssPlain";
import { loadMessages } from "@/i18n/messages";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const M = await loadMessages(locale);
  return canalMeta({ locale, path: "/bridges/list", title: M.bridgeList.title, description: M.bridgeList.metaDescription });
}

export default async function BridgeListPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  const L = c.M.bridgeList;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url(c, "/bridges/list")}#page`, name: L.h1, url: url(c, "/bridges/list") },
      trail(c, [L.h1, "/bridges/list"]),
    ],
  };
  return <CanalShell c={c} path="/bridges/list" html={listPage(c)} graph={jsonLdHtml(graph)} />;
}
