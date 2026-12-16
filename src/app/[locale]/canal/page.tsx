import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext } from "@/canal/content";
import { homePage } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { localePath } from "@/lib/seo";
import "@/canal/cssStage";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const M = (await import(`../../../../messages/${locale}.json`)).default;
  const meta = canalMeta({ locale, path: "", title: M.metadata.title.default, description: M.metadata.description, home: true });
  return { ...meta, alternates: { canonical: localePath(locale as Locale, "") } };
}

export default async function CanalMap({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  return <CanalShell c={c} path="/" html={homePage(c)} cls="has-stage loading" stage />;
}
