import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext, listing, trail, welland } from "@/canal/content";
import { canalPage } from "@/canal/pages";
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
  return canalMeta({ locale, path: "/bridges/welland-canal", title: M.canalHub.title, description: M.canalHub.metaDescription, share: "welland-canal" });
}

export default async function WellandCanalPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  const H = c.M.canalHub;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [listing(c, H.h1, "/bridges/welland-canal", welland(c)), trail(c, [c.M.bridgePages.breadcrumbBridges, "/bridges/list"], [H.h1, "/bridges/welland-canal"])],
  };
  return <CanalShell c={c} path="/bridges/welland-canal" html={canalPage(c)} graph={jsonLdHtml(graph)} />;
}
