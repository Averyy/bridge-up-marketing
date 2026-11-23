"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useData } from "@/lib/useData";
import { Bridge, BridgePrediction, UpcomingClosure, FutureClosure, formatLastUpdated, getTranslatedStatusInfoText } from "@/lib/bridges";
import { Vessel, formatSpeed, formatDimensions, AISHUB_ATTRIBUTION, isAisHubSource } from "@/lib/boats";
import { useTranslations } from "next-intl";
import { BridgeStatusIcon, getStatusIconSvg, getWarningBadgeSvg } from "@/components/ui/BridgeStatusIcon";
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

type SelectedItem = SelectedBridge | SelectedVessel | null;

interface BridgeMapProps {
  focusedRegion?: string | null;
  onRegionClear?: () => void;
}

// Icon size for map markers (28px inside 30px container)
const MAP_CONTAINER_SIZE = 30;
const MAP_ICON_SIZE = 28;
const BADGE_SIZE = 12;

// How long a hover-opened vessel card survives after the mouse leaves its marker. The card
// sits 16px above the marker, so without this the card closed while the cursor crossed the
// gap and its AISHub attribution link could only be reached by click-pinning first.
const VESSEL_HOVER_CLOSE_GRACE_MS = 200;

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
  renderedKey: string;
  baseScale: number;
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
    heading: vessel.heading,
    source: vessel.source,
    lastSeen: vessel.lastSeen,
    lng: vessel.lng,
    lat: vessel.lat,
  };
}

// Draw the status icon (and closing-soon warning badge) inside a bridge pin
function renderBridgePin(pin: HTMLDivElement, status: Bridge["status"]): void {
  pin.innerHTML = getStatusIconSvg(status, MAP_ICON_SIZE);

  // Add warning badge for closingSoon (positioned at icon's bottom-right)
  if (status === "closingSoon") {
    const badge = document.createElement("div");
    badge.style.cssText = `
      position: absolute;
      bottom: 1px;
      right: 1px;
      width: ${BADGE_SIZE}px;
      height: ${BADGE_SIZE}px;
      display: flex;
      align-items: center;
      justify-content: center;
    `;
    badge.innerHTML = getWarningBadgeSvg(BADGE_SIZE);
    pin.appendChild(badge);
  }
}

// Fields that affect a vessel marker's DOM; unchanged key = skip re-render
// (also keeps the wake animation from restarting on every update)
function vesselRenderKey(
  vessel: Vessel,
  isClosestToClosingSoon: boolean,
  isClosestToClosed: boolean
): string {
  return `${vessel.emoji}|${vessel.speedKnots}|${vessel.heading ?? vessel.course ?? 0}|${isClosestToClosingSoon}|${isClosestToClosed}`;
}

// Firefox (Gecko) misplaces color emoji glyphs under CSS transforms: the
// glyph bitmap's bearing is not transformed together with the text box, so a
// rotated/flipped emoji drifts out of the marker circle in an angle-dependent
// direction (Chrome/Safari transform the final glyph raster and are fine).
// Pre-rendering the glyph to an ink-centered bitmap once and transforming the
// <img> instead renders identically in all engines.
const vesselEmojiImageCache = new Map<string, { url: string; aspect: number }>();

function getVesselEmojiImage(emoji: string): { url: string; aspect: number } | null {
  const cached = vesselEmojiImageCache.get(emoji);
  if (cached) return cached;

  const font = '64px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  const canvas = document.createElement("canvas");
  const measureCtx = canvas.getContext("2d");
  if (!measureCtx) return null;
  measureCtx.font = font;
  const metrics = measureCtx.measureText(emoji);
  const inkWidth = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight);
  const inkHeight = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent);
  if (!(inkWidth > 0) || !(inkHeight > 0)) return null;

  // Size the canvas to the glyph's ink bounds so the visible pixels are
  // exactly centered — the em box is not (that off-center ink is what made
  // the Firefox misplacement so visible).
  const pad = 2;
  canvas.width = inkWidth + pad * 2;
  canvas.height = inkHeight + pad * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.font = font; // resizing the canvas resets its state
  ctx.fillText(emoji, pad + metrics.actualBoundingBoxLeft, pad + metrics.actualBoundingBoxAscent);

  const entry = { url: canvas.toDataURL(), aspect: canvas.width / canvas.height };
  vesselEmojiImageCache.set(emoji, entry);
  return entry;
}

// Render (or re-render) a vessel marker's inner circle: border, emoji with
// heading rotation, and animated wake dots. Returns the base scale so hover
// handlers can restore it.
function renderVesselInner(
  inner: HTMLDivElement,
  vessel: Vessel,
  isClosestToClosingSoon: boolean,
  isClosestToClosed: boolean
): number {
  const isHighlighted = isClosestToClosingSoon || isClosestToClosed;
  // Speed tiers: <0.5 knot = stationary, 0.5-2 = slow, 2-4 = moderate, 4+ = fast
  const isMoving = vessel.speedKnots >= 0.5;
  // Boats closest to closing-soon or closed bridges stay fully visible (likely waiting)
  const isActive = isMoving || isHighlighted;

  // Border style: dashed yellow for closing-soon (priority), dashed red for closed
  let borderStyle = "1px solid rgba(255, 255, 255, 0.15)";
  if (isClosestToClosingSoon) {
    borderStyle = "1px dashed #FBBF24"; // Dashed yellow
  } else if (isClosestToClosed) {
    borderStyle = "1px dashed #EF4444"; // Dashed red
  }

  inner.style.cssText = `
    width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #000;
    border: ${borderStyle};
    border-radius: 50%;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    transition: transform 0.15s ease;
    position: relative;
    opacity: ${isActive ? 1 : 0.7};
    transform: scale(${isActive ? 1 : 0.85});
  `;
  inner.replaceChildren();

  // EMOJI DIRECTION:
  // Emojis face LEFT (270°/West) by default
  // AIS heading: 0° = North, 90° = East, 180° = South, 270° = West
  // When heading is on the right side (1°-179°), we flip horizontally to avoid upside-down emoji
  const heading = vessel.heading ?? vessel.course ?? 0;

  // Right side of compass (heading toward East) - flip emoji and adjust rotation
  const isRightSide = heading > 0 && heading < 180;
  const scaleX = isRightSide ? -1 : 1;
  // Flipped emoji faces right, so rotation = heading - 90
  // Non-flipped emoji faces left, so rotation = heading + 90
  const emojiRotation = isRightSide ? heading - 90 : heading + 90;

  // Order matters: rotate() then scaleX() means flip happens first, then rotation
  // This ensures rotation behaves normally on the already-flipped emoji
  const emojiImage = getVesselEmojiImage(vessel.emoji);
  if (emojiImage) {
    // 16px matches the ink size the 12px text glyph had
    const size = 16;
    const width = emojiImage.aspect >= 1 ? size : size * emojiImage.aspect;
    const height = emojiImage.aspect >= 1 ? size / emojiImage.aspect : size;
    const emojiEl = document.createElement("img");
    emojiEl.src = emojiImage.url;
    emojiEl.alt = vessel.typeName ?? "";
    emojiEl.draggable = false;
    emojiEl.style.cssText = `
      width: ${width.toFixed(1)}px;
      height: ${height.toFixed(1)}px;
      display: block;
      transform: rotate(${emojiRotation}deg) scaleX(${scaleX});
      position: relative;
      z-index: 2;
      pointer-events: none;
    `;
    inner.appendChild(emojiEl);
  } else {
    // Fallback: plain text glyph (previous behavior)
    const emojiEl = document.createElement("span");
    emojiEl.textContent = vessel.emoji;
    emojiEl.style.cssText = `
      display: block;
      font-size: 12px;
      line-height: 1;
      transform: rotate(${emojiRotation}deg) scaleX(${scaleX});
      position: relative;
      z-index: 2;
    `;
    inner.appendChild(emojiEl);
  }

  // WAKE DIRECTION:
  // Wake appears BEHIND the boat (opposite to travel direction)
  // Boat travels toward heading H, wake trails at H + 180°
  // Convert to CSS coordinates: 0° = right, 90° = down
  // CSS angle = compass angle - 90° (since CSS 0° is East, compass 0° is North)
  // Wake CSS angle = (heading + 180) - 90 = heading + 90
  //
  // Speed tiers for wake dots:
  // < 0.5 knot: no wake (stationary)
  // 0.5-2 knots: 1 dot
  // 2-4 knots: 2 dots
  // 4+ knots: 3 dots
  if (isMoving) {
    const wakeCssAngle = (heading + 90) * Math.PI / 180;
    const speed = vessel.speedKnots;
    const wakeDots = speed >= 4 ? 3 : speed >= 2 ? 2 : 1;
    // Faster boats = faster animation (1.2s slow, 0.9s medium, 0.6s fast)
    const animDuration = speed >= 4 ? 0.6 : speed >= 2 ? 0.9 : 1.2;
    const animDelay2 = animDuration * 0.3; // Stagger at ~30% of duration
    const animDelay3 = animDuration * 0.6; // Stagger at ~60% of duration

    // First wake dot (closest to boat)
    const wakeX1 = Math.cos(wakeCssAngle) * 12;
    const wakeY1 = Math.sin(wakeCssAngle) * 12;
    const wake1 = document.createElement("div");
    wake1.className = "vessel-wake";
    wake1.style.cssText = `
      position: absolute;
      width: 5px;
      height: 5px;
      background: rgba(120, 180, 255, 0.9);
      border-radius: 50%;
      top: 50%;
      left: 50%;
      transform: translate(calc(-50% + ${wakeX1}px), calc(-50% + ${wakeY1}px));
      animation: vesselWake ${animDuration}s ease-out infinite;
      z-index: 1;
      pointer-events: none;
    `;
    inner.appendChild(wake1);

    // Second wake dot (medium distance)
    if (wakeDots >= 2) {
      const wakeX2 = Math.cos(wakeCssAngle) * 17;
      const wakeY2 = Math.sin(wakeCssAngle) * 17;
      const wake2 = document.createElement("div");
      wake2.className = "vessel-wake";
      wake2.style.cssText = `
        position: absolute;
        width: 4px;
        height: 4px;
        background: rgba(120, 180, 255, 0.7);
        border-radius: 50%;
        top: 50%;
        left: 50%;
        transform: translate(calc(-50% + ${wakeX2}px), calc(-50% + ${wakeY2}px));
        animation: vesselWake ${animDuration}s ease-out infinite ${animDelay2}s;
        z-index: 1;
        pointer-events: none;
      `;
      inner.appendChild(wake2);
    }

    // Third wake dot (furthest from boat)
    if (wakeDots >= 3) {
      const wakeX3 = Math.cos(wakeCssAngle) * 22;
      const wakeY3 = Math.sin(wakeCssAngle) * 22;
      const wake3 = document.createElement("div");
      wake3.className = "vessel-wake";
      wake3.style.cssText = `
        position: absolute;
        width: 3px;
        height: 3px;
        background: rgba(120, 180, 255, 0.5);
        border-radius: 50%;
        top: 50%;
        left: 50%;
        transform: translate(calc(-50% + ${wakeX3}px), calc(-50% + ${wakeY3}px));
        animation: vesselWake ${animDuration}s ease-out infinite ${animDelay3}s;
        z-index: 1;
        pointer-events: none;
      `;
      inner.appendChild(wake3);
    }
  }

  return isActive ? 1 : 0.85;
}

export default function BridgeMap({ focusedRegion, onRegionClear }: BridgeMapProps) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<mapboxgl.Map | null>(null);
  const bridgeMarkersRef = useRef<Map<string, BridgeMarkerEntry>>(new Map());
  const vesselMarkersRef = useRef<Map<number, VesselMarkerEntry>>(new Map());
  const lastAppliedRegionRef = useRef<string | null>(null);
  const isProgrammaticMoveRef = useRef(false);
  const onRegionClearRef = useRef(onRegionClear);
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

  // Keep callback ref up to date
  useEffect(() => {
    onRegionClearRef.current = onRegionClear;
  }, [onRegionClear]);

  // Track mobile breakpoint for floating UI positioning
  useEffect(() => {
    const updateMobile = () => setIsMobile(window.innerWidth < 1024);
    updateMobile(); // Set initial value
    window.addEventListener("resize", updateMobile);
    return () => window.removeEventListener("resize", updateMobile);
  }, []);

  // Get responsible vessel MMSIs from bridge data (backend-provided)
  const getResponsibleVesselIds = useCallback((): { closingSoon: Set<number>; closed: Set<number> } => {
    const closingSoonIds = new Set<number>();
    const closedIds = new Set<number>();

    bridges.forEach(bridge => {
      if (bridge.responsibleVesselMmsi === null) return;

      if (bridge.status === "closingSoon") {
        closingSoonIds.add(bridge.responsibleVesselMmsi);
      } else if (bridge.status === "closed" || bridge.status === "closing") {
        closedIds.add(bridge.responsibleVesselMmsi);
      }
    });

    return { closingSoon: closingSoonIds, closed: closedIds };
  }, [bridges]);

  // Initialize map
  useEffect(() => {
    if (map.current || !mapContainer.current) return;

    mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";

    map.current = new mapboxgl.Map({
      container: mapContainer.current,
      style: process.env.NEXT_PUBLIC_MAPBOX_STYLE || "mapbox://styles/mapbox/dark-v11",
      center: [-76.5, 44.0],
      zoom: 6,
      pitch: 0,
      bearing: 0,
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
            prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || "2";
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

      // Navigation controls
      map.current.addControl(
        new mapboxgl.NavigationControl({ showCompass: false }),
        "bottom-right"
      );

      // Vessel tracking bounding boxes visualization
      // Welland Canal bounding box (~20km buffer)
      map.current.addSource("welland-bbox", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { name: "Welland Canal" },
          geometry: {
            type: "Polygon",
            coordinates: [[
              [-79.40, 42.70],
              [-79.05, 42.70],
              [-79.05, 43.40],
              [-79.40, 43.40],
              [-79.40, 42.70],
            ]],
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
          "line-dasharray": [4, 2],
        },
      });

      // Montreal South Shore bounding box (~25km buffer)
      map.current.addSource("montreal-bbox", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: { name: "Montreal South Shore" },
          geometry: {
            type: "Polygon",
            coordinates: [[
              [-74.35, 45.05],
              [-73.20, 45.05],
              [-73.20, 45.70],
              [-74.35, 45.70],
              [-74.35, 45.05],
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
          "line-dasharray": [4, 2],
        },
      });
    });

    const bridgeMarkers = bridgeMarkersRef.current;
    const vesselMarkers = vesselMarkersRef.current;
    return () => {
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

    bridges.forEach((bridge: Bridge) => {
      seen.add(bridge.name);

      const existing = entries.get(bridge.name);
      if (existing) {
        // Update in place: refresh handler data, redraw the icon only when
        // the status changed, move the marker only if coordinates changed
        existing.data = bridge;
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
      el.style.cssText = `
        width: ${MAP_CONTAINER_SIZE}px;
        height: ${MAP_CONTAINER_SIZE}px;
        cursor: pointer;
      `;

      const pin = document.createElement("div");
      pin.className = "bridge-marker-pin";

      // Dark circle container with thin dark gray border
      pin.style.cssText = `
        width: ${MAP_CONTAINER_SIZE}px;
        height: ${MAP_CONTAINER_SIZE}px;
        border-radius: 50%;
        background-color: #0A0A0A;
        border: 1px solid #1a1a1a;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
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
        pin.style.boxShadow = "0 2px 8px rgba(0, 0, 0, 0.4)";
      });

      // Create marker - bridges have higher z-index than vessels
      const marker = new mapboxgl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([bridge.lng, bridge.lat])
        .addTo(map.current!);

      // Set higher z-index for bridge markers
      const markerEl = marker.getElement();
      markerEl.style.zIndex = "2";

      // Store original z-index for restoration
      markerEl.dataset.originalZIndex = "2";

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
          markerEl.style.zIndex = "2"; // Reset z-index
        } else {
          // Reset previous marker's z-index
          if (selectedMarkerRef.current) {
            const prevMarker = selectedMarkerRef.current.closest('.mapboxgl-marker') as HTMLElement;
            if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || "2";
          }
          refs.setReference(el);
          isClickPinnedRef.current = true; // Mark as click-opened
          selectedMarkerRef.current = el;
          markerEl.style.zIndex = "10"; // Bring to front
          setSelectedItem(toSelectedBridge(entry.data));
        }
      });

      // Hover handlers using Pointer Events (pointerType distinguishes mouse vs touch)
      el.addEventListener("pointerenter", (e: PointerEvent) => {
        // Only handle mouse hover, not touch (touch uses click to toggle)
        if (e.pointerType !== "mouse") return;

        // Bring marker to front on hover
        markerEl.style.zIndex = "10";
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
          markerEl.style.zIndex = "2";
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectedItem intentionally excluded: only re-checked when data updates
  }, [bridges, mapLoaded, refs]);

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
      const renderedKey = vesselRenderKey(vessel, isClosestToClosingSoon, isClosestToClosed);

      const existing = entries.get(vessel.mmsi);
      if (existing) {
        // Update in place: refresh handler data, redraw the inner circle only
        // when a visual field changed, move the marker if it moved
        existing.data = vessel;
        if (existing.renderedKey !== renderedKey) {
          existing.baseScale = renderVesselInner(existing.inner, vessel, isClosestToClosingSoon, isClosestToClosed);
          existing.renderedKey = renderedKey;
        }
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
      const baseScale = renderVesselInner(inner, vessel, isClosestToClosingSoon, isClosestToClosed);
      el.appendChild(inner);

      // Create marker - vessels have lower z-index than bridges
      const marker = new mapboxgl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([vessel.lng, vessel.lat])
        .addTo(map.current!);

      // Set lower z-index for vessel markers
      const markerEl = marker.getElement();
      markerEl.style.zIndex = "1";

      // Store original z-index for restoration
      markerEl.dataset.originalZIndex = "1";

      // Entry is shared with the handlers below so they always read the
      // latest vessel data, not the values from when the marker was created
      const entry: VesselMarkerEntry = { marker, el, inner, data: vessel, renderedKey, baseScale };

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
          markerEl.style.zIndex = "1"; // Reset z-index
        } else {
          // Reset previous marker's z-index
          if (selectedMarkerRef.current) {
            const prevMarker = selectedMarkerRef.current.closest('.mapboxgl-marker') as HTMLElement;
            if (prevMarker) prevMarker.style.zIndex = prevMarker.dataset.originalZIndex || "1";
          }
          refs.setReference(el);
          isClickPinnedRef.current = true; // Mark as click-opened
          selectedMarkerRef.current = el;
          markerEl.style.zIndex = "10"; // Bring to front
          setSelectedItem(toSelectedVessel(entry.data));
        }
      });

      // Hover handlers using Pointer Events (pointerType distinguishes mouse vs touch)
      el.addEventListener("pointerenter", (e: PointerEvent) => {
        // Only handle mouse hover, not touch (touch uses click to toggle)
        if (e.pointerType !== "mouse") return;

        // Bring marker to front on hover
        markerEl.style.zIndex = "10";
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
          markerEl.style.zIndex = "1";
        }
        // Only close on mouseleave if not click-pinned. Wait a moment first so the cursor
        // can cross the gap into the card (see VESSEL_HOVER_CLOSE_GRACE_MS); once it's on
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
            }, VESSEL_HOVER_CLOSE_GRACE_MS);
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
        selectedItem.heading !== freshVessel.heading ||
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
          heading: freshVessel.heading,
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

    // Close any open popup - intentional: popup should close when switching regions
     
    setSelectedItem(null);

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

    // Padding: desktop has large region cards at bottom, mobile has small pills
    // Mobile also shifts view north for St. Catharines (less bottom padding)
    const padding = isMobile
      ? { top: 120, bottom: focusedRegion === "st-catharines" ? 80 : 100, left: 40, right: 40 }
      : { top: 160, bottom: 320, left: 80, right: 80 };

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
  }, [focusedRegion, bridges]);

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

  const getStatusTextColor = (status: string): string => {
    // Using spec hex colors
    switch (status) {
      case "open":
      case "closingSoon":
        return "text-[#30D158]";
      case "closed":
      case "closing":
      case "construction":
        return "text-[#FF453A]";
      case "opening":
        return "text-[#FFD60A]";
      default:
        return "text-[#98989D]";
    }
  };

  return (
    <>
      <div ref={mapContainer} className="w-full h-full" />

      {/* Loading overlay */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--dark-bg)]/50 backdrop-blur-sm">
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
            {/* Status with Phosphor icon */}
            <div className="flex items-center gap-2 mb-2">
              <div style={selectedItem.status === "closingSoon" ? { transform: "translateY(3px)" } : undefined}>
                <BridgeStatusIcon status={selectedItem.status} size={18} />
              </div>
              <span className={`text-xs font-semibold uppercase tracking-wide ${getStatusTextColor(selectedItem.status)}`}>
                {getStatusText(selectedItem.status)}
              </span>
            </div>
            {/* Bridge name */}
            <p className="font-semibold text-white text-sm">{selectedItem.name}</p>
            {/* Dynamic info text */}
            <p className="text-xs text-gray-300 mt-0.5">
              {getTranslatedStatusInfoText(tStatus, selectedItem.status, selectedItem.prediction, selectedItem.lastUpdated, selectedItem.upcomingClosure)}
            </p>
            {/* Closures list */}
            {selectedItem.futureClosures.length > 0 && (
              <div className="mt-2 pt-2 border-t border-white/10">
                <p className="text-[10px] text-gray-500 tracking-wide">{t("closures")}</p>
                <ul>
                  {selectedItem.futureClosures.map((fc, idx) => (
                    <li key={idx} className="text-[10px] text-gray-500 leading-tight">
                      {fc.formattedTimeRange}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {/* Footer with region and last updated */}
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-white/10">
              <span className="text-[10px] text-gray-500">{selectedItem.region}</span>
              <span className="text-[10px] text-gray-500">
                {tStatus("changedAt", { time: formatLastUpdated(selectedItem.lastUpdated) })}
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
              <span className="text-sm flex-shrink-0">{selectedItem.emoji}</span>
              <p className="font-semibold text-white text-sm truncate capitalize">{selectedItem.name.toLowerCase()}</p>
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-1 text-xs">
              <dt className="text-gray-500">{t("vesselType")}</dt>
              <dd className="text-gray-300">{selectedItem.typeName}</dd>
              <dt className="text-gray-500">{t("vesselHeading")}</dt>
              <dd className="text-gray-300">{selectedItem.heading != null ? `${Math.round(selectedItem.heading)}°` : "N/A"}</dd>
              <dt className="text-gray-500">{t("vesselSpeed")}</dt>
              <dd className="text-gray-300">{formatSpeed(selectedItem.speedKnots)}</dd>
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
                <span className="text-[10px] text-gray-500">{selectedItem.source}</span>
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
        /* Hide zoom controls on mobile */
        @media (max-width: 1023px) {
          .mapboxgl-ctrl-group {
            display: none !important;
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
