import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext, questions } from "@/canal/content";
import { supportPage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { jsonLdHtml } from "@/lib/seo";
import "@/canal/cssPlain";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const M = (await import(`../../../../messages/${locale}.json`)).default;
  return canalMeta({ locale, path: "/support", title: M.support.title, description: M.support.metaDescription });
}

export default async function SupportPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  const graph = { "@context": "https://schema.org", "@graph": [questions(c.M.support.faq as unknown as Record<string, string>)] };
  return <CanalShell c={c} path="/support" html={supportPage(c)} graph={jsonLdHtml(graph)} />;
}
