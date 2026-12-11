"use client";

// Client island — the ONLY live part of an otherwise server-rendered bridge page.
// Reads the app-wide DataContext (same WebSocket the map uses). Before hydration
// (and during the first load) it renders a neutral placeholder, so a stale status
// is never baked into the daily-cached HTML the crawler sees.
import { useTranslations } from "next-intl";
import { useData } from "@/lib/useData";
import { BridgeStatusIcon, getStatusIconColor } from "@/components/ui/BridgeStatusIcon";
import { getTranslatedStatusInfoText } from "@/lib/bridges";

interface Props {
  apiId: string;
  iconSize?: number;
  className?: string;
}

// The app shows every status icon at one size (a 26pt ring); 34px gives the
// same ring with our artwork (ring = 75.5% of the icon box).
export function LiveStatus({
  apiId,
  iconSize = 34,
  className = "",
}: Props): React.ReactElement {
  const t = useTranslations("bridgeStatus");
  const { bridges, loading } = useData();
  const bridge = bridges.find((b) => b.id === apiId);

  // Grey placeholder while loading, or when no bridge data arrived at all
  // (fetch failed; the WebSocket may still deliver). Once data has loaded, a
  // bridge missing from it shows as Unknown, with the brown icon and label,
  // as the app shows any status it doesn't recognise.
  if (!bridge && (loading || bridges.length === 0)) {
    const text = loading ? t("checking") : t("statusUnknown");
    return (
      <div className={`flex min-h-[2.75rem] items-center gap-3 ${className}`}>
        <span
          className="inline-block flex-shrink-0 rounded-full bg-white/25"
          style={{ width: iconSize * 0.6, height: iconSize * 0.6 }}
          aria-hidden
        />
        <span className="text-sm text-white/50">{text}</span>
      </div>
    );
  }

  const status = bridge?.status ?? "unknown";
  const color = getStatusIconColor(status);
  const label = t(status);
  const info = bridge
    ? getTranslatedStatusInfoText(
        t,
        bridge.status,
        bridge.prediction,
        bridge.lastUpdated,
        bridge.upcomingClosure
      )
    : t("statusUnknown");

  return (
    <div className={`flex min-h-[2.75rem] items-center gap-3 ${className}`}>
      <BridgeStatusIcon status={status} size={iconSize} />
      <div className="min-w-0">
        <div className="text-lg font-semibold leading-tight" style={{ color }}>
          {label}
        </div>
        <div className="text-sm text-white/70">{info}</div>
      </div>
    </div>
  );
}
