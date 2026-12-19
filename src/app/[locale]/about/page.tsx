import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext } from "@/canal/content";
import { aboutPage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import "@/canal/cssPlain";
import { loadMessages } from "@/i18n/messages";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const M = await loadMessages(locale);
  return canalMeta({ locale, path: "/about", title: M.about.title, description: M.about.metaDescription });
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  return <CanalShell c={c} path="/about" html={aboutPage(c)} />;
}
