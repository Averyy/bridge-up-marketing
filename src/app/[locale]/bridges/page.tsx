import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { Locale } from "@/i18n/routing";
import { canalContext } from "@/canal/content";
import { streetMapDirectory, streetMapNames } from "@/canal/pages";
import { canalMeta } from "@/canal/meta";
import { CanalShell } from "@/canal/CanalShell";
import { StreetMap } from "@/canal/StreetMap";
import "../../globals.css";
import "@/canal/cssPlain";
import { loadMessages } from "@/i18n/messages";

export const revalidate = 86400;

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const M = await loadMessages(locale);
  return canalMeta({ locale, path: "/bridges", title: M.bridges.title, description: M.bridges.metaDescription });
}

export default async function BridgesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = await canalContext(locale as Locale);
  return (
    <CanalShell c={c} path="/bridges" cls="street">
      <main id="main">
        <section className="streetmap" aria-label={c.M.bridges.title}>
          <NextIntlClientProvider messages={await getMessages()}>
            <StreetMap loading={c.M.bridges.loadingMap} names={streetMapNames(c)} />
          </NextIntlClientProvider>
          <a className="line small to3d" href={c.p("/#map")}>
            {c.L.seeIn3d}
          </a>
        </section>
        <div style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: streetMapDirectory(c) }} />
      </main>
    </CanalShell>
  );
}
