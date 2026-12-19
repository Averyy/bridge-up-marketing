import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext, pricingFaq, questions } from "@/canal/content";
import { pricingPage } from "@/canal/pages";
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
  return canalMeta({ locale, path: "/pricing", title: M.pricing.title, description: M.pricing.metaDescription });
}

export default async function PricingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  const graph = { "@context": "https://schema.org", "@graph": [questions(pricingFaq(c))] };
  return <CanalShell c={c} path="/pricing" html={pricingPage(c)} graph={jsonLdHtml(graph)} />;
}
