import { permanentRedirect } from "next/navigation";
import { Locale } from "@/i18n/routing";
import { localePath } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

export default async function CanalMap({ params }: Props) {
  const { locale } = await params;
  permanentRedirect(localePath(locale as Locale, ""));
}
