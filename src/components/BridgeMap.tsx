"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useData } from "@/lib/useData";
import { Bridge, BridgePrediction, UpcomingClosure, FutureClosure, getTranslatedStatusInfoText } from "@/lib/bridges";
import { formatClosureRange, formatLastUpdated } from "@/lib/times";
import { Vessel, formatSpeed, formatDimensions, formatVesselSource, AISHUB_ATTRIBUTION, isAisHubSource } from "@/lib/boats";
import { useLocale, useTranslations } from "next-intl";
import { BridgeStatusIcon, getStatusIconColor, getStatusIconSvg } from "@/components/ui/BridgeStatusIcon";
import { createBridgePinGroups, type BridgePinGroups, type FramePadding, type PinBridge, type PinGroup } from "@/components/map/bridgePinGroups";
import { NOTO_VESSEL_EMOJI } from "@/components/map/vesselEmojiAssets";
import { useFloating, offset, flip, shift, autoUpdate, arrow, FloatingArrow } from "@floating-ui/react";

interface SelectedBridge {
  type: "bridge";
  name: string;
  region: string;
  status: string;
  lastUpdated: string;
  prediction: BridgePrediction | null;
  upcomingClosure: UpcomingClosure | null;
  futureClosures: FutureClosure[];
  lng: number;
  lat: number;
}

interface SelectedVessel {
  type: "vessel";
  mmsi: number; // Unique identifier for vessels
  name: string;
  emoji: string;
  typeName: string;
  speedKnots: number;
  destination: string | null;
  dimensions: { length: number; width: number } | null;
  heading: number | null;
  source: string;
  lastSeen: string;
  lng: number;
  lat: number;
}

// A group pin's list card (bridges whose pins would overlap, see
// components/map/bridgePinGroups.ts)
interface SelectedGroup {
  type: "group";
  bridgeNames: string[]; // in the ring's order, clockwise from 12 o'clock
  splittable: boolean; // clicking the group zooms in to split it
}

type SelectedItem = SelectedBridge | SelectedVessel | SelectedGroup | null;

interface BridgeMapProps {
  focusedRegion?: string | null;
  onRegionClear?: () => void;
  onFail?: (failed: boolean) => void;
}

// Bridge pin: a solid disc with the status icon centred on it. The app draws
// a 28pt icon on a 38pt disc, so its ring spans 0.737 of the disc; our icon
// artwork's ring is 75.5% of its box, so a box of 0.976 x the disc matches.
// The disc size itself is in globals.css (.bridge-marker-wrapper): 38px on
// touch devices like the app, 34px with a mouse.
const MAP_ICON_SIZE = "97.6%";

// Marker stacking: boats always sit behind bridges, even a hovered or
// selected boat (raised boats still stay below every bridge).
const Z_VESSEL = "1";
const Z_VESSEL_RAISED = "2";
const Z_BRIDGE = "3";
const Z_BRIDGE_RAISED = "4";

// How long a hover-opened vessel or group card survives after the mouse leaves its marker.
// The card sits 16px above the marker, so without this the card closed while the cursor
// crossed the gap and its links (the AISHub attribution, a group's bridges) could only be
// reached by click-pinning first.
const HOVER_CLOSE_GRACE_MS = 200;

// Status text in the map's cards. Opening reads green here, not the app's
// yellow (Avery, 2026-12-11); its icon keeps the app's colours.
const cardStatusColor = (status: string): string =>
  status === "opening" ? "var(--status-open)" : getStatusIconColor(status);

// Status chip in a group's list card, as on the region cards' glass chips
// (Opening green, as above)
const GROUP_CHIP_CLASSES: Record<string, string> = {
  open: "bg-status-open/20 text-status-open",
  closed: "bg-status-closed/20 text-status-closed",
  closing: "bg-status-closing/20 text-status-closing",
  closingSoon: "bg-status-closing-soon/20 text-status-closing-soon",
  opening: "bg-status-open/20 text-status-open",
  construction: "bg-status-construction/20 text-status-construction",
  unknown: "bg-status-unknown/20 text-status-unknown",
};

// Markers are kept in Maps keyed by identity (bridge name / vessel MMSI) and
// updated in place on data updates. Tearing them down and recreating them on
// every WebSocket message detached the floating popup's reference element,
// which made the open tooltip flash to the top-left corner (a freshly added
// Mapbox marker isn't positioned until the next frame) and restarted every
// marker's CSS animation.
interface BridgeMarkerEntry {
  marker: mapboxgl.Marker;
  el: HTMLElement;
  pin: HTMLDivElement;
  data: Bridge;
  renderedStatus: Bridge["status"];
}

interface VesselMarkerEntry {
  marker: mapboxgl.Marker;
  el: HTMLElement;
  inner: HTMLDivElement;
  data: Vessel;
  // What it was last drawn with (vesselShapeKey, vesselAngleKey)
  renderedShape: string;
  renderedAngle: string;
  baseScale: number;
  // Highlight flags (a map rotation turns it with these)
  closingSoon: boolean;
  closed: boolean;
}

function toSelectedBridge(bridge: Bridge): SelectedBridge {
  return {
    type: "bridge",
    name: bridge.name,
    region: bridge.region,
    status: bridge.status,
    lastUpdated: bridge.lastUpdated,
    prediction: bridge.prediction,
    upcomingClosure: bridge.upcomingClosure,
    futureClosures: bridge.futureClosures,
    lng: bridge.lng,
    lat: bridge.lat,
  };
}

function toSelectedVessel(vessel: Vessel): SelectedVessel {
  return {
    type: "vessel",
    mmsi: vessel.mmsi,
    name: vessel.name,
    emoji: vessel.emoji,
    typeName: vessel.typeName,
    speedKnots: vessel.speedKnots,
    destination: vessel.destination,
    dimensions: vessel.dimensions,
    // The direction the marker shows (course fallback while moving), as the app's boat detail does
    heading: effectiveVesselHeading(vessel),
    source: vessel.source,
    lastSeen: vessel.lastSeen,
    lng: vessel.lng,
    lat: vessel.lat,
  };
}

function toSelectedGroup(group: PinGroup): SelectedGroup {
  return { type: "group", bridgeNames: group.bridgeIds, splittable: group.splittable };
}

// The bridge pins, for the group pins (keyed like the markers, by name)
function toPinBridges(entries: Map<string, BridgeMarkerEntry>): PinBridge[] {
  return [...entries.values()].map((entry) => ({
    id: entry.data.name,
    lng: entry.data.lng,
    lat: entry.data.lat,
    status: entry.data.status,
    element: entry.el,
    pin: entry.pin,
  }));
}

// Room to keep clear when the map zooms to bridges (a region, or a group pin
// being split): desktop has the large region cards at the bottom, mobile the
// small region pills; the header is on top either way
function framePadding(isMobile: boolean): FramePadding {
  return isMobile
    ? { top: 120, bottom: 100, left: 40, right: 40 }
    : { top: 160, bottom: 320, left: 80, right: 80 };
}

// Draw the status icon inside a bridge pin (Closing soon's warning triangle
// is part of its icon)
function renderBridgePin(pin: HTMLDivElement, status: Bridge["status"]): void {
  pin.innerHTML = getStatusIconSvg(status, MAP_ICON_SIZE);
}

// The direction a boat's emoji points, as in the app
// (VesselInfoGenerator.effectiveHeading): the AIS heading, else the course but
// only while moving (>= 0.5 kn; a stopped boat's course is meaningless).
// null = no known direction: the emoji keeps its default left-facing pose and
// gets no wake.
function effectiveVesselHeading(vessel: Vessel): number | null {
  if (vessel.heading != null) return vessel.heading;
  if (vessel.course != null && vessel.speedKnots >= 0.5) return Math.round(vessel.course) % 360;
  return null;
}

// Fields that change a vessel marker's DOM; unchanged = skip the redraw (also
// keeps the wake animation from restarting on every update). Its on-screen
// angle is kept apart: a new heading or a map rotation only turns the boat
// and moves its wake (orientVessel), so the wake keeps animating and a
// hovered boat stays enlarged.
function vesselShapeKey(vessel: Vessel, isClosestToClosingSoon: boolean, isClosestToClosed: boolean): string {
  return `${vessel.emoji}|${vessel.speedKnots}|${effectiveVesselHeading(vessel) === null ? "none" : "dir"}|${isClosestToClosingSoon}|${isClosestToClosed}`;
}
function vesselAngleKey(vessel: Vessel, bearing: number): string {
  const heading = screenHeading(vessel, bearing);
  return heading === null ? "none" : String(Math.round(heading));
}

// The direction a boat points on screen: its heading less the map's bearing,
// so on a rotated map it still points its real way (as the app's
// VesselInfoGenerator.screenHeading). null = no known heading.
function screenHeading(vessel: Vessel, bearing: number): number | null {
  const heading = effectiveVesselHeading(vessel);
  return heading === null ? null : (((heading - bearing) % 360) + 360) % 360;
}

// Welland vessel tracking area, as the backend defines it (bridge-up
// boat_config.py: WELLAND_CANAL_ENDS, WELLAND_RADIUS_KM): every point within
// 25 km of Port Weller or Port Colborne, as [lng, lat].
const WELLAND_TRACKING_ENDS: [[number, number], [number, number]] = [
  [-79.215, 43.235], // Port Weller
  [-79.25, 42.872], // Port Colborne
];
const WELLAND_TRACKING_RADIUS_KM = 25;
const EARTH_RADIUS_KM = 6371; // the backend's haversine radius

function distanceKm([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]): number {
  const p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180;
  const dp = p2 - p1, dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

// The point radiusKm from center in compass direction bearingDeg (great circle)
function destination([lng, lat]: [number, number], bearingDeg: number, radiusKm: number): [number, number] {
  const d = radiusKm / EARTH_RADIUS_KM, b = (bearingDeg * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180, l1 = (lng * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [(l2 * 180) / Math.PI, (p2 * 180) / Math.PI];
}

function bearingDeg([lng1, lat1]: [number, number], [lng2, lat2]: [number, number]): number {
  const p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180, dl = ((lng2 - lng1) * Math.PI) / 180;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

// Outline of two overlapping circles of the same radius: each circle's arc
// outside the other, walked clockwise starting from the side facing the
// other circle so each kept arc is one unbroken run.
function twoCircleOutline(a: [number, number], b: [number, number], radiusKm: number): [number, number][] {
  const arcOutside = (center: [number, number], other: [number, number]) => {
    const start = bearingDeg(center, other);
    const arc: [number, number][] = [];
    for (let step = 0; step <= 360; step += 1) {
      const point = destination(center, start + step, radiusKm);
      if (distanceKm(point, other) > radiusKm) arc.push(point);
    }
    return arc;
  };
  const ring = [...arcOutside(a, b), ...arcOutside(b, a)];
  return [...ring, ring[0]];
}

// Firefox (Gecko) misplaces color emoji glyphs under CSS transforms: the
// glyph bitmap's bearing is not transformed together with the text box, so a
// rotated/flipped emoji drifts out of the marker circle in an angle-dependent
// direction (Chrome/Safari transform the final glyph raster and are fine).
// Pre-rendering the glyph to a bitmap once and transforming the <img> instead
// renders identically in all engines.
const vesselEmojiImageCache = new Map<string, { url: string; width: number; height: number }>();

// The measured glyph box's longer side, in CSS px (matches the ink size the
// 12px text glyph had)
const VESSEL_EMOJI_SIZE = 16;

// Optical nudges on top of the centre-of-mass centring, tuned by eye (Avery,
// 2026-12-11): CSS px at VESSEL_EMOJI_SIZE in the emoji's own unrotated frame,
// +x toward the stern (these boats face left) and +y down. Living in the
// bitmap, they turn and mirror with the boat, so they hold at every heading.
// Keyed without the U+FE0F variation selector.
const VESSEL_EMOJI_NUDGE: Record<string, [number, number]> = {
  "\u{1F6E5}": [0, 0.5], // 🛥️ motor boat
  "\u{1F6A2}": [0.6, 0.8], // 🚢 ship
  "\u{1F6F3}": [0.2, 0.5], // 🛳️ passenger ship
  "\u26F4": [0.4, 0.4], // ⛴️ ferry
  "\u26F5": [0, 1], // ⛵ sailboat
};
// Per-emoji size, on top of VESSEL_EMOJI_SIZE (Avery, 2026-12-11: the motor
// boat read a tad small next to the others). Same keys as above.
const VESSEL_EMOJI_SCALE: Record<string, number> = {
  "\u{1F6E5}": 1.06, // 🛥️ motor boat
};

// Apple devices (Mac, iPhone, iPad) draw the boats with their own emoji, as
// the iOS app does. Everyone else gets bundled Google Noto images, so every
// non-Apple visitor sees the same boats (system emoji differ by vendor:
// Windows' boats sit on a band of water that would turn with the heading,
// Samsung draws its own). Every image faces left, as the heading code expects.
// Built by design/vessel-emoji/build-noto.mjs.
let appleEmoji: boolean | null = null;
function usesAppleEmoji(): boolean {
  // A local build can force the bundled boats, to test them on an Apple
  // device: NEXT_PUBLIC_VESSEL_EMOJI=noto npm run build (never set in production)
  if (process.env.NEXT_PUBLIC_VESSEL_EMOJI === "noto") return false;
  if (appleEmoji === null) {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = nav.userAgentData?.platform || nav.platform || "";
    // iPadOS reports a Mac; its touch points give it away
    appleEmoji = /mac|iphone|ipad|ipod|ios/i.test(platform) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1);
  }
  return appleEmoji;
}

// The bundled image for a boat emoji on non-Apple devices, else null
function bundledVesselEmoji(emoji: string): { src: string; width: number; height: number } | null {
  if (usesAppleEmoji()) return null;
  return NOTO_VESSEL_EMOJI[emoji.replace(/\uFE0F/g, "")] ?? null;
}

function vesselEmojiImage(emoji: string): { url: string; width: number; height: number } | null {
  const bundled = bundledVesselEmoji(emoji);
  return bundled ? { url: bundled.src, width: bundled.width, height: bundled.height } : getVesselEmojiImage(emoji);
}

function getVesselEmojiImage(emoji: string): { url: string; width: number; height: number } | null {
  const cached = vesselEmojiImageCache.get(emoji);
  if (cached) return cached;

  const font = '64px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const source = document.createElement("canvas");
  // willReadFrequently: the centring pass below reads the pixels back once
  const measureCtx = source.getContext("2d", { willReadFrequently: true });
  if (!measureCtx) return null;
  measureCtx.font = font;
  const metrics = measureCtx.measureText(emoji);
  const boxWidth = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight);
  const boxHeight = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent);
  if (!(boxWidth > 0) || !(boxHeight > 0)) return null;

  const pad = 2;
  source.width = boxWidth + pad * 2;
  source.height = boxHeight + pad * 2;
  const ctx = source.getContext("2d"); // the same context as measureCtx, reset by the resize
  if (!ctx) return null;
  ctx.font = font; // resizing the canvas resets its state
  ctx.fillText(emoji, pad + metrics.actualBoundingBoxLeft, pad + metrics.actualBoundingBoxAscent);
  // CSS px per canvas px: the measured box's longer side shows at VESSEL_EMOJI_SIZE
  const key = emoji.replace(/\uFE0F/g, "");
  const scale = (VESSEL_EMOJI_SIZE * (VESSEL_EMOJI_SCALE[key] ?? 1)) / Math.max(source.width, source.height);

  // Centre the bitmap on the drawing's visual centre (the alpha-weighted
  // centroid of its pixels), not on the glyph box: color emoji metrics are the
  // whole em square, and a boat's weight sits low in it (the hull), so
  // box-centred boats looked low and off to one side in their disc. Each emoji
  // then gets its small optical nudge (VESSEL_EMOJI_NUDGE). The rotation to
  // the heading pivots on the bitmap's centre.
  const { data } = ctx.getImageData(0, 0, source.width, source.height);
  let minX = source.width, minY = source.height, maxX = -1, maxY = -1;
  let weight = 0, sumX = 0, sumY = 0;
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < source.width; x++) {
      const alpha = data[(y * source.width + x) * 4 + 3];
      if (alpha === 0) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      weight += alpha;
      sumX += alpha * (x + 0.5);
      sumY += alpha * (y + 0.5);
    }
  }
  let canvas = source;
  if (weight > 0) {
    // The bitmap's centre: the centre of mass, less the nudge (a nudge moves
    // the drawing, so the centre moves the other way). Fractional: the copy is
    // resampled by under a pixel at 4x the size it's shown at, which is invisible.
    const [nudgeX, nudgeY] = VESSEL_EMOJI_NUDGE[key] ?? [0, 0];
    const cx = sumX / weight - nudgeX / scale;
    const cy = sumY / weight - nudgeY / scale;
    const halfWidth = Math.ceil(Math.max(cx - minX, maxX + 1 - cx)) + pad;
    const halfHeight = Math.ceil(Math.max(cy - minY, maxY + 1 - cy)) + pad;
    canvas = document.createElement("canvas");
    canvas.width = halfWidth * 2;
    canvas.height = halfHeight * 2;
    const centredCtx = canvas.getContext("2d");
    if (!centredCtx) return null;
    centredCtx.drawImage(source, halfWidth - cx, halfHeight - cy);
  }

  const entry = { url: canvas.toDataURL(), width: canvas.width * scale, height: canvas.height * scale };
  vesselEmojiImageCache.set(emoji, entry);
  return entry;
}

// Render (or re-render) a vessel marker's inner circle: border, emoji with
// heading rotation, and animated wake dots. Returns the base scale so hover
// handlers can restore it.
// How a boat is turned on screen. Emojis face LEFT (270°/West) by default;
// AIS heading: 0° = North, 90° = East, 180° = South, 270° = West. Heading
// toward the right side (1°-179°) flips it horizontally so it isn't drawn
// upside down. On screen, so a rotated map still shows each boat's real
// direction. No known heading: the default left-facing pose, unrotated (as in
// the app).
function vesselPose(vessel: Vessel, bearing: number): { transform: string; wakeAngle: number | null } {
  const h = screenHeading(vessel, bearing);
  const isRightSide = h !== null && h > 0 && h < 180;
  const scaleX = isRightSide ? -1 : 1;
  // Flipped emoji faces right, so rotation = heading - 90
  // Non-flipped emoji faces left, so rotation = heading + 90
  const rotation = h === null ? 0 : isRightSide ? h - 90 : h + 90;
  // WAKE DIRECTION: behind the boat. Boat travels toward heading H, wake
  // trails at H + 180°; in CSS (0° = right, 90° = down) that's H + 90.
  // Order matters: rotate() then scaleX() means flip happens first, then
  // rotation, so rotation behaves normally on the already-flipped emoji.
  return { transform: `rotate(${rotation}deg) scaleX(${scaleX})`, wakeAngle: h === null ? null : ((h + 90) * Math.PI) / 180 };
}
const wakeTransform = (angle: number, distance: number): string =>
  `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px))`;

// Turn a drawn boat to a new on-screen angle in place (its shape unchanged)
function orientVessel(inner: HTMLDivElement, vessel: Vessel, bearing: number): void {
  const pose = vesselPose(vessel, bearing);
  const emoji = inner.querySelector<HTMLElement>(".vessel-emoji");
  if (emoji) emoji.style.transform = pose.transform;
  if (pose.wakeAngle === null) return;
  for (const dot of inner.querySelectorAll<HTMLElement>(".vessel-wake")) {
    dot.style.transform = wakeTransform(pose.wakeAngle, Number(dot.dataset.distance));
  }
}

function renderVesselInner(
  inner: HTMLDivElement,
  vessel: Vessel,
  isClosestToClosingSoon: boolean,
  isClosestToClosed: boolean,
  bearing: number
): number {
  const isHighlighted = isClosestToClosingSoon || isClosestToClosed;
  // Speed tiers: <0.5 knot = stationary, 0.5-2 = slow, 2-4 = moderate, 4+ = fast
  const isMoving = vessel.speedKnots >= 0.5;
  // Boats closest to closing-soon or closed bridges stay fully visible (likely waiting)
  const isActive = isMoving || isHighlighted;

  // Border, as in the app's BoatMapMarker: 1px white at 15% normally; a 1px
  // dashed ring (dash 3, gap 2) in red on the boat responsible for a closed or
  // closing bridge (takes priority, as in the app) or yellow for a
  // closing-soon bridge. CSS `dashed` can't set the dash pattern, so the
  // dashed ring is an SVG drawn over a transparent border (keeps the layout
  // identical).
  const highlightColor = isClosestToClosed
    ? "var(--vessel-highlight-closed)"
    : isClosestToClosingSoon
      ? "var(--vessel-highlight-closing-soon)"
      : null;
  const borderStyle = highlightColor ? "1px solid transparent" : "1px solid rgba(255, 255, 255, 0.15)";

  // Disc colour and its pressed/hover shade come from .vessel-marker-disc in
  // globals.css (the same disc tokens as the bridge pins, as in the app)
  inner.className = "vessel-marker-disc";
  inner.style.cssText = `
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    border: ${borderStyle};
    border-radius: 50%;
    transition: transform 0.15s ease, background-color 0.15s ease-out;
    position: relative;
    opacity: ${isActive ? 1 : 0.7};
    transform: scale(${isActive ? 1 : 0.85});
  `;
  inner.replaceChildren();

  if (highlightColor) {
    // Inset like SwiftUI's strokeBorder: the 1px stroke sits inside the 26px circle
    inner.insertAdjacentHTML(
      "beforeend",
      `<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" style="position:absolute;top:-1px;left:-1px;pointer-events:none"><circle cx="13" cy="13" r="12.5" fill="none" stroke-width="1" stroke-dasharray="3 2" stroke-linecap="butt" style="stroke:${highlightColor}"/></svg>`
    );
  }

  const pose = vesselPose(vessel, bearing);
  const emojiImage = vesselEmojiImage(vessel.emoji);
  if (emojiImage) {
    const emojiEl = document.createElement("img");
    emojiEl.className = "vessel-emoji";
    emojiEl.src = emojiImage.url;
    emojiEl.alt = vessel.typeName ?? "";
    emojiEl.draggable = false;
    // flex-shrink 0: the centred bitmap can be a little taller or wider than
    // the disc's content box, and must overflow evenly rather than squash
    emojiEl.style.cssText = `
      width: ${emojiImage.width.toFixed(2)}px;
      height: ${emojiImage.height.toFixed(2)}px;
      flex-shrink: 0;
      display: block;
      transform: ${pose.transform};
      position: relative;
      z-index: 2;
      pointer-events: none;
    `;
    inner.appendChild(emojiEl);
  } else {
    // Fallback: plain text glyph (previous behavior)
    const emojiEl = document.createElement("span");
    emojiEl.className = "vessel-emoji";
    emojiEl.textContent = vessel.emoji;
    emojiEl.style.cssText = `
      display: block;
      font-size: 12px;
      line-height: 1;
      transform: ${pose.transform};
      position: relative;
      z-index: 2;
    `;
    inner.appendChild(emojiEl);
  }

  // Speed tiers for wake dots:
  // < 0.5 knot: no wake (stationary)
  // 0.5-2 knots: 1 dot
  // 2-4 knots: 2 dots
  // 4+ knots: 3 dots
  // Wake only when moving in a known direction (as in the app)
  if (isMoving && pose.wakeAngle !== null) {
    const wakeCssAngle = pose.wakeAngle;
    const speed = vessel.speedKnots;
    const wakeDots = speed >= 4 ? 3 : speed >= 2 ? 2 : 1;
    // Faster boats = faster animation (1.2s slow, 0.9s medium, 0.6s fast)
    const animDuration = speed >= 4 ? 0.6 : speed >= 2 ? 0.9 : 1.2;
    const animDelay2 = animDuration * 0.3; // Stagger at ~30% of duration
    const animDelay3 = animDuration * 0.6; // Stagger at ~60% of duration

    // First wake dot (closest to boat)
    const wake1 = document.createElement("div");
    wake1.className = "vessel-wake";
    wake1.dataset.distance = "12";
    wake1.style.cssText = `
      position: absolute;
      width: 5px;
      height: 5px;
      background: color-mix(in srgb, var(--vessel-wake) 90%, transparent);
      border-radius: 50%;
      top: 50%;
      left: 50%;
      transform: ${wakeTransform(wakeCssAngle, 12)};
      animation: vesselWake ${animDuration}s ease-out infinite;
      z-index: 1;
      pointer-events: none;
    `;
    inner.appendChild(wake1);

    // Second wake dot (medium distance)
    if (wakeDots >= 2) {
      const wake2 = document.createElement("div");
      wake2.className = "vessel-wake";
      wake2.dataset.distance = "17";
      wake2.style.cssText = `
        position: absolute;
        width: 4px;
        height: 4px;
        background: color-mix(in srgb, var(--vessel-wake) 70%, transparent);
        border-radius: 50%;
        top: 50%;
        left: 50%;
        transform: ${wakeTransform(wakeCssAngle, 17)};
        animation: vesselWake ${animDuration}s ease-out infinite ${animDelay2}s;
        z-index: 1;
        pointer-events: none;
      `;
      inner.appendChild(wake2);
    }

    // Third wake dot (furthest from boat)
    if (wakeDots >= 3) {
      const wake3 = document.createElement("div");
      wake3.className = "vessel-wake";
      wake3.dataset.distance = "22";
      wake3.style.cssText = `
        position: absolute;
        width: 3px;
        height: 3px;
        background: color-mix(in srgb, var(--vessel-wake) 50%, transparent);
        border-radius: 50%;
        top: 50%;
        left: 50%;
        transform: ${wakeTransform(wakeCssAngle, 22)};
        animation: vesselWake ${animDuration}s ease-out infinite ${animDelay3}s;
        z-index: 1;
        pointer-events: none;
      `;
      inner.appendChild(wake3);
    }
  }

  return isActive ? 1 : 0.85;
}

// Bring a drawn boat up to date: a full redraw only when its shape changed,
// otherwise just turn it (a new heading, or the map rotating)
function updateVesselMarker(entry: VesselMarkerEntry, bearing: number): void {
  const shape = vesselShapeKey(entry.data, entry.closingSoon, entry.closed);
  const angle = vesselAngleKey(entry.data, bearing);
  if (shape !== entry.renderedShape) {
    entry.baseScale = renderVesselInner(entry.inner, entry.data, entry.closingSoon, entry.closed, bearing);
    // a redraw resets the disc's scale; keep a hovered boat enlarged
    if (entry.el.matches(":hover")) entry.inner.style.transform = `scale(${entry.baseScale * 1.3})`;
  } else if (angle !== entry.renderedAngle) {
    orientVessel(entry.inner, entry.data, bearing);
  }
  entry.renderedShape = shape;
  entry.renderedAngle = angle;
}

export default function BridgeMap({ focusedRegion, onRegionClear, onFail }: BridgeMapProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const bridgeMarkersRef = useRef<Map<string, BridgeMarkerEntry>>(new Map());
  const vesselMarkersRef = useRef<Map<number, VesselMarkerEntry>>(new Map());
  const pinGroupsRef = useRef<BridgePinGroups | null>(null);
  const lastAppliedRegionRef = useRef<string | null>(null);
  const isProgrammaticMoveRef = useRef(false);
  const onRegionClearRef = useRef(onRegionClear);
  const onFailRef = useRef(onFail);
  const hasSetInitialMobileViewRef = useRef(false);
  const [selectedItem, setSelectedItem] = useState<SelectedItem>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [vesselSecondsAgo, setVesselSecondsAgo] = useState(0);
  const [arrowElement, setArrowElement] = useState<SVGSVGElement | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const isClickPinnedRef = useRef(false); // Track if popup was opened via click (for mobile)
  const selectedMarkerRef = useRef<HTMLElement | null>(null); // Track currently selected marker element

  // Floating UI for popup positioning
  const { refs, floatingStyles, context, isPositioned } = useFloating({
    open: selectedItem !== null,
    placement: "top",
    middleware: [
      offset(16), // 16px gap from marker
      flip({
        fallbackPlacements: ["bottom", "left", "right"],
        padding: {
          top: 80,      // Navbar height + buffer
          bottom: isMobile ? 100 : 240,
          left: 12,
          right: 12,
        },
      }),
      shift({
        padding: {
          top: 80,
          bottom: isMobile ? 100 : 240,
          left: 12,
          right: 12,
        },
      }),
      arrow({ element: arrowElement }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { bridges, vessels, loading, error } = useData();
  const t = useTranslations("bridges");
  const tStatus = useTranslations("bridgeStatus");
  const locale = useLocale();

  // Keep callback ref up to date
  useEffect(() => {
    onRegionClearRef.current = onRegionClear;
  }, [onRegionClear]);

  // Close the open card (hovered or click-pinned) and lower its marker
  const closeCard = useCallback(() => {
    const prevMarker = selectedMarkerRef.current?.closest(".mapboxgl-marker") as HTMLElement | null | undefined;
    if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_BRIDGE;
    setSelectedItem(null);
    refs.setReference(null);
    isClickPinnedRef.current = false;
    selectedMarkerRef.current = null;
  }, [refs]);

  // Pin a card open on a marker, as clicking a bridge pin does
  const pinCard = useCallback((markerEl: HTMLElement, item: SelectedBridge | SelectedGroup) => {
    const prevMarker = selectedMarkerRef.current?.closest(".mapboxgl-marker") as HTMLElement | null | undefined;
    if (prevMarker && prevMarker !== markerEl) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_BRIDGE;
    refs.setReference(markerEl);
    isClickPinnedRef.current = true;
    selectedMarkerRef.current = markerEl;
    markerEl.style.zIndex = Z_BRIDGE_RAISED;
    setSelectedItem(item);
  }, [refs]);

  // A hover-opened card closes a moment after the mouse leaves its marker
  // (HOVER_CLOSE_GRACE_MS), unless it got pinned, another marker took over, or
  // the cursor came back to the marker or reached the card
  const closeHoverCardSoon = useCallback((markerEl: HTMLElement) => {
    window.setTimeout(() => {
      if (isClickPinnedRef.current || selectedMarkerRef.current !== markerEl) return;
      if (markerEl.matches(":hover") || document.querySelector("[data-floating-popup]:hover")) return;
      setSelectedItem(null);
      refs.setReference(null);
      selectedMarkerRef.current = null;
    }, HOVER_CLOSE_GRACE_MS);
  }, [refs]);

  // Track mobile breakpoint for floating UI positioning
  useEffect(() => {
    const updateMobile = () => setIsMobile(window.innerWidth < 1024);
    updateMobile(); // Set initial value
    window.addEventListener("resize", updateMobile);
    return () => window.removeEventListener("resize", updateMobile);
  }, []);

  // Get responsible vessel MMSIs from bridge data (backend-provided). Every
  // boat a bridge is closing for is highlighted (a meet is two). One boat can
  // be on two bridges' lists; when one is closed/closing and the other closing
  // soon, red wins (renderVesselInner checks closed first).
  const getResponsibleVesselIds = useCallback((): { closingSoon: Set<number>; closed: Set<number> } => {
    const closingSoonIds = new Set<number>();
    const closedIds = new Set<number>();

    bridges.forEach(bridge => {
      for (const mmsi of bridge.responsibleVesselMmsis) {
        if (bridge.status === "closingSoon") {
          closingSoonIds.add(mmsi);
        } else if (bridge.status === "closed" || bridge.status === "closing") {
          closedIds.add(mmsi);
        }
      }
    });

    return { closingSoon: closingSoonIds, closed: closedIds };
  }, [bridges]);

  // Initialize map
  useEffect(() => {
    if (map.current || !mapContainer.current) return;

    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";

    const fail = () => onFailRef.current?.(true);
    let styled = false;
    const slow = setTimeout(() => !styled && fail(), 12000);

    try {
      map.current = new mapboxgl.Map({
        container: mapContainer.current,
        style: process.env.NEXT_PUBLIC_MAPBOX_STYLE || "mapbox://styles/mapbox/dark-v11",
        center: [-76.5, 44.0],
        zoom: 6,
        pitch: 0,
        bearing: 0,
        // Rotating is allowed, as in the app (two-finger twist, right- or
        // Ctrl-drag, Shift+arrows); a compass shows while the map is turned and
        // resets north. Tilting isn't, as in the app.
        maxPitch: 0,
        pitchWithRotate: false,
      });
    } catch {
      clearTimeout(slow);
      fail();
      return;
    }
    map.current.touchPitch.disable();
    map.current.on("style.load", () => {
      styled = true;
      clearTimeout(slow);
      onFailRef.current?.(false);
    });
    map.current.on("error", (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (!styled || status === 401 || status === 403) fail();
    });

    map.current.on("load", () => {
      if (!map.current) return;
      setMapLoaded(true);

      // Close card when clicking on map (handles both hover and click-pinned popups)
      map.current.on("click", () => {
        // Reset z-index of previously selected marker
        if (selectedMarkerRef.current) {
          const prevMarker = selectedMarkerRef.current.closest('.mapboxgl-marker') as HTMLElement;
          if (prevMarker) {
            prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_BRIDGE;
          }
        }
        setSelectedItem(null);
        refs.setReference(null);
        isClickPinnedRef.current = false;
        selectedMarkerRef.current = null;
      });

      // Clear region selection when user manually interacts with map
      const handleUserInteraction = () => {
        if (!isProgrammaticMoveRef.current && onRegionClearRef.current) {
          onRegionClearRef.current();
          lastAppliedRegionRef.current = null;
        }
      };

      map.current.on("dragstart", handleUserInteraction);
      map.current.on("wheel", handleUserInteraction);
      // Zooms from the +/- buttons, double-click/tap and the keyboard fire
      // neither of the above. User zooms carry originalEvent; programmatic
      // fitBounds doesn't, and resize() never fires zoomstart. (Mapbox's
      // types omit originalEvent on this event, but it is passed through.)
      map.current.on("zoomstart", (e) => {
        if ((e as { originalEvent?: unknown }).originalEvent) handleUserInteraction();
      });

      // A rotated map shows the compass (CSS .map-rotated) and turns the boats
      // so each keeps pointing its real way: at most once a frame, and only
      // boats whose on-screen angle changed by a degree
      let rotateFrame = 0;
      map.current.on("rotate", () => {
        const m = map.current;
        if (!m) return;
        m.getContainer().classList.toggle("map-rotated", Math.abs(m.getBearing()) > 0.5);
        if (rotateFrame) return;
        rotateFrame = requestAnimationFrame(() => {
          rotateFrame = 0;
          const bearing = map.current?.getBearing() ?? 0;
          for (const entry of vesselMarkersRef.current.values()) updateVesselMarker(entry, bearing);
        });
      });

      // Navigation controls
      map.current.addControl(
        new mapboxgl.NavigationControl({ showCompass: true, visualizePitch: false }),
        "bottom-right"
      );
      // Phones hide the zoom buttons (pinch instead), so their compass sits
      // top-right under the header (CSS below shows only one of the two)
      map.current.addControl(
        new mapboxgl.NavigationControl({ showZoom: false, showCompass: true, visualizePitch: false }),
        "top-right"
      );

      // Vessel tracking areas: where the backend tracks and serves boats
      // (bridge-up boat_config.py BOAT_REGIONS, 2026-11-23). Welland is every
      // point within 25 km of either canal end, drawn as the outline of the two
      // overlapping circles.
      map.current.addSource("welland-bbox", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { name: "Welland Canal" },
          geometry: {
            type: "Polygon",
            coordinates: [twoCircleOutline(WELLAND_TRACKING_ENDS[0], WELLAND_TRACKING_ENDS[1], WELLAND_TRACKING_RADIUS_KM)],
          },
        },
      });

      map.current.addLayer({
        id: "welland-bbox-line",
        type: "line",
        source: "welland-bbox",
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#000000",
          "line-width": 1,
          "line-opacity": 0.35,
          "line-dasharray": [4, 2],
        },
      });

      // Montréal: the backend's box, 45.05-45.83°N, 74.53-73.12°W
      map.current.addSource("montreal-bbox", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { name: "Montreal South Shore" },
          geometry: {
            type: "Polygon",
            coordinates: [[
              [-74.53, 45.05],
              [-73.12, 45.05],
              [-73.12, 45.83],
              [-74.53, 45.83],
              [-74.53, 45.05],
            ]],
          },
        },
      });

      map.current.addLayer({
        id: "montreal-bbox-line",
        type: "line",
        source: "montreal-bbox",
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": "#000000",
          "line-width": 1,
          "line-opacity": 0.35,
          "line-dasharray": [4, 2],
        },
      });
    });

    const bridgeMarkers = bridgeMarkersRef.current;
    const vesselMarkers = vesselMarkersRef.current;
    return () => {
      clearTimeout(slow);
      // React runs cleanups in declaration order, so the group pins' own
      // effect cleanup would come after the map is gone: end them first
      // (destroy() is idempotent)
      pinGroupsRef.current?.destroy();
      pinGroupsRef.current = null;
      bridgeMarkers.forEach((entry) => entry.marker.remove());
      bridgeMarkers.clear();
      vesselMarkers.forEach((entry) => entry.marker.remove());
      vesselMarkers.clear();
      map.current?.remove();
      map.current = null;
    };
  }, [refs]);

  // Create/update bridge markers in place when bridges data changes.
  // Existing markers are reused (keyed by bridge name) so an open popup's
  // reference element never detaches from the DOM.
  useEffect(() => {
    if (!map.current || !mapLoaded) return;

    const entries = bridgeMarkersRef.current;

    // Close popup if the selected bridge no longer exists in the new data
    if (selectedItem?.type === "bridge" && bridges.length > 0 && !bridges.some(b => b.name === selectedItem.name)) {
      setSelectedItem(null);
      refs.setReference(null);
      isClickPinnedRef.current = false;
      selectedMarkerRef.current = null;
    }

    const seen = new Set<string>();
    // A keyboard and screen reader can reach each pin: a button named for its
    // bridge and status (Enter or Space opens its card, as a click does).
    // Set after the Marker is made, which labels its element "Map marker".
    const labelPin = (el: HTMLElement, bridge: Bridge): void => {
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `${bridge.name}, ${tStatus(bridge.status)}`);
    };

    bridges.forEach((bridge: Bridge) => {
      seen.add(bridge.name);

      const existing = entries.get(bridge.name);
      if (existing) {
        // Update in place: refresh handler data, redraw the icon only when
        // the status changed, move the marker only if coordinates changed
        existing.data = bridge;
        labelPin(existing.el, bridge);
        if (existing.renderedStatus !== bridge.status) {
          renderBridgePin(existing.pin, bridge.status);
          existing.renderedStatus = bridge.status;
        }
        const pos = existing.marker.getLngLat();
        if (pos.lng !== bridge.lng || pos.lat !== bridge.lat) {
          existing.marker.setLngLat([bridge.lng, bridge.lat]);
        }
        return;
      }

      const el = document.createElement("div");
      el.className = "bridge-marker-wrapper";
      // Size comes from .bridge-marker-wrapper in globals.css
      el.style.cssText = `
        cursor: pointer;
      `;

      const pin = document.createElement("div");
      pin.className = "bridge-marker-pin";

      // Solid disc like the app's pin, filling the wrapper (whose size is set by
      // .bridge-marker-wrapper); its colour and pressed shade come from
      // .bridge-marker-pin in globals.css
      pin.style.cssText = `
        width: 100%;
        height: 100%;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 8px rgba(0, 0, 0, 0.33);
        transition: transform 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease-out;
        position: relative;
      `;

      renderBridgePin(pin, bridge.status);
      el.appendChild(pin);

      // Hover animation matching vessel markers (scale 1.3 with increased drop shadow)
      el.addEventListener("mouseenter", () => {
        pin.style.transform = "scale(1.3)";
        pin.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.6)";
      });
      el.addEventListener("mouseleave", () => {
        pin.style.transform = "scale(1)";
        pin.style.boxShadow = "0 0 8px rgba(0, 0, 0, 0.33)";
      });

      // Create marker - bridges always sit above vessels
      const marker = new mapboxgl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([bridge.lng, bridge.lat])
        .addTo(map.current!);

      // Bridges above every vessel
      const markerEl = marker.getElement();
      markerEl.style.zIndex = Z_BRIDGE;
      labelPin(el, bridge);
      el.tabIndex = 0;
      el.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        el.click();
      });

      // Store original z-index for restoration
      markerEl.dataset.originalZIndex = Z_BRIDGE;

      // Entry is shared with the handlers below so they always read the
      // latest bridge data, not the values from when the marker was created
      const entry: BridgeMarkerEntry = { marker, el, pin, data: bridge, renderedStatus: bridge.status };

      // Click handler - toggle behavior for mobile support
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        // If clicking the same marker, close it
        if (selectedMarkerRef.current === el) {
          setSelectedItem(null);
          refs.setReference(null);
          isClickPinnedRef.current = false;
          selectedMarkerRef.current = null;
          markerEl.style.zIndex = Z_BRIDGE; // Reset z-index
        } else {
          // Reset previous marker's z-index
          if (selectedMarkerRef.current) {
            const prevMarker = selectedMarkerRef.current.closest('.mapboxgl-marker') as HTMLElement;
            if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_BRIDGE;
          }
          refs.setReference(el);
          isClickPinnedRef.current = true; // Mark as click-opened
          selectedMarkerRef.current = el;
          markerEl.style.zIndex = Z_BRIDGE_RAISED; // Bring to front
          setSelectedItem(toSelectedBridge(entry.data));
        }
      });

      // Hover handlers using Pointer Events (pointerType distinguishes mouse vs touch)
      el.addEventListener("pointerenter", (e: PointerEvent) => {
        // Only handle mouse hover, not touch (touch uses click to toggle)
        if (e.pointerType !== "mouse") return;

        // Bring marker to front on hover
        markerEl.style.zIndex = Z_BRIDGE_RAISED;
        // Only show popup on hover if nothing is click-pinned, or if this is the pinned item
        if (!isClickPinnedRef.current || selectedMarkerRef.current === el) {
          refs.setReference(el);
          selectedMarkerRef.current = el;
          setSelectedItem(toSelectedBridge(entry.data));
        }
      });

      el.addEventListener("pointerleave", (e: PointerEvent) => {
        // Only handle mouse hover, not touch
        if (e.pointerType !== "mouse") return;

        // Reset z-index if not the pinned item
        if (selectedMarkerRef.current !== el || !isClickPinnedRef.current) {
          markerEl.style.zIndex = Z_BRIDGE;
        }
        // Only close on mouseleave if not click-pinned
        if (!isClickPinnedRef.current) {
          const relatedTarget = e.relatedTarget as HTMLElement;
          if (!relatedTarget?.closest('[data-floating-popup]')) {
            setSelectedItem(null);
            refs.setReference(null);
            selectedMarkerRef.current = null;
          }
        }
      });

      entries.set(bridge.name, entry);
    });

    // Remove markers for bridges that disappeared from the data (skip when
    // the update is empty — likely an upstream hiccup, keep last known state)
    if (bridges.length > 0) {
      entries.forEach((entry, name) => {
        if (!seen.has(name)) {
          entry.marker.remove();
          entries.delete(name);
        }
      });
    }

    // Regroup overlapping pins for the new statuses/bridges (the effect below
    // creates the group pins once the map has loaded)
    pinGroupsRef.current?.update(toPinBridges(entries));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectedItem intentionally excluded: only re-checked when data updates
  }, [bridges, mapLoaded, refs, tStatus]);

  // Bridge pins that would overlap combine into group pins
  // (components/map/bridgePinGroups.ts). Hovering a group shows its list card
  // and clicking zooms in to split it, through the same card state as the pins.
  useEffect(() => {
    const m = map.current;
    if (!m || !mapLoaded) return;

    const groups = createBridgePinGroups(m, {
      iconSize: MAP_ICON_SIZE,
      zIndex: Z_BRIDGE,
      framePadding: () => framePadding(window.innerWidth < 1024),
      groupLabel: (members, splittable) =>
        t(splittable ? "groupPinLabel" : "groupPinLabelOneCrossing", {
          count: members.length,
          list: members.map((b) => `${b.id}, ${tStatus(b.status)}`).join("; "),
        }),
      // Like a bridge pin: raised while hovered, and a hover card opens only
      // when nothing is click-pinned (or it's this group's own card)
      onGroupHover: (group, hovering, e) => {
        const el = group.element;
        if (hovering) {
          el.style.zIndex = Z_BRIDGE_RAISED;
          if (!isClickPinnedRef.current || selectedMarkerRef.current === el) {
            refs.setReference(el);
            selectedMarkerRef.current = el;
            setSelectedItem(toSelectedGroup(group));
          }
          return;
        }
        if (selectedMarkerRef.current !== el || !isClickPinnedRef.current) el.style.zIndex = Z_BRIDGE;
        const to = e.relatedTarget as HTMLElement | null;
        if (!isClickPinnedRef.current && !to?.closest("[data-floating-popup]")) closeHoverCardSoon(el);
      },
      // A splittable group zooms in (its card closes); one that never splits
      // toggles its list card pinned
      onGroupClick: (group) => {
        if (group.splittable) closeCard();
        else if (selectedMarkerRef.current === group.element && isClickPinnedRef.current) closeCard();
        else pinCard(group.element, toSelectedGroup(group));
      },
      onGroupChange: (el, group) => {
        if (selectedMarkerRef.current !== el) return;
        if (group) setSelectedItem(toSelectedGroup(group));
        else closeCard();
      },
      onBridgeHidden: (name) => {
        const entry = bridgeMarkersRef.current.get(name);
        if (entry && selectedMarkerRef.current === entry.el) closeCard();
      },
      onBridgeFocus: (name) => {
        const entry = bridgeMarkersRef.current.get(name);
        if (entry) pinCard(entry.el, toSelectedBridge(entry.data));
      },
    });
    pinGroupsRef.current = groups;
    groups.update(toPinBridges(bridgeMarkersRef.current));

    return () => {
      groups.destroy();
      pinGroupsRef.current = null;
    };
  }, [mapLoaded, refs, t, tStatus, closeCard, pinCard, closeHoverCardSoon]);

  // Create/update vessel markers in place when vessels data changes.
  // Existing markers are reused (keyed by MMSI) so an open popup's reference
  // element never detaches and wake animations don't restart every update.
  useEffect(() => {
    if (!map.current || !mapLoaded) return;

    const entries = vesselMarkersRef.current;

    // Close popup if the selected vessel no longer exists in the new data
    if (selectedItem?.type === "vessel" && !vessels.some(v => v.mmsi === selectedItem.mmsi)) {
      setSelectedItem(null);
      refs.setReference(null);
      isClickPinnedRef.current = false;
      selectedMarkerRef.current = null;
    }

    // Get responsible vessels from backend-provided data
    const { closingSoon: closingSoonIds, closed: closedIds } = getResponsibleVesselIds();

    const seen = new Set<number>();

    vessels.forEach((vessel: Vessel) => {
      seen.add(vessel.mmsi);

      // Check if this vessel is closest to a closing-soon or closed bridge
      const isClosestToClosingSoon = closingSoonIds.has(vessel.mmsi);
      const isClosestToClosed = closedIds.has(vessel.mmsi);
      const bearing = map.current?.getBearing() ?? 0;

      const existing = entries.get(vessel.mmsi);
      if (existing) {
        // Update in place: refresh handler data, redraw or turn the inner
        // circle only when a visual field changed, move the marker if it moved
        existing.data = vessel;
        existing.closingSoon = isClosestToClosingSoon;
        existing.closed = isClosestToClosed;
        updateVesselMarker(existing, bearing);
        const pos = existing.marker.getLngLat();
        if (pos.lng !== vessel.lng || pos.lat !== vessel.lat) {
          existing.marker.setLngLat([vessel.lng, vessel.lat]);
        }
        return;
      }

      const el = document.createElement("div");
      el.className = "vessel-marker-wrapper";
      // Must match the inner circle's 26px so anchor:"center" pins the
      // circle's center (and the popup anchor) to the vessel's coordinate
      el.style.cssText = `
        width: 26px;
        height: 26px;
        cursor: pointer;
      `;

      // Inner container for styling (don't transform the wrapper - Mapbox uses it for positioning)
      const inner = document.createElement("div");
      const baseScale = renderVesselInner(inner, vessel, isClosestToClosingSoon, isClosestToClosed, bearing);
      el.appendChild(inner);

      // Create marker - vessels have lower z-index than bridges
      const marker = new mapboxgl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([vessel.lng, vessel.lat])
        .addTo(map.current!);

      // Vessels below every bridge
      const markerEl = marker.getElement();
      markerEl.style.zIndex = Z_VESSEL;

      // Store original z-index for restoration
      markerEl.dataset.originalZIndex = Z_VESSEL;

      // Entry is shared with the handlers below so they always read the
      // latest vessel data, not the values from when the marker was created
      const entry: VesselMarkerEntry = {
        marker,
        el,
        inner,
        data: vessel,
        renderedShape: vesselShapeKey(vessel, isClosestToClosingSoon, isClosestToClosed),
        renderedAngle: vesselAngleKey(vessel, bearing),
        baseScale,
        closingSoon: isClosestToClosingSoon,
        closed: isClosestToClosed,
      };

      el.addEventListener("mouseenter", () => {
        inner.style.transform = `scale(${entry.baseScale * 1.3})`;
      });

      el.addEventListener("mouseleave", () => {
        inner.style.transform = `scale(${entry.baseScale})`;
      });

      // Click handler - toggle behavior for mobile support
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        // If clicking the same marker, close it
        if (selectedMarkerRef.current === el) {
          setSelectedItem(null);
          refs.setReference(null);
          isClickPinnedRef.current = false;
          selectedMarkerRef.current = null;
          markerEl.style.zIndex = Z_VESSEL; // Reset z-index
        } else {
          // Reset previous marker's z-index
          if (selectedMarkerRef.current) {
            const prevMarker = selectedMarkerRef.current.closest('.mapboxgl-marker') as HTMLElement;
            if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_VESSEL;
          }
          refs.setReference(el);
          isClickPinnedRef.current = true; // Mark as click-opened
          selectedMarkerRef.current = el;
          markerEl.style.zIndex = Z_VESSEL_RAISED; // Bring to front
          setSelectedItem(toSelectedVessel(entry.data));
        }
      });

      // Hover handlers using Pointer Events (pointerType distinguishes mouse vs touch)
      el.addEventListener("pointerenter", (e: PointerEvent) => {
        // Only handle mouse hover, not touch (touch uses click to toggle)
        if (e.pointerType !== "mouse") return;

        // Bring marker to front on hover
        markerEl.style.zIndex = Z_VESSEL_RAISED;
        // Only show popup on hover if nothing is click-pinned, or if this is the pinned item
        if (!isClickPinnedRef.current || selectedMarkerRef.current === el) {
          refs.setReference(el);
          selectedMarkerRef.current = el;
          setSelectedItem(toSelectedVessel(entry.data));
        }
      });

      el.addEventListener("pointerleave", (e: PointerEvent) => {
        // Only handle mouse hover, not touch
        if (e.pointerType !== "mouse") return;

        // Reset z-index if not the pinned item
        if (selectedMarkerRef.current !== el || !isClickPinnedRef.current) {
          markerEl.style.zIndex = Z_VESSEL;
        }
        // Only close on mouseleave if not click-pinned. Wait a moment first so the cursor
        // can cross the gap into the card (see HOVER_CLOSE_GRACE_MS); once it's on
        // the card, the card's own onPointerLeave takes over closing.
        if (!isClickPinnedRef.current) {
          const relatedTarget = e.relatedTarget as HTMLElement;
          if (!relatedTarget?.closest('[data-floating-popup]')) {
            window.setTimeout(() => {
              // Bail if the card got pinned, another marker took over, or the cursor
              // came back to this marker / reached the card in the meantime.
              if (isClickPinnedRef.current || selectedMarkerRef.current !== el) return;
              if (el.matches(":hover") || document.querySelector("[data-floating-popup]:hover")) return;
              setSelectedItem(null);
              refs.setReference(null);
              selectedMarkerRef.current = null;
            }, HOVER_CLOSE_GRACE_MS);
          }
        }
      });

      entries.set(vessel.mmsi, entry);
    });

    // Remove markers for vessels that disappeared from the data
    // (an empty vessels list is legitimate - no boats in range)
    entries.forEach((entry, mmsi) => {
      if (!seen.has(mmsi)) {
        entry.marker.remove();
        entries.delete(mmsi);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectedItem intentionally excluded: only re-checked when data updates
  }, [vessels, mapLoaded, getResponsibleVesselIds, refs]);

  // Update selected bridge popup with fresh data when bridges update
  // Extract identifiers for dependency tracking (avoids complex expressions in deps)
  const selectedBridgeName = selectedItem?.type === "bridge" ? selectedItem.name : null;
  useEffect(() => {
    if (!selectedItem || selectedItem.type !== "bridge") return;

    const freshBridge = bridges.find(b => b.name === selectedItem.name);
    if (freshBridge) {
      // Shallow equality check to avoid unnecessary re-renders
      const hasChanged =
        selectedItem.status !== freshBridge.status ||
        selectedItem.lastUpdated !== freshBridge.lastUpdated ||
        selectedItem.region !== freshBridge.region ||
        selectedItem.lng !== freshBridge.lng ||
        selectedItem.lat !== freshBridge.lat ||
        JSON.stringify(selectedItem.prediction) !== JSON.stringify(freshBridge.prediction) ||
        JSON.stringify(selectedItem.upcomingClosure) !== JSON.stringify(freshBridge.upcomingClosure) ||
        JSON.stringify(selectedItem.futureClosures) !== JSON.stringify(freshBridge.futureClosures);

      if (hasChanged) {
        setSelectedItem({
          type: "bridge",
          name: freshBridge.name,
          region: freshBridge.region,
          status: freshBridge.status,
          lastUpdated: freshBridge.lastUpdated,
          prediction: freshBridge.prediction,
          upcomingClosure: freshBridge.upcomingClosure,
          futureClosures: freshBridge.futureClosures,
          lng: freshBridge.lng,
          lat: freshBridge.lat,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally excludes selectedItem to avoid infinite loop; selectedBridgeName tracks identity
  }, [bridges, selectedBridgeName]);

  // Update selected vessel popup with fresh data when vessels update
  const selectedVesselMmsi = selectedItem?.type === "vessel" ? selectedItem.mmsi : null;
  useEffect(() => {
    if (!selectedItem || selectedItem.type !== "vessel") return;

    const freshVessel = vessels.find(v => v.mmsi === selectedItem.mmsi);
    if (freshVessel) {
      // Shallow equality check to avoid unnecessary re-renders
      const hasChanged =
        selectedItem.name !== freshVessel.name ||
        selectedItem.emoji !== freshVessel.emoji ||
        selectedItem.typeName !== freshVessel.typeName ||
        selectedItem.speedKnots !== freshVessel.speedKnots ||
        selectedItem.destination !== freshVessel.destination ||
        selectedItem.heading !== effectiveVesselHeading(freshVessel) ||
        selectedItem.source !== freshVessel.source ||
        selectedItem.lastSeen !== freshVessel.lastSeen ||
        selectedItem.lng !== freshVessel.lng ||
        selectedItem.lat !== freshVessel.lat ||
        selectedItem.dimensions?.length !== freshVessel.dimensions?.length ||
        selectedItem.dimensions?.width !== freshVessel.dimensions?.width;

      if (hasChanged) {
        setSelectedItem({
          type: "vessel",
          mmsi: freshVessel.mmsi,
          name: freshVessel.name,
          emoji: freshVessel.emoji,
          typeName: freshVessel.typeName,
          speedKnots: freshVessel.speedKnots,
          destination: freshVessel.destination,
          dimensions: freshVessel.dimensions,
          heading: effectiveVesselHeading(freshVessel),
          source: freshVessel.source,
          lastSeen: freshVessel.lastSeen,
          lng: freshVessel.lng,
          lat: freshVessel.lat,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally excludes selectedItem to avoid infinite loop; selectedVesselMmsi tracks identity
  }, [vessels, selectedVesselMmsi]);

  // Zoom to region when focusedRegion changes
  useEffect(() => {
    if (!map.current || !focusedRegion || bridges.length === 0) return;

    // Only zoom if this is a NEW region selection, not just a bridges data update
    if (lastAppliedRegionRef.current === focusedRegion) return;

    // Get bridges for this region
    const regionBridges = bridges.filter((b: Bridge) => b.regionId === focusedRegion);
    if (regionBridges.length === 0) return;

    // Mark this region as applied so we don't re-zoom on bridges updates
    lastAppliedRegionRef.current = focusedRegion;

    // Close any open popup and fully reset the pinned-card state (as a map click
    // does): clearing only selectedItem left the marker click-pinned, so hover
    // stopped opening cards and the next click on that marker just closed it
    if (selectedMarkerRef.current) {
      const prevMarker = selectedMarkerRef.current.closest(".mapboxgl-marker") as HTMLElement | null;
      if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || Z_BRIDGE;
    }
    setSelectedItem(null);
    refs.setReference(null);
    isClickPinnedRef.current = false;
    selectedMarkerRef.current = null;

    // Calculate bounds for the region
    const bounds = new mapboxgl.LngLatBounds();
    regionBridges.forEach((bridge: Bridge) => {
      bounds.extend([bridge.lng, bridge.lat]);
    });

    // Detect mobile (no large region cards at bottom)
    const isMobile = window.innerWidth < 1024;

    // Region-specific zoom settings
    let maxZoom = 11;
    if (focusedRegion === "port-colborne") {
      maxZoom = 13;
    }

    // Mark as programmatic so we don't clear region during animation
    isProgrammaticMoveRef.current = true;

    // Mobile also shifts view north for St. Catharines (less bottom padding)
    const padding = {
      ...framePadding(isMobile),
      ...(isMobile && focusedRegion === "st-catharines" ? { bottom: 80 } : {}),
    };

    // A group click or list-row zoom still running gives way to the region
    pinGroupsRef.current?.cancelMotion();
    // Fit to bounds with responsive padding
    map.current.fitBounds(bounds, {
      padding,
      maxZoom,
      duration: 1000,
    });

    // Clear programmatic flag after animation completes
    setTimeout(() => {
      isProgrammaticMoveRef.current = false;
    }, 1100);
  }, [focusedRegion, bridges, refs]);

  // Reset the applied region ref when focusedRegion is cleared (user deselects)
  useEffect(() => {
    if (!focusedRegion) {
      lastAppliedRegionRef.current = null;
    }
  }, [focusedRegion]);

  // Live counter for vessel "last seen" timestamp
  useEffect(() => {
    if (!selectedItem || selectedItem.type !== "vessel") {
      // Reset counter when no vessel selected - safe to call here
       
      setVesselSecondsAgo(0);
      return;
    }

    const lastSeenDate = new Date(selectedItem.lastSeen);

    const updateCounter = () => {
      const now = new Date();
      const diffMs = now.getTime() - lastSeenDate.getTime();
      setVesselSecondsAgo(Math.max(0, Math.floor(diffMs / 1000)));
    };

    // Initial calculation
    updateCounter();

    // Update every second
    const interval = setInterval(updateCounter, 1000);

    return () => clearInterval(interval);
  }, [selectedItem]);

  // Set initial mobile view to show St. Catharines + Port Colborne
  useEffect(() => {
    if (!map.current || !mapLoaded || bridges.length === 0) return;
    if (hasSetInitialMobileViewRef.current) return;

    // Mark as handled once we have data, even if we don't set a view
    // This prevents jumping to St. Catharines if user later deselects a URL-based region
    hasSetInitialMobileViewRef.current = true;

    // Don't override if a region is already focused (e.g., from URL param)
    if (focusedRegion) return;

    const isMobile = window.innerWidth < 1024;
    if (!isMobile) return;

    // Get bridges for St. Catharines and Port Colborne
    const wellandBridges = bridges.filter(
      (b: Bridge) => b.regionId === "st-catharines" || b.regionId === "port-colborne"
    );
    if (wellandBridges.length === 0) return;

    // Calculate bounds for both regions
    const bounds = new mapboxgl.LngLatBounds();
    wellandBridges.forEach((bridge: Bridge) => {
      bounds.extend([bridge.lng, bridge.lat]);
    });

    // Mark as programmatic so we don't trigger region clear
    isProgrammaticMoveRef.current = true;

    // Fit bounds with padding for mobile
    map.current.fitBounds(bounds, {
      padding: { top: 100, bottom: 80, left: 40, right: 40 },
      maxZoom: 10,
      duration: 0, // Instant on load
    });

    // Clear programmatic flag
    setTimeout(() => {
      isProgrammaticMoveRef.current = false;
    }, 100);
  }, [mapLoaded, bridges, focusedRegion]);

  const getStatusText = (status: string): string => {
    // Short display labels using translations
    switch (status) {
      case "open":
        return tStatus("open");
      case "closed":
        return tStatus("closed");
      case "closing":
        return tStatus("closing");
      case "closingSoon":
        return tStatus("closingSoon");
      case "opening":
        return tStatus("opening");
      case "construction":
        return tStatus("construction");
      default:
        return tStatus("unknown");
    }
  };

  // A group card's bridges (fresh data, so statuses stay live) and their regions
  const groupBridges = selectedItem?.type === "group"
    ? selectedItem.bridgeNames.flatMap((name) => bridges.find((b) => b.name === name) ?? [])
    : [];
  const groupRegions = [...new Set(groupBridges.map((b) => b.region))];

  return (
    <>
      <div ref={mapContainer} className="w-full h-full" />

      {/* Loading overlay */}
      {(loading || !mapLoaded) && (
        <div className="maploading absolute inset-0 flex items-center justify-center bg-[var(--dark-bg)]/50 backdrop-blur-sm">
          <div className="flex items-center gap-3 bg-white/10 rounded-xl px-4 py-3 text-white">
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            <span className="text-sm">{t("loadingMap")}</span>
          </div>
        </div>
      )}

      {/* Error overlay */}
      {error && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--dark-bg)]/50 backdrop-blur-sm">
          <div className="bg-red-500/20 border border-red-500/50 rounded-xl px-4 py-3 text-red-300 text-sm">
            {t("failedToLoad")}
          </div>
        </div>
      )}

      {/* Bridge popup card */}
      {selectedItem && selectedItem.type === "bridge" && (
        <div
           
          ref={refs.setFloating}
          data-floating-popup
          className="z-50"
          style={{
            ...floatingStyles,
            // Hide until positioned to prevent flash in top-left
            visibility: isPositioned ? 'visible' : 'hidden',
          }}
          onPointerLeave={(e) => {
            // Only close for mouse hover (not touch) and if not click-pinned
            if (e.pointerType === "mouse" && !isClickPinnedRef.current) {
              setSelectedItem(null);
              refs.setReference(null);
              selectedMarkerRef.current = null;
            }
          }}
        >
          <div className="rounded-xl shadow-xl px-4 py-3 min-w-[200px] border border-white/10" style={{ background: 'rgba(10, 10, 10, 0.75)', backdropFilter: 'blur(12px)' }}>
            {/* Status icon and label */}
            <div className="flex items-center gap-2 mb-2">
              <BridgeStatusIcon status={selectedItem.status} size={18} />
              <span
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: cardStatusColor(selectedItem.status) }}
              >
                {getStatusText(selectedItem.status)}
              </span>
            </div>
            {/* Bridge name */}
            <p className="font-semibold text-white text-sm">{selectedItem.name}</p>
            {/* Dynamic info text */}
            <p className="text-xs text-gray-300 mt-0.5">
              {getTranslatedStatusInfoText(tStatus, locale, selectedItem.status, selectedItem.prediction, selectedItem.lastUpdated, selectedItem.upcomingClosure)}
            </p>
            {/* Closures list */}
            {selectedItem.futureClosures.length > 0 && (
              <div className="mt-2 pt-2 border-t border-white/10">
                <p className="text-[10px] text-gray-500 tracking-wide">{t("closures")}</p>
                <ul>
                  {selectedItem.futureClosures.map((fc, idx) => (
                    <li key={idx} className="text-[10px] text-gray-500 leading-tight">
                      {formatClosureRange(tStatus, locale, fc.time, fc.endTime)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* Footer with region and last updated */}
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-white/10">
              <span className="text-[10px] text-gray-500">{selectedItem.region}</span>
              <span className="text-[10px] text-gray-500">
                {tStatus("changedAt", { time: formatLastUpdated(selectedItem.lastUpdated, locale) })}
              </span>
            </div>
            <FloatingArrow
              ref={setArrowElement}
              context={context}
              fill="rgba(10, 10, 10, 0.75)"
              width={16}
              height={8}
            />
          </div>
        </div>
      )}

      {/* Vessel popup card */}
      {selectedItem && selectedItem.type === "vessel" && (
        <div
          ref={refs.setFloating}
          data-floating-popup
          className="z-50"
          style={{
            ...floatingStyles,
            // Hide until positioned to prevent flash in top-left
            visibility: isPositioned ? 'visible' : 'hidden',
          }}
          onPointerLeave={(e) => {
            // Only close for mouse hover (not touch) and if not click-pinned
            if (e.pointerType === "mouse" && !isClickPinnedRef.current) {
              setSelectedItem(null);
              refs.setReference(null);
              selectedMarkerRef.current = null;
            }
          }}
        >
          <div className="rounded-xl shadow-xl px-4 py-3 min-w-[200px] max-w-[280px] border border-white/10" style={{ background: 'rgba(10, 10, 10, 0.75)', backdropFilter: 'blur(12px)' }}>
            <div className="flex items-center gap-2">
              {(() => {
                // the card's boat matches the map's: the bundled image off Apple devices
                const bundled = bundledVesselEmoji(selectedItem.emoji);
                return bundled ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a 14px icon from /public
                  <img src={bundled.src} alt="" style={{ width: bundled.width * 0.8, height: bundled.height * 0.8 }} className="-my-1 flex-shrink-0" />
                ) : (
                  <span className="text-sm flex-shrink-0">{selectedItem.emoji}</span>
                );
              })()}
              <p className="font-semibold text-white text-sm truncate capitalize">{selectedItem.name.toLowerCase()}</p>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-gray-500">{t("vesselType")}</dt>
              <dd className="text-gray-300">{selectedItem.typeName}</dd>
              <dt className="text-gray-500">{t("vesselHeading")}</dt>
              <dd className="text-gray-300">{selectedItem.heading != null ? `${Math.round(selectedItem.heading)}°` : "—"}</dd>
              <dt className="text-gray-500">{t("vesselSpeed")}</dt>
              <dd className="text-gray-300">{formatSpeed(selectedItem.speedKnots, t, locale)}</dd>
              {selectedItem.destination?.trim() && (
                <>
                  <dt className="text-gray-500">{t("vesselDest")}</dt>
                  <dd className="text-gray-300 truncate capitalize">{selectedItem.destination.trim().toLowerCase()}</dd>
                </>
              )}
              {selectedItem.dimensions && (
                <>
                  <dt className="text-gray-500">{t("vesselSize")}</dt>
                  <dd className="text-gray-300">{formatDimensions(selectedItem.dimensions)}</dd>
                </>
              )}
            </dl>
            {/* Footer with source and live "last seen" counter */}
            <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-white/10">
              {isAisHubSource(selectedItem.source) ? (
                <a
                  href={AISHUB_ATTRIBUTION.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-gray-400 underline-offset-2 hover:underline hover:text-white transition-colors"
                >
                  {AISHUB_ATTRIBUTION.text}
                </a>
              ) : (
                <span className="text-[10px] text-gray-500">{formatVesselSource(selectedItem.source, t)}</span>
              )}
              <span className="text-[10px] text-gray-500 tabular-nums">{t("secondsAgo", { seconds: vesselSecondsAgo })}</span>
            </div>
            <FloatingArrow
              ref={setArrowElement}
              context={context}
              fill="rgba(10, 10, 10, 0.75)"
              width={16}
              height={8}
            />
          </div>
        </div>
      )}

      {/* Group pin's list card: its bridges in the ring's order. A row zooms
          in until that bridge has its own pin, then opens its card. */}
      {selectedItem && selectedItem.type === "group" && (
        <div
          ref={refs.setFloating}
          data-floating-popup
          className="z-50"
          style={{
            ...floatingStyles,
            // Hide until positioned to prevent flash in top-left
            visibility: isPositioned ? 'visible' : 'hidden',
          }}
          onPointerLeave={(e) => {
            // Mouse hover only, not click-pinned; back onto its group pin keeps it open
            const markerEl = selectedMarkerRef.current;
            if (e.pointerType !== "mouse" || isClickPinnedRef.current || !markerEl) return;
            if (e.relatedTarget instanceof Node && markerEl.contains(e.relatedTarget)) return;
            closeHoverCardSoon(markerEl);
          }}
        >
          <div className="rounded-xl shadow-xl px-4 py-3 min-w-[200px] max-w-[min(320px,calc(100vw-24px))] border border-white/10" style={{ background: 'rgba(10, 10, 10, 0.75)', backdropFilter: 'blur(12px)' }}>
            <div className="divide-y divide-white/[0.06]">
              {groupBridges.map((bridge) => (
                <button
                  key={bridge.name}
                  type="button"
                  className="group flex w-full cursor-pointer items-center gap-2 py-[5px] text-left"
                  onClick={() => {
                    closeCard();
                    pinGroupsRef.current?.focusBridge(bridge.name);
                  }}
                >
                  <BridgeStatusIcon status={bridge.status} size={18} />
                  <span className="min-w-0 flex-1 break-words text-sm font-semibold leading-tight text-white decoration-white/35 underline-offset-2 group-hover:underline">
                    {bridge.name}
                  </span>
                  <span className={`flex-shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${GROUP_CHIP_CLASSES[bridge.status] ?? GROUP_CHIP_CLASSES.unknown}`}>
                    {getStatusText(bridge.status)}
                  </span>
                </button>
              ))}
            </div>
            {/* Footer with regions and what clicking the group does */}
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-white/10">
              <span className="text-[10px] text-gray-500">{groupRegions.join(" · ")}</span>
              <span className="text-[10px] text-gray-500">
                {selectedItem.splittable ? t("groupCardZoomHint") : t("groupCardOneCrossing", { count: groupBridges.length })}
              </span>
            </div>
            <FloatingArrow
              ref={setArrowElement}
              context={context}
              fill="rgba(10, 10, 10, 0.75)"
              width={16}
              height={8}
            />
          </div>
        </div>
      )}

      <style jsx global>{`
        .mapboxgl-ctrl-group {
          background: rgba(10, 10, 10, 0.8) !important;
          backdrop-filter: blur(8px);
          border: 1px solid rgba(255, 255, 255, 0.1) !important;
          border-radius: 12px !important;
          overflow: hidden;
        }
        .mapboxgl-ctrl-group button {
          background: transparent !important;
          border: none !important;
        }
        .mapboxgl-ctrl-group button:hover {
          background: rgba(255, 255, 255, 0.1) !important;
        }
        .mapboxgl-ctrl-group button .mapboxgl-ctrl-icon {
          filter: invert(1);
        }
        .mapboxgl-ctrl-attrib,
        .mapboxgl-ctrl-logo {
          display: none !important;
        }
        /* The compass only while the map is turned, as in the app; tapping it
           turns north back up. Desktop: under the +/- buttons. Phones: no zoom
           buttons (pinch), compass top-right under the header. */
        .mapboxgl-ctrl-compass {
          display: none !important;
        }
        .map-rotated .mapboxgl-ctrl-compass {
          display: block !important;
        }
        .mapboxgl-ctrl-top-right {
          display: none;
        }
        @media (max-width: 1023px) {
          .mapboxgl-ctrl-bottom-right .mapboxgl-ctrl-group {
            display: none !important;
          }
          .map-rotated .mapboxgl-ctrl-top-right {
            display: block;
            top: 82px;
          }
        }
        @keyframes vesselWake {
          0% {
            opacity: 1;
          }
          100% {
            opacity: 0;
            scale: 1.3;
          }
        }
      `}</style>
    </>
  );
}
