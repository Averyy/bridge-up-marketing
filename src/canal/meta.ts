import type { Metadata } from "next";
import { englishOnlyAlternates, localeAlternates } from "@/lib/seo";

interface MetaInput {
  locale: string;
  path: string;
  title: string;
  description: string;
  share?: string;
  home?: boolean;
  englishOnly?: boolean;
  index?: boolean;
}

export function canalMeta({ locale, path, title, description, share = "home", home = false, englishOnly = false, index = true }: MetaInput): Metadata {
  const full = home ? title : `${title} | Bridge Up`;
  const image = { url: `/share/${share}-3.jpg`, width: 1200, height: 630 };
  return {
    title: home ? { absolute: title } : title,
    description,
    alternates: englishOnly ? englishOnlyAlternates(path) : localeAlternates(locale, path),
    robots: index ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      title: full,
      description,
      type: "website",
      locale: locale === "fr" ? "fr_CA" : locale === "es" ? "es_MX" : "en_CA",
      siteName: "Bridge Up",
      images: [image],
    },
    twitter: { card: "summary_large_image", title: full, description, images: [image.url] },
  };
}
