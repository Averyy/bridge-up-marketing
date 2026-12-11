"use client";

import { useId } from "react";
import { STATUS_ICON_ARTWORK, STATUS_ICON_VIEWBOX, type StatusArtworkName } from "./statusIconArtwork";

// Status icons are the iOS app's own (Apple's SF Symbol outlines, exported in
// design/status-icons/). Colours are CSS tokens from globals.css, shared with
// the app via bridge-up-app/docs/status-colours.json: light values by default,
// dark values inside a .surface-dark element.

const STATUS_COLOR_VARS: Record<string, string> = {
  open: "var(--status-open)",
  closingSoon: "var(--status-closing-soon)",
  closed: "var(--status-closed)",
  closing: "var(--status-closing)",
  opening: "var(--status-opening)",
  construction: "var(--status-construction)",
};

const STATUS_ARTWORK: Record<string, StatusArtworkName> = {
  open: "open",
  closingSoon: "closingsoon",
  closed: "closed",
  closing: "closed", // the app shows Closing with the Closed icon
  opening: "opening",
  construction: "construction",
};

/**
 * The status colour as a CSS value (a var() reference), for status text and
 * other status-coloured UI. Unknown and unrecognised statuses are brown.
 */
export function getStatusIconColor(status: string): string {
  return STATUS_COLOR_VARS[status] ?? "var(--status-unknown)";
}

// Ids for icons built outside React (Mapbox markers). React-rendered icons use
// useId() instead so server and client markup match.
let markerIconCount = 0;

/**
 * SVG markup for a bridge status icon. Used directly by the Mapbox markers,
 * which need raw HTML. `uid` must be unique among icons on the page.
 */
export function getStatusIconSvg(
  status: string,
  size: number | string = 24,
  uid: string = `status-icon-${++markerIconCount}`
): string {
  const artwork = STATUS_ICON_ARTWORK[STATUS_ARTWORK[status] ?? "unknown"];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${STATUS_ICON_VIEWBOX}" aria-hidden="true" focusable="false" style="display:block">${artwork(uid, getStatusIconColor(status))}</svg>`;
}

interface BridgeStatusIconProps {
  status: string;
  /** Pixels, or a CSS length such as "97.6%" to size against the parent. */
  size?: number | string;
  className?: string;
}

/**
 * Bridge status icon. Shares its markup with the map markers.
 */
export function BridgeStatusIcon({
  status,
  size = 24,
  className = "",
}: BridgeStatusIconProps): React.ReactElement {
  // useId() output contains characters that aren't safe inside url(#...)
  const uid = `status-icon-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  return (
    <div
      className={`shrink-0 ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: getStatusIconSvg(status, "100%", uid) }}
    />
  );
}
