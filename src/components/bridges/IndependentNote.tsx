import { getTranslations } from "next-intl/server";
import { seawayContactUrl } from "@/lib/config";

// "We don't operate this bridge" line for the bridge-facing pages (bridge, region, canal
// hub). Visitors arriving from search were taking Bridge Up for the bridge operator and
// emailing our support inbox about bridge infrastructure; this sends them to the Seaway.
export async function IndependentNote({ locale }: { locale: string }) {
  const tb = await getTranslations({ locale, namespace: "bridgePages" });

  return (
    <p className="mt-4 text-xs leading-relaxed text-white/45">
      {tb.rich("independentNote", {
        link: (chunks) => (
          <a
            href={seawayContactUrl(locale)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/70 underline underline-offset-2 transition-colors hover:text-white"
          >
            {chunks}
          </a>
        ),
      })}
    </p>
  );
}
