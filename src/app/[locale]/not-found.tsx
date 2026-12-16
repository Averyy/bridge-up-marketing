import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext } from "@/canal/content";
import { notFoundPage } from "@/canal/pages";
import { CanalShell } from "@/canal/CanalShell";
import "@/canal/cssPlain";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: true } };

export default async function NotFound() {
  const locale = (await getLocale()) as Locale;
  const c = await canalContext(locale);
  return <CanalShell c={c} path="/404" html={notFoundPage(c)} />;
}
