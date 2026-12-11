// Group pins: bridge pins that would overlap by more than 40% of a disc draw
// as one pin in the middle of their bridges, split again once they'd overlap
// by less than 25% (pinGroupLayout.ts has the rules). A group pin is the
// status ring cut into one arc per bridge, each in that bridge's status
// colour, with the number of bridges in the middle. Hovering one shows its
// list of bridges (BridgeMap draws the card); clicking zooms in until every
// bridge has its own pin with a gap between them (Kahnawake CP 7A/7B, about
// 9 m apart, part at about zoom 17.8), or shows the list for bridges that
// would need more zoom than MAX_CLICK_ZOOM to part.
//
// Joining and splitting animate for 200 ms: pins slide in to the group's
// middle under the group pin or out from under it to their bridges, and the
// face turns into the new one. Nothing is ever see-through or blank, and two
// different counts never show at once. Outside those 200 ms every bridge pin
// is exactly on its bridge and every group pin exactly in the middle of its
// bridges.
//
// Mapbox owns each marker wrapper's transform, opacity and pointer-events, so
// bridge pins are hidden with the wrapper's `visibility` and moved with the
// inner disc's own `translate` and `scale` properties (which compose with the
// hover's `transform`). Group pins are Mapbox markers too, so Mapbox places
// them exactly like the bridge pins. Boats are left alone.

import mapboxgl from "mapbox-gl";
import type { Bridge } from "@/lib/bridges";
import { getStatusIconColor, getStatusIconSvg } from "@/components/ui/BridgeStatusIcon";
import { STATUS_ICON_VIEWBOX } from "@/components/ui/statusIconArtwork";
import {
  type Arc,
  type LngLat,
  type Point,
  groupCentre,
  groupPins,
  lerpArcs,
  mercator,
  pairRotation,
  pinScale,
  routeOrder,
  zoomToSeparate,
  zoomToSeparateAll,
} from "./pinGroupLayout";

type Status = Bridge["status"];

/** A bridge pin, as BridgeMap draws it */
export interface PinBridge {
  /** Stable identity (BridgeMap's marker key) */
  id: string;
  lng: number;
  lat: number;
  status: Status;
  /** The marker's element (Mapbox positions it) */
  element: HTMLElement;
  /** The disc inside it */
  pin: HTMLElement;
}

/** A group pin, for its list card */
export interface PinGroup {
  /** The group pin's element (the card's anchor) */
  element: HTMLElement;
  /** Its bridges in the ring's order, clockwise from 12 o'clock */
  bridgeIds: string[];
  /** Zooming in splits it (else clicking it shows the list) */
  splittable: boolean;
}

/** Room to keep clear around bridges the map zooms to (px from each edge) */
export interface FramePadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface BridgePinGroupsOptions {
  /** The status icon's size inside a pin (a % of the disc), as BridgeMap draws it */
  iconSize: string;
  /** Bridge pins' z-index; group pins share it */
  zIndex: string;
  /** What to keep clear when zooming to bridges (header, region cards or chips) */
  framePadding(): FramePadding;
  /** Accessible name of a group pin; `bridges` in the ring's order */
  groupLabel(bridges: { id: string; status: Status }[], splittable: boolean): string;
  /** The mouse entered or left a group pin */
  onGroupHover(group: PinGroup, hovering: boolean, event: PointerEvent): void;
  /** A group pin was clicked or activated from the keyboard. A splittable group then zooms in. */
  onGroupClick(group: PinGroup): void;
  /** A group pin's bridges changed, or (null) it is no longer a group pin */
  onGroupChange(element: HTMLElement, group: PinGroup | null): void;
  /** A bridge's own pin was hidden in a group: a card open on it would point at nothing */
  onBridgeHidden(id: string): void;
  /** focusBridge() has brought this bridge into view: open its card */
  onBridgeFocus(id: string): void;
}

export interface BridgePinGroups {
  /** The bridge pins now (call on every data update) */
  update(bridges: PinBridge[]): void;
  /** Zoom in until the bridge has its own pin with a gap round it (if it ever does), then call onBridgeFocus */
  focusBridge(id: string): void;
  /** Drop any group-click or list-row zoom still in progress (BridgeMap calls this before moving the camera itself) */
  cancelMotion(): void;
  /** Remove the group pins and put every bridge pin back as it was */
  destroy(): void;
}

const ANIM_MS = 200; // joining and splitting
const SWAP_MS = 0.7 * ANIM_MS; // a face turning into another
const BIG_TURN_DEG = 100; // a face change that would spin the ring further than this cross-fades instead
// Bridges needing more zoom than this to part stay a group, and its click shows the list.
// 19 lets the Kahnawake rail bridges (about 9 m apart) part at about zoom 17.8 (18 on touch).
const MAX_CLICK_ZOOM = 19;
const CLICK_GAP_PX = 6; // clicking a group zooms until its pins are this far apart
// A stopped click zoom (a touch stops the camera) can still be carried on by
// a second tap this long after it was due to end: a slow device's frames can
// run late, so the camera is mid-zoom past the planned end
const DOUBLE_TAP_GRACE_MS = 300;
const ZOOM_IN_MS = 600; // a click or list row zooming in
const SLIDE_MS = 300; // the straight slide first, when the bridges need moving into the clear

// What a status looks like on a pin: Closing shares Closed's icon and colour
const LOOK: Record<Status, string> = {
  open: "open",
  closed: "closed",
  closing: "closed",
  closingSoon: "closingSoon",
  opening: "opening",
  construction: "construction",
  unknown: "unknown",
};

// A bridge's arc is its status colour at full strength. Closing soon is its
// warning triangle's colour, solid (never half green, half yellow).
const arcColor = (status: Status): string =>
  status === "closingSoon" ? "var(--status-warning-triangle)" : getStatusIconColor(status);

// ---- the cut ring, drawn in the status icons' own coordinates so it sits
// exactly where a pin's status ring is
const [VB_X, VB_Y, VB_W, VB_H] = STATUS_ICON_VIEWBOX.split(" ").map(Number);
const RING_CX = +(VB_X + VB_W / 2).toFixed(4); // the ring is centred in the icon box
const RING_CY = +(VB_Y + VB_H / 2).toFixed(4);
const RING_OUT = 49.79; // the status ring's edges in the icon artwork
const RING_IN = 41.5;
const RING_MID = (RING_OUT + RING_IN) / 2;
const RING_WIDTH = RING_OUT - RING_IN;
const ARC_GAP_PX = 1.8; // visible gap at each cut, on screen

const ringPoint = (deg: number, r: number): string => {
  const t = (deg * Math.PI) / 180;
  return `${(RING_CX + r * Math.sin(t)).toFixed(3)} ${(RING_CY - r * Math.cos(t)).toFixed(3)}`;
};
const ringRotation = (deg: number): string => `rotate(${deg.toFixed(2)} ${RING_CX} ${RING_CY})`;

// The arcs as round-capped strokes. `unitsPerPx`: icon units per screen pixel.
function arcsMarkup(arcs: readonly Arc[], unitsPerPx: number): string {
  // the round caps eat into the gap
  const gapDeg = (((ARC_GAP_PX * unitsPerPx + RING_WIDTH) / RING_MID) * 180) / Math.PI;
  let markup = "";
  for (const arc of arcs) {
    const a0 = arc.u0 * 360, a1 = arc.u1 * 360, span = a1 - a0;
    if (span < 0.05) continue;
    let width = RING_WIDTH, b0 = a0 + gapDeg / 2, b1 = a1 - gapDeg / 2;
    // an arc too short for its gaps (one growing in or shrinking away) is a
    // dot that grows or shrinks
    if (b1 - b0 < 0.2) {
      width = RING_WIDTH * Math.min(1, span / gapDeg);
      b0 = (a0 + a1) / 2 - 0.1;
      b1 = b0 + 0.2;
    }
    markup += `<path d="M${ringPoint(b0, RING_MID)}A${RING_MID} ${RING_MID} 0 ${b1 - b0 > 180 ? 1 : 0} 1 ${ringPoint(b1, RING_MID)}" fill="none" stroke-linecap="round" stroke-width="${width.toFixed(2)}" style="stroke:${arc.color}"/>`;
  }
  return markup;
}

// ---- easing and angles
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => x * x * (3 - 2 * x);
const easeInOut = (p: number): number => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const easeOutCubic = (p: number): number => 1 - Math.pow(1 - p, 3);
// signed shortest turn from a to b, degrees (-180..180)
const angleDiff = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;
const lerpAngle = (a: number, b: number, t: number): number => a + angleDiff(a, b) * t;
const lerpLngLat = (a: LngLat, b: LngLat, t: number): LngLat => ({
  lng: a.lng + (b.lng - a.lng) * t,
  lat: a.lat + (b.lat - a.lat) * t,
});
const sameLngLat = (a: LngLat, b: LngLat): boolean => Math.abs(a.lng - b.lng) < 1e-11 && Math.abs(a.lat - b.lat) < 1e-11;

// ---- state
interface Item {
  n: number; // index, for keys and tie-breaks
  id: string;
  ll: LngLat;
  status: Status;
  el: HTMLElement;
  pin: HTMLElement;
  shown: Record<string, string>; // styles last written
}

interface Glide {
  from: LngLat;
  t0: number;
}

// On its way out: a pin sliding under a group ("hide"), a group disc sliding
// under another ("remove"), or a group disc gliding to one of its bridges and
// turning into that bridge's own pin ("reveal", which then takes over)
interface Dying {
  to: LngLat;
  end: "hide" | "remove" | "reveal";
  tEnd: number;
  pin: Item | null;
}

interface PinRec {
  kind: "pin";
  key: string;
  item: Item;
  members: Item[];
  live: boolean; // drawn as a single pin (else hidden in a group)
  glide: Glide | null;
  dying: Dying | null;
  waitFor: GroupRec | null; // a group disc still turning into this pin
}

type Face =
  | { kind: "icon"; item: Item; sig: string }
  | { kind: "ring"; n: number; pair: [Item, Item] | null; arcs: { id: number; status: Status }[]; sig: string };

interface GroupRec {
  kind: "group";
  key: string;
  members: Item[];
  centre: LngLat; // where it sits: the middle of its bridges
  live: boolean;
  glide: Glide | null;
  dying: Dying | null;
  removed: boolean;
  marker: mapboxgl.Marker;
  wrap: HTMLDivElement;
  disc: HTMLDivElement;
  faceEl: HTMLSpanElement;
  faceOld: HTMLSpanElement; // the previous face, fading out on top
  face: Face | null;
  swap: { t0: number; oldCount: HTMLElement | null; morph: boolean; oldKind: Face["kind"] } | null;
  arcAnim: { t0: number; from: Arc[]; to: Arc[]; nFrom: number; nTo: number; rotFrom: number; q: number | null } | null;
  arcsShown: Arc[] | null;
  arcsTarget: Arc[];
  arcsG: SVGGElement | null;
  countEl: HTMLSpanElement | null;
  rot: number | null; // ring turn written to the DOM
  rotShown: number | null; // ring turn drawn now
  shown: Record<string, string>;
}

type Rec = PinRec | GroupRec;

const pinKey = (it: Item): string => `p:${it.n}`;
const memberKey = (ms: readonly Item[]): string =>
  ms.length === 1 ? pinKey(ms[0]) : `g:${ms.map((m) => m.n).sort((a, b) => a - b).join(",")}`;

// Write a style only when it changes (this runs on every map move)
function setStyle(el: HTMLElement, prop: string, value: string, shown: Record<string, string>, key: string): void {
  if (shown[key] === value) return;
  el.style.setProperty(prop, value);
  shown[key] = value;
}

export function createBridgePinGroups(map: mapboxgl.Map, options: BridgePinGroupsOptions): BridgePinGroups {
  const iconBox = parseFloat(options.iconSize) / 100;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const now = (): number => performance.now();
  let dead = false;
  let items: Item[] = [];
  const els = new Map<string, Rec>(); // live elements by member key; ones on their way out by "d:<n>"
  const groupOf = new Map<number, string>(); // item -> its group's key, for the split hysteresis
  let disc = 34; // pin diameter in px (globals.css: 34 with a mouse, 38 on touch)
  let retiredCount = 0;
  let raf = 0;
  let pendingMoveEnd: (() => void) | null = null;
  const timers = new Set<number>();

  const later = (fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!dead) fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: number): void => {
    clearTimeout(id);
    timers.delete(id);
  };
  const pinRec = (it: Item): PinRec => els.get(pinKey(it)) as PinRec;
  // World pixels (512 px tiles at zoom 0)
  const world = (it: Item): Point => {
    const m = mercator(it.ll);
    return { x: m.x * 512, y: m.y * 512 };
  };
  // A group click's zoom: until when it runs, its camera, and the bridges it
  // is for. A second click or tap on those bridges meanwhile (a double-tap)
  // carries it on rather than starting another; a pan or wheel ends it.
  let clickZoomUntil = 0;
  let clickPlan: { anchor: LngLat; zoom: number; spread: readonly Item[] } | null = null;
  let clickBridges: ReadonlySet<string> = new Set();
  let clickToken = 0;
  const endClickZoom = (): void => {
    clickZoomUntil = 0;
    clickPlan = null;
    clickToken++;
  };
  // A pinch ends it too (our own zooms carry a click or key event, never a touch)
  // (Mapbox's types omit originalEvent on this event, but it is passed through)
  const onZoomStart = (e: object): void => {
    if ((e as { originalEvent?: Event }).originalEvent?.type.startsWith("touch")) endClickZoom();
  };
  // Mapbox reads a double-tap from raw touches (no dblclick event to stop), so
  // a second tap on a group would add its own +1 zoom on top of the click's
  // camera. Its double-click/tap zoom is off while a group click zooms; every
  // group click extends that.
  let doubleTapZoomHeld = false;
  let releaseTimer = 0;
  function holdDoubleTapZoom(ms: number): void {
    if (!doubleTapZoomHeld) {
      if (!map.doubleClickZoom.isEnabled()) return;
      doubleTapZoomHeld = true;
      map.doubleClickZoom.disable();
    }
    if (releaseTimer) cancel(releaseTimer);
    releaseTimer = later(releaseDoubleTapZoom, ms + 400);
  }
  function releaseDoubleTapZoom(): void {
    releaseTimer = 0;
    if (!doubleTapZoomHeld) return;
    doubleTapZoomHeld = false;
    map.doubleClickZoom.enable();
  }
  // A list row's pending card (focusBridge): any later press or wheel on the
  // map, or another row, cancels it, so a stale card never opens over what the
  // user did next
  let focusToken = 0;
  const cancelFocus = (): void => {
    focusToken++;
  };
  const container = map.getContainer();
  container.addEventListener("pointerdown", cancelFocus, true);
  // Is a click on these bridges the second click or tap of a double-tap,
  // while the first one's zoom still runs?
  const continuesClickZoom = (bridges: readonly Item[]): boolean =>
    now() < clickZoomUntil && !!clickPlan && bridges.length > 0 && bridges.every((m) => clickBridges.has(m.id));
  // ...or on the empty map between its pins as they spread out (within their
  // bounds, padded by half a pin and the gap)
  const inSpread = (e: MouseEvent | PointerEvent): boolean => {
    if (!clickPlan || e.target !== map.getCanvas() || !continuesClickZoom(clickPlan.spread)) return false;
    const box = container.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const pts = clickPlan.spread.map((m) => map.project(m.ll));
    const r = disc / 2 + CLICK_GAP_PX;
    return (
      x >= Math.min(...pts.map((p) => p.x)) - r &&
      x <= Math.max(...pts.map((p) => p.x)) + r &&
      y >= Math.min(...pts.map((p) => p.y)) - r &&
      y <= Math.max(...pts.map((p) => p.y)) + r
    );
  };
  // The group starts splitting before the zoom ends, so the second tap can
  // land on one of its bridge pins, or between them: carry the zoom on rather
  // than opening that bridge's card or taking it as a map tap (capture,
  // before the pin's own click handler and Mapbox's)
  const onPinClickCapture = (e: MouseEvent): void => {
    const it = items.find((x) => x.el.contains(e.target as Node));
    if (it ? !continuesClickZoom([it]) : !inSpread(e)) return;
    e.stopPropagation();
    e.preventDefault();
    runClickZoom(e);
  };
  container.addEventListener("click", onPinClickCapture, true);
  // Anything the user starts on the map itself ends a group click's zoom, so
  // a step that was about to finish never takes the camera back from them:
  // a touch (Mapbox stops the camera on any touch), a right- or Ctrl-drag
  // rotate, the +/- or compass buttons, the keyboard's pan, zoom and rotate
  // keys. A press on a pin may be a double-tap's second tap (see above); a
  // plain left click doesn't stop the camera, and a drag ends it on dragstart.
  const onPin = (t: EventTarget | null): boolean =>
    t instanceof Element && (!!t.closest(".bridge-group-pin") || items.some((x) => x.el.contains(t)));
  const onPressCapture = (e: PointerEvent): void => {
    if (onPin(e.target) || inSpread(e)) return;
    if (e.pointerType === "mouse" && e.button === 0 && !e.ctrlKey && e.target instanceof Element && e.target.closest(".mapboxgl-canvas-container")) return;
    endClickZoom();
  };
  const MAP_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "+", "=", "-", "_"]);
  const onKeyCapture = (e: KeyboardEvent): void => {
    if (MAP_KEYS.has(e.key) && !onPin(e.target)) endClickZoom();
  };
  container.addEventListener("pointerdown", onPressCapture, true);
  container.addEventListener("keydown", onKeyCapture, true);
  container.addEventListener("wheel", cancelFocus, { capture: true, passive: true });
  map.on("dragstart", endClickZoom);
  map.on("wheel", endClickZoom);
  map.on("rotatestart", endClickZoom); // our own camera moves never rotate
  map.on("zoomstart", onZoomStart);
  // The zoom at which every bridge of a group has its own pin with a gap round
  // it (Infinity: none ever part by MAX_CLICK_ZOOM)
  const groupSplitZoom = (rec: GroupRec): number =>
    zoomToSeparateAll(rec.members.map(world), map.getZoom(), disc, CLICK_GAP_PX, MAX_CLICK_ZOOM);

  // The camera for showing `centre` at `zoom`, framed inside BridgeMap's
  // padding (clear of the header and the region cards or chips). If `spread`
  // (bridges that must all be in view) wouldn't fit at that zoom, it frames
  // their bounds instead, at the largest zoom where they all fit. Never zooms
  // out.
  function frame(centre: LngLat, zoom: number, spread: readonly Item[]): { center: mapboxgl.LngLatLike; zoom: number; offset: [number, number]; pad: FramePadding } {
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    // On a short or narrow map (a desktop window under ~620 px tall) the
    // padding alone would leave no room, so nothing would ever fit and the
    // click wouldn't zoom: shrink it to keep a box of at least four discs
    const raw = options.framePadding();
    const shrink = (a: number, b: number, total: number): [number, number] => {
      const need = Math.min(total, 4 * disc);
      if (total - a - b >= need || a + b <= 0) return [a, b];
      const k = Math.max(0, (total - need) / (a + b));
      return [a * k, b * k];
    };
    const [top, bottom] = shrink(raw.top, raw.bottom, h);
    const [left, right] = shrink(raw.left, raw.right, w);
    const pad = { top, bottom, left, right };
    // On-screen spreads come from the map's own projection, scaled to the
    // target zoom, so a rotated map frames the same as a north-up one
    const zoomNow = map.getZoom();
    const pts = spread.map(({ ll }) => map.project([ll.lng, ll.lat]));
    const fits = (c: LngLat, z: number): boolean => {
      const k = 2 ** (z - zoomNow), r = (disc * pinScale(z)) / 2;
      const pc = map.project([c.lng, c.lat]);
      return pts.every(
        (p) => Math.abs((p.x - pc.x) * k) + r <= (w - pad.left - pad.right) / 2 && Math.abs((p.y - pc.y) * k) + r <= (h - pad.top - pad.bottom) / 2,
      );
    };
    let target = Math.min(zoom, map.getMaxZoom());
    let c: LngLat = centre;
    if (!fits(c, target)) {
      // the middle of the bridges as drawn, at the largest zoom they fit at
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      const mid = map.unproject([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
      c = { lng: mid.lng, lat: mid.lat };
      let lo = zoomNow, hi = target;
      for (let i = 0; i < 24; i++) {
        const z = (lo + hi) / 2;
        if (fits(c, z)) lo = z;
        else hi = z;
      }
      target = lo;
    }
    const centerLL = c;
    // `center` ends up in the middle of the padded area. easeTo's offset is
    // measured from the centre of the map's own padding, which persists from
    // BridgeMap's fitBounds calls (region focus, the mobile opening view), so
    // take that out.
    const cur = map.getPadding();
    const offset: [number, number] = [
      (pad.left - pad.right - ((cur.left ?? 0) - (cur.right ?? 0))) / 2,
      (pad.top - pad.bottom - ((cur.top ?? 0) - (cur.bottom ?? 0))) / 2,
    ];
    return { center: [centerLL.lng, centerLL.lat], zoom: Math.max(target, map.getZoom()), offset, pad };
  }

  // Would every bridge of `spread` be inside the clear area at `zoom` if the
  // map zoomed in around `anchor`, which keeps it where it is on screen?
  function fitsInPlace(anchor: LngLat, zoom: number, spread: readonly Item[], pad: FramePadding): boolean {
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const a = map.project([anchor.lng, anchor.lat]);
    // screen offsets now, scaled to the target zoom (works on a rotated map)
    const k = 2 ** (zoom - map.getZoom()), r = (disc * pinScale(zoom)) / 2;
    return spread.every(({ ll }) => {
      const p = map.project([ll.lng, ll.lat]);
      const x = a.x + (p.x - a.x) * k, y = a.y + (p.y - a.y) * k;
      return x - r >= pad.left && x + r <= w - pad.right && y - r >= pad.top && y + r <= h - pad.bottom;
    });
  }

  // Bring `spread` into view at `zoom` (a group click, a list row). It zooms
  // straight in around `anchor`, which stays where it is on screen while its
  // bridges spread out round it. An easeTo that pans and zooms at once swings
  // the bridges out and back along a curve, which reads as disorienting. When
  // zooming in place would leave a bridge outside the clear area (an anchor
  // near an edge or under the region cards), it first slides straight to the
  // framed spot at the current zoom, then zooms in around it. `isCurrent`
  // turning false (the user took over) stops it; `done` runs at the end.
  // Returns how long it takes.
  function zoomInto(
    anchor: LngLat,
    zoom: number,
    spread: readonly Item[],
    eventData: { originalEvent: Event },
    isCurrent: () => boolean,
    done?: () => void,
  ): number {
    const cam = frame(anchor, zoom, spread);
    const z = cam.zoom;
    // A step counts as done only if the camera really got there. Mapbox fires
    // moveend at once when anything interrupts an ease (a drag, pinch or tap
    // starting, the +/- buttons, a region card's fitBounds), before the
    // dragstart or zoomstart that would cancel this, so moveend alone can't
    // tell finishing from being stopped.
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const slideTarget = { x: (cam.pad.left + w - cam.pad.right) / 2, y: (cam.pad.top + h - cam.pad.bottom) / 2 };
    const afterMove = (arrived: () => boolean, fn: () => void): void => {
      if (pendingMoveEnd) map.off("moveend", pendingMoveEnd);
      const onEnd = (): void => {
        pendingMoveEnd = null;
        if (!dead && isCurrent() && arrived()) fn();
      };
      pendingMoveEnd = onEnd;
      map.once("moveend", onEnd);
    };
    // A camera still moving (a pan's inertia, a region's fly-in, an earlier
    // click) ends now. Anything waiting on it goes first, or stopping it
    // would fire that wait's next step.
    if (pendingMoveEnd) {
      map.off("moveend", pendingMoveEnd);
      pendingMoveEnd = null;
    }
    map.stop();
    const zoomBefore = map.getZoom();
    const zoomedIn = (): boolean => Math.abs(map.getZoom() - z) < 0.02;
    const slidIn = (): boolean => {
      const p = map.project(cam.center);
      return Math.abs(map.getZoom() - zoomBefore) < 0.02 && Math.hypot(p.x - slideTarget.x, p.y - slideTarget.y) < 2;
    };
    if (fitsInPlace(anchor, z, spread, cam.pad)) {
      afterMove(zoomedIn, () => done?.());
      map.easeTo({ zoom: z, around: [anchor.lng, anchor.lat], duration: ZOOM_IN_MS }, eventData);
      return ZOOM_IN_MS;
    }
    afterMove(slidIn, () => {
      afterMove(zoomedIn, () => done?.());
      map.easeTo({ zoom: z, around: cam.center, duration: ZOOM_IN_MS }, eventData);
    });
    map.easeTo({ center: cam.center, offset: cam.offset, duration: SLIDE_MS }, eventData);
    return SLIDE_MS + ZOOM_IN_MS;
  }
  function runClickZoom(e: Event): void {
    if (!clickPlan) return;
    const token = ++clickToken;
    const start = performance.now();
    // Running until done (zoomInto can finish inside the call: with reduced
    // motion the zoom is instant), so a click on a group it leaves behind
    // is a new click, not taken for the second tap of a double-tap
    clickZoomUntil = start + SLIDE_MS + ZOOM_IN_MS + DOUBLE_TAP_GRACE_MS;
    let finished = false;
    const ms = zoomInto(clickPlan.anchor, clickPlan.zoom, clickPlan.spread, { originalEvent: e }, () => token === clickToken, () => {
      finished = true;
      clickZoomUntil = 0;
      clickPlan = null;
    });
    if (!finished) clickZoomUntil = start + ms + DOUBLE_TAP_GRACE_MS;
    holdDoubleTapZoom(finished ? 0 : ms);
  }

  // ---- where things are drawn. Outside animations that's exactly the
  // bridge (pins) or the middle of the bridges (groups); a glide moves it
  // there from where it was drawn, over ANIM_MS.
  const targetLL = (rec: Rec): LngLat => (rec.dying ? rec.dying.to : rec.kind === "pin" ? rec.item.ll : rec.centre);
  function currentLL(rec: Rec, t: number): LngLat {
    const to = targetLL(rec);
    const g = rec.glide;
    return g ? lerpLngLat(g.from, to, easeInOut(clamp01((t - g.t0) / ANIM_MS))) : to;
  }
  function glideFrom(rec: Rec, from: LngLat | null, t: number): void {
    rec.glide = from && !sameLngLat(from, targetLL(rec)) ? { from: { lng: from.lng, lat: from.lat }, t0: t } : null;
  }
  // A pin is drawn while it's a single pin (unless the group disc turning
  // into it hasn't finished) or while it slides under a group
  const pinDrawn = (pr: PinRec): boolean => !!pr.dying || (pr.live && !(pr.waitFor && !pr.waitFor.removed));
  function isAnimating(): boolean {
    for (const r of els.values()) {
      if (r.glide || r.dying) return true;
      if (r.kind === "group" ? r.swap || r.arcAnim : r.waitFor && !r.waitFor.removed) return true;
    }
    return false;
  }

  // ---- faces: what a group disc shows. "icon": one bridge's status icon (a
  // pin turning into a group, or a group disc turning back into a pin).
  // "ring": the cut ring and count of a live group, its arcs in route order
  // clockwise from 12 o'clock (a pair's turned to face its bridges). The list
  // card uses the same order.
  const faceOrder = (ms: readonly Item[]): Item[] => routeOrder(ms, (it) => it.ll);
  const iconFace = (item: Item): Face => ({ kind: "icon", item, sig: `icon|${LOOK[item.status]}` });
  function ringFace(ms: readonly Item[]): Face {
    const order = faceOrder(ms);
    return {
      kind: "ring",
      n: order.length,
      pair: order.length === 2 ? [order[0], order[1]] : null,
      arcs: order.map((it) => ({ id: it.n, status: it.status })),
      sig: `ring|${order.map((it) => `${it.n}:${LOOK[it.status]}`).join(",")}`,
    };
  }
  const arcTargets = (face: Extract<Face, { kind: "ring" }>): Arc[] =>
    face.arcs.map((a, k) => ({ id: a.id, u0: k / face.n, u1: (k + 1) / face.n, color: arcColor(a.status) }));
  // The ring's turn now. A pair's comes from where its bridges are on screen
  // (every move), so the cut runs across the line joining them. Under a pixel
  // apart (Kahnawake 7A/7B below zoom ~12) it uses their Mercator positions,
  // turned by the map's bearing: the same direction, without sub-pixel noise.
  function faceRotation(face: Face | null): number {
    if (!face || face.kind === "icon" || !face.pair) return 0;
    const [a, b] = face.pair;
    const pa = map.project(a.ll), pb = map.project(b.ll);
    if (Math.hypot(pa.x - pb.x, pa.y - pb.y) >= 1) return pairRotation(pa, pb);
    // under a pixel apart: their map positions, turned with the map
    return pairRotation(mercator(a.ll), mercator(b.ll)) - map.getBearing();
  }
  function setRotation(rec: GroupRec, r: number): void {
    if (!rec.arcsG) return;
    if (rec.rot == null || Math.abs(angleDiff(rec.rot, r)) > 0.01) {
      rec.arcsG.setAttribute("transform", ringRotation(r));
      rec.rot = r;
    }
    rec.rotShown = r;
  }
  function paintArcs(rec: GroupRec, arcs: Arc[]): void {
    if (!rec.arcsG) return;
    rec.arcsG.innerHTML = arcsMarkup(arcs, VB_W / (iconBox * disc));
    rec.arcsShown = arcs;
  }
  function buildFace(rec: GroupRec, face: Face): void {
    rec.arcAnim = null;
    rec.arcsShown = null;
    rec.arcsG = null;
    rec.countEl = null;
    rec.rot = null;
    rec.rotShown = null;
    delete rec.shown.countScale;
    delete rec.shown.countOpacity;
    if (face.kind === "icon") {
      rec.faceEl.innerHTML = getStatusIconSvg(face.item.status, options.iconSize);
      return;
    }
    rec.faceEl.textContent = "";
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", STATUS_ICON_VIEWBOX);
    svg.setAttribute("width", options.iconSize);
    svg.setAttribute("height", options.iconSize);
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.style.cssText = "display:block;overflow:visible";
    const g = document.createElementNS(NS, "g");
    svg.appendChild(g);
    const count = document.createElement("span");
    count.className = "bridge-group-count";
    count.textContent = String(face.n);
    rec.faceEl.append(svg, count);
    rec.arcsG = g;
    rec.countEl = count;
    rec.arcsTarget = arcTargets(face);
    paintArcs(rec, rec.arcsTarget);
    setRotation(rec, faceRotation(face));
  }
  // Show `face` on a group disc. Animated, a ring turning into another ring
  // re-divides, turns and recolours in place (the count changes with a small
  // pop); anything else, or a turn of more than BIG_TURN_DEG, cross-fades
  // inside the opaque disc (see draw()). "late" starts it as joining pins
  // arrive under the disc, "early" as splitting pins leave it.
  function showFace(rec: GroupRec, face: Face, t: number, animate: boolean, when: "early" | "late" = "early"): void {
    const t0 = t + (when === "late" ? ANIM_MS - SWAP_MS : 0);
    if (rec.face && rec.face.sig === face.sig) {
      rec.face = face;
      return;
    }
    const old = rec.face;
    const rotNow = rec.rotShown ?? faceRotation(old);
    rec.face = face;
    if (
      animate &&
      old?.kind === "ring" &&
      face.kind === "ring" &&
      rec.arcsShown &&
      Math.abs(angleDiff(rotNow, faceRotation(face))) <= BIG_TURN_DEG
    ) {
      const target = arcTargets(face);
      rec.arcAnim = { t0, from: rec.arcsShown, to: target, nFrom: old.n, nTo: face.n, rotFrom: rotNow, q: null };
      rec.arcsTarget = target;
      return;
    }
    if (animate && old) {
      // What's leaving is whatever is mostly drawn now: the face just shown,
      // or, while an earlier swap is still in its first half, the face that
      // swap was replacing (its incoming face is barely visible yet)
      const prev = rec.swap;
      const keepOld = !!prev && clamp01((t - prev.t0) / SWAP_MS) < 0.5;
      if (!keepOld) rec.faceOld.innerHTML = rec.faceEl.innerHTML;
      const oldKind = keepOld && prev ? prev.oldKind : old.kind;
      // Its count leaves first and the new one comes in after, so two
      // numbers never show at once. Ring to ring (a big turn): no scaling, so
      // the two rings stay on top of each other.
      rec.swap = { t0, oldCount: rec.faceOld.querySelector(".bridge-group-count"), morph: oldKind === face.kind, oldKind };
      delete rec.shown.oldCountOpacity;
    }
    buildFace(rec, face);
  }

  // ---- group pins
  function groupInfo(rec: GroupRec, zoomToSplit = groupSplitZoom(rec)): PinGroup {
    return { element: rec.wrap, bridgeIds: faceOrder(rec.members).map((m) => m.id), splittable: zoomToSplit <= MAX_CLICK_ZOOM };
  }
  function labelGroup(rec: GroupRec): void {
    const bridges = faceOrder(rec.members).map((m) => ({ id: m.id, status: m.status }));
    rec.wrap.setAttribute("aria-label", options.groupLabel(bridges, groupSplitZoom(rec) <= MAX_CLICK_ZOOM));
  }
  // A group's bridges change: it moves to their middle (draw() glides the disc there)
  function setMembers(rec: GroupRec, ms: Item[]): void {
    if (els.get(rec.key) === rec) els.delete(rec.key);
    rec.key = memberKey(ms);
    els.set(rec.key, rec);
    rec.members = ms;
    const centre = groupCentre(ms.map((m) => m.ll));
    if (!sameLngLat(centre, rec.centre)) {
      rec.centre = centre;
      rec.marker.setLngLat(centre);
    }
    rec.wrap.tabIndex = 0;
    labelGroup(rec);
  }
  function createGroup(ms: Item[], face: Face, t: number): GroupRec {
    const wrap = document.createElement("div");
    wrap.className = "bridge-group-pin";
    wrap.setAttribute("role", "button"); // before the marker, which would make it an "img"
    const discEl = document.createElement("div");
    discEl.className = "bridge-group-disc";
    const faceEl = document.createElement("span");
    faceEl.className = "bridge-group-face";
    const faceOld = document.createElement("span");
    faceOld.className = "bridge-group-face";
    discEl.append(faceEl, faceOld);
    wrap.appendChild(discEl);
    const centre = groupCentre(ms.map((m) => m.ll));
    const marker = new mapboxgl.Marker({ element: wrap, anchor: "center" }).setLngLat(centre).addTo(map);
    wrap.style.zIndex = options.zIndex;
    wrap.dataset.originalZIndex = options.zIndex;
    const rec: GroupRec = {
      kind: "group", key: "", members: ms, centre, live: true, glide: null, dying: null, removed: false,
      marker, wrap, disc: discEl, faceEl, faceOld, face: null, swap: null, arcAnim: null,
      arcsShown: null, arcsTarget: [], arcsG: null, countEl: null, rot: null, rotShown: null, shown: {},
    };
    setMembers(rec, ms);
    showFace(rec, face, t, false);

    // Hover: as a bridge pin (scale 1.3, deeper shadow); BridgeMap opens the list
    wrap.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse" || !rec.live) return;
      discEl.style.transform = "scale(1.3)";
      discEl.style.boxShadow = "0 4px 12px rgba(0, 0, 0, 0.6)";
      options.onGroupHover(groupInfo(rec), true, e);
    });
    wrap.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "mouse") return;
      discEl.style.transform = "";
      discEl.style.boxShadow = "";
      if (rec.live) options.onGroupHover(groupInfo(rec), false, e);
    });
    const activate = (e: MouseEvent | KeyboardEvent): void => {
      e.stopPropagation(); // not a map click (which closes cards)
      cancelFocus(); // a list row's pending card (a pointer press already did this)
      if (continuesClickZoom(rec.members)) {
        // A second click or tap while the first one's zoom runs (a double-tap):
        // Mapbox stops a running camera on any touch, so carry the same zoom on
        // from wherever it got to. Also when this disc is already turning into
        // a pin as the group splits.
        runClickZoom(e);
        return;
      }
      if (!rec.live) {
        // a disc turning back into a single pin already is that pin
        if (rec.dying?.end === "reveal" && rec.dying.pin) rec.dying.pin.el.click();
        return;
      }
      const z = groupSplitZoom(rec);
      const group = groupInfo(rec, z);
      options.onGroupClick(group);
      // Zoom in until every bridge has its own pin with a gap round it.
      // originalEvent: a user zoom, which clears the selected region
      // (BridgeMap).
      if (group.splittable) {
        clickPlan = { anchor: rec.centre, zoom: z, spread: [...rec.members] };
        clickBridges = new Set(rec.members.map((m) => m.id));
        runClickZoom(e);
      }
    };
    wrap.addEventListener("click", activate);
    // A double-click (or double-tap) on a group is two group clicks, not also
    // Mapbox's double-click zoom, which would replace the click's camera
    wrap.addEventListener("dblclick", (e) => e.stopPropagation());
    wrap.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      activate(e);
    });
    return rec;
  }
  // A group the keyboard is on can't keep focus once it goes (Enter split it):
  // hand focus to the map, from where Tab reaches the pins it revealed
  function keepFocus(rec: GroupRec): void {
    if (rec.wrap.contains(document.activeElement)) map.getCanvas().focus({ preventScroll: true });
  }
  function removeGroup(rec: GroupRec): void {
    keepFocus(rec);
    rec.marker.remove();
    rec.removed = true;
    if (els.get(rec.key) === rec) els.delete(rec.key);
  }
  // A group disc stops being a group pin: it slides under another disc or
  // turns into a pin. It stops looking hovered and leaves the tab order.
  function retire(rec: GroupRec, dying: Dying, from: LngLat, t: number): void {
    if (els.get(rec.key) === rec) els.delete(rec.key);
    rec.key = `d:${++retiredCount}`;
    els.set(rec.key, rec);
    rec.live = false;
    rec.dying = dying;
    glideFrom(rec, from, t);
    rec.disc.style.transform = "";
    rec.disc.style.boxShadow = "";
    rec.wrap.style.zIndex = options.zIndex;
    keepFocus(rec);
    rec.wrap.tabIndex = -1;
  }
  // Put disc `below` just beneath disc `above` (same z-index: DOM order decides)
  function placeBeneath(below: GroupRec, above: GroupRec): void {
    const parent = above.wrap.parentNode;
    if (!parent || below.wrap.parentNode !== parent) return;
    if (above.wrap.compareDocumentPosition(below.wrap) & Node.DOCUMENT_POSITION_FOLLOWING) parent.insertBefore(below.wrap, above.wrap);
  }

  // Redraw every group's face for its bridges' statuses now
  function refreshFaces(t: number, animate: boolean): void {
    for (const rec of els.values()) {
      if (rec.kind !== "group" || rec.removed) continue;
      if (rec.live) {
        showFace(rec, ringFace(rec.members), t, animate);
        labelGroup(rec);
      } else if (rec.dying?.end === "reveal" && rec.dying.pin) {
        showFace(rec, iconFace(rec.dying.pin), t, animate);
      }
    }
  }

  // ---- grouping (with hysteresis), then the move from the old elements to
  // the new ones. Returns whether anything changed.
  function regroup(P: Point[], d: number, t: number): boolean {
    const comps = groupPins(items.map((it, i) => ({ x: P[i].x, y: P[i].y, group: groupOf.get(it.n) })), d);
    const next = new Map<string, Item[]>();
    for (const c of comps) {
      const ms = c.map((i) => items[i]);
      next.set(memberKey(ms), ms);
    }
    const liveRecs = [...els.values()].filter((r) => r.live);
    const liveKeys = new Set(liveRecs.map((r) => r.key));
    if (liveKeys.size === next.size && [...next.keys()].every((k) => liveKeys.has(k))) return false;
    const wasLive = new Map<GroupRec, string>();
    for (const r of liveRecs) if (r.kind === "group") wasLive.set(r, r.key);

    // Where everything is drawn right now, before anything changes
    const cur = new Map<Rec, LngLat>();
    for (const r of els.values()) cur.set(r, currentLL(r, t));
    const at = (r: Rec): LngLat => cur.get(r) ?? currentLL(r, t);
    const drawn = new Map<Item, { ll: LngLat; rec: Rec | null }>();
    for (const it of items) {
      const pr = pinRec(it);
      if (pinDrawn(pr)) {
        drawn.set(it, { ll: at(pr), rec: pr });
        continue;
      }
      let best: GroupRec | null = null;
      for (const r of els.values()) {
        if (r.kind === "group" && !r.removed && r.members.includes(it) && (!best || (r.dying && !best.dying))) best = r;
      }
      drawn.set(it, best ? { ll: at(best), rec: best } : { ll: it.ll, rec: null });
    }
    const newKeyOf = new Map<Item, string>();
    for (const [k, ms] of next) for (const it of ms) newKeyOf.set(it, k);
    // Where each new element will sit: a bridge pin on its bridge, a group
    // pin in the middle of its bridges
    const placeOf = new Map<string, LngLat>();
    for (const [k, ms] of next) placeOf.set(k, ms.length === 1 ? ms[0].ll : groupCentre(ms.map((m) => m.ll)));
    const apart = (a: LngLat, b: LngLat): number => {
      const p = mercator(a), q = mercator(b);
      return Math.hypot(p.x - q.x, p.y - q.y);
    };

    // Continuity: an old element carries on as the new one that holds most of
    // its bridges (ties: the one whose place is nearest where it's drawn now)
    const conts = new Map<string, Rec[]>();
    for (const o of liveRecs) {
      if (next.has(o.key)) continue;
      const shared = new Map<string, number>();
      for (const it of o.members) {
        const k = newKeyOf.get(it);
        if (k !== undefined) shared.set(k, (shared.get(k) ?? 0) + 1);
      }
      let heir: string | undefined, most = 0, nearest = Infinity;
      for (const [k, count] of shared) {
        const d0 = apart(at(o), placeOf.get(k) as LngLat);
        if (count > most || (count === most && d0 < nearest)) {
          heir = k;
          most = count;
          nearest = d0;
        }
      }
      if (heir === undefined) continue;
      const list = conts.get(heir);
      if (list) list.push(o);
      else conts.set(heir, [o]);
    }
    const fresh = new Set<Rec>(); // given a new role in this pass

    function slideUnder(S: Rec, N: GroupRec): void {
      const to = N.centre;
      if (S.kind === "pin") {
        const G = S.waitFor;
        if (G && !G.removed) {
          // its group disc was still turning into it: that disc slides in instead
          S.waitFor = null;
          S.live = false;
          S.glide = null;
          S.dying = null;
          retire(G, { to, end: "remove", tEnd: t + ANIM_MS, pin: null }, at(G), t);
          placeBeneath(G, N);
          fresh.add(G);
          return;
        }
        options.onBridgeHidden(S.item.id);
        S.live = false;
        S.waitFor = null;
        S.dying = { to, end: "hide", tEnd: t + ANIM_MS, pin: null };
        glideFrom(S, at(S), t);
      } else {
        retire(S, { to, end: "remove", tEnd: t + ANIM_MS, pin: null }, at(S), t);
        placeBeneath(S, N);
      }
      fresh.add(S);
    }
    function hidePin(pr: PinRec): void {
      options.onBridgeHidden(pr.item.id);
      pr.live = false;
      pr.dying = null;
      pr.glide = null;
      pr.waitFor = null;
    }

    for (const [k, ms] of next) {
      if (liveKeys.has(k)) continue;
      const place = placeOf.get(k) as LngLat;
      const cs = conts.get(k) ?? [];
      if (ms.length > 1) {
        let rec: GroupRec | null = null;
        let primary: Rec | null = null;
        // a disc with exactly these bridges is still on its way out (zoomed
        // back within 200 ms): turn it around
        for (const r of els.values()) {
          if (r.kind === "group" && r.dying && r.dying.end !== "reveal" && memberKey(r.members) === k) {
            rec = r;
            break;
          }
        }
        if (!rec) {
          // which old disc carries on: a group (its count just changes)
          // before a single pin; the one sharing most bridges first, then the
          // one nearest the new group's middle (it has the least way to go)
          const shared = (o: Rec): number => o.members.filter((m) => ms.includes(m)).length;
          const nearer = (a: Rec, b: Rec): number => apart(at(a), place) - apart(at(b), place);
          const groups = cs
            .filter((o): o is GroupRec => o.kind === "group")
            .sort((a, b) => shared(b) - shared(a) || b.members.length - a.members.length || nearer(a, b));
          primary = groups.length > 0 ? groups[0] : ([...cs].sort(nearer)[0] ?? null);
          if (primary?.kind === "pin" && primary.waitFor && !primary.waitFor.removed) rec = primary.waitFor;
          else if (primary?.kind === "group") rec = primary;
        }
        if (rec) {
          // the same disc carries on: its face changes, and it glides to its
          // bridges' new middle
          const from = at(rec);
          const grew = ms.length > rec.members.length && rec.members.every((m) => ms.includes(m));
          rec.dying = null;
          rec.live = true;
          rec.removed = false;
          setMembers(rec, ms);
          glideFrom(rec, from, t);
          showFace(rec, ringFace(ms), t, true, grew ? "late" : "early");
          if (primary?.kind === "pin") hidePin(primary);
        } else if (primary?.kind === "pin") {
          // a single pin becomes the group pin: same disc, same icon. It
          // glides to the middle as the others slide in underneath, and its
          // face turns into the group's as they arrive.
          const from = at(primary);
          rec = createGroup(ms, iconFace(primary.item), t);
          glideFrom(rec, from, t);
          showFace(rec, ringFace(ms), t, true, "late");
          hidePin(primary);
        } else {
          // nothing carries on into it: it slides out from under whatever
          // draws most of its bridges now
          const count = new Map<Rec | null, number>();
          let from = ms[0].ll, under: Rec | null = null, most = 0;
          for (const m of ms) {
            const d0 = drawn.get(m) ?? { ll: m.ll, rec: null };
            const n = (count.get(d0.rec) ?? 0) + 1;
            count.set(d0.rec, n);
            if (n > most) {
              most = n;
              from = d0.ll;
              under = d0.rec;
            }
          }
          rec = createGroup(ms, ringFace(ms), t);
          glideFrom(rec, from, t);
          if (under?.kind === "group") placeBeneath(rec, under);
        }
        fresh.add(rec);
        for (const S of cs) if (S !== primary && S !== rec) slideUnder(S, rec);
      } else {
        const X = ms[0], pr = pinRec(X);
        const G = cs.find((o): o is GroupRec => o.kind === "group"); // X carries it on
        if (G) {
          // the group's own disc glides from its middle to X and turns into
          // X's pin (its face swaps to X's icon); the real pin takes over
          // when it's done
          retire(G, { to: X.ll, end: "reveal", tEnd: t + ANIM_MS, pin: X }, at(G), t);
          showFace(G, iconFace(X), t, true);
          G.members = [X];
          pr.live = true;
          pr.dying = null;
          pr.glide = null;
          pr.waitFor = G;
          fresh.add(G);
        } else {
          // slides out from under whatever draws it now (or from where it is,
          // if it was itself mid-slide)
          const d0 = drawn.get(X) ?? { ll: X.ll, rec: null };
          pr.live = true;
          pr.dying = null;
          pr.waitFor = null;
          glideFrom(pr, d0.ll, t);
        }
        fresh.add(pr);
      }
    }

    // Elements already on their way out from an earlier change
    for (const r of [...els.values()]) {
      if (r.live || !r.dying || fresh.has(r)) continue;
      if (r.kind === "pin") {
        // a pin sliding under a group: retarget it to wherever its group is now
        const tgt = els.get(newKeyOf.get(r.item) ?? "");
        if (tgt?.live && tgt.kind === "group" && !sameLngLat(tgt.centre, r.dying.to)) {
          const from = at(r);
          r.dying = { to: tgt.centre, end: "hide", tEnd: t + ANIM_MS, pin: null };
          glideFrom(r, from, t);
        }
        continue;
      }
      if (r.dying.end === "reveal") {
        const pr = pinRec(r.members[0]);
        if (!(pr.live && pr.waitFor === r)) removeGroup(r);
        continue;
      }
      const ks = new Set(r.members.map((it) => newKeyOf.get(it) ?? ""));
      const tgt = ks.size === 1 ? els.get([...ks][0]) : undefined;
      if (tgt?.live && tgt.kind === "group") {
        if (!sameLngLat(tgt.centre, r.dying.to)) {
          const from = at(r);
          r.dying = { to: tgt.centre, end: "remove", tEnd: t + ANIM_MS, pin: null };
          glideFrom(r, from, t);
        }
        placeBeneath(r, tgt);
      } else if ([...ks].some((k2) => !liveKeys.has(k2))) {
        removeGroup(r); // its bridges went their separate ways, drawn from its spot
      }
    }
    // A hidden bridge whose card is still open (opened from a list row) and
    // whose group just changed: the card would point at the wrong pin
    for (const it of items) {
      const k = newKeyOf.get(it) ?? "";
      if (!liveKeys.has(k) && k !== pinKey(it) && !pinDrawn(pinRec(it))) options.onBridgeHidden(it.id);
    }

    groupOf.clear();
    for (const [k, ms] of next) if (ms.length > 1) for (const it of ms) groupOf.set(it.n, k);
    // Tell BridgeMap which group pins changed, so an open list card follows
    for (const [rec, key] of wasLive) {
      if (!rec.live || rec.removed) options.onGroupChange(rec.wrap, null);
      else if (rec.key !== key) options.onGroupChange(rec.wrap, groupInfo(rec));
    }
    return true;
  }

  // Skip every running animation (a reset, or reduced motion)
  function finishAll(): void {
    for (const rec of [...els.values()]) {
      rec.glide = null;
      if (rec.kind === "group") {
        if (rec.swap) {
          rec.swap = null;
          rec.faceOld.innerHTML = "";
        }
        if (rec.arcAnim) {
          rec.arcAnim = null;
          paintArcs(rec, rec.arcsTarget);
          if (rec.countEl && rec.face?.kind === "ring") rec.countEl.textContent = String(rec.face.n);
        }
        if (rec.dying) removeGroup(rec);
      } else {
        if (rec.dying) {
          rec.dying = null;
          rec.live = false;
        }
        rec.waitFor = null;
      }
    }
  }

  // ---- drawing (every map move, and every frame while animating)
  const offsetOf = (ll: LngLat, base: Point): string => {
    const p = map.project(ll);
    const dx = p.x - base.x, dy = p.y - base.y;
    return Math.abs(dx) < 0.005 && Math.abs(dy) < 0.005 ? "" : `${dx.toFixed(2)}px ${dy.toFixed(2)}px`;
  };
  function draw(P: Point[], s: number, t: number): void {
    const counter = s < 0.9 ? 0.9 / s : 1; // a count never shrinks below 90%
    const scale = s === 1 ? "" : s.toFixed(4);
    // groups first, so a disc that finishes turning into a pin hands over to
    // that pin in the same frame
    for (const rec of [...els.values()]) {
      if (rec.kind !== "group") continue;
      if (rec.glide && t - rec.glide.t0 >= ANIM_MS) rec.glide = null;
      if (rec.swap && t - rec.swap.t0 >= SWAP_MS) {
        rec.swap = null;
        rec.faceOld.innerHTML = "";
      }
      if (rec.dying && t >= rec.dying.tEnd) {
        removeGroup(rec);
        continue;
      }
      setStyle(rec.disc, "translate", offsetOf(currentLL(rec, t), map.project(rec.marker.getLngLat())), rec.shown, "translate");
      setStyle(rec.disc, "scale", scale, rec.shown, "scale");
      // Arcs re-dividing, turning and recolouring. At rest a pair's turn
      // follows its bridges on screen.
      let countPop = 1;
      let rot: number | null = null;
      const a = rec.arcAnim;
      if (a) {
        const q = (t - a.t0) / SWAP_MS;
        if (q >= 1) {
          rec.arcAnim = null;
          paintArcs(rec, rec.arcsTarget);
          if (rec.countEl) rec.countEl.textContent = String(a.nTo);
        } else if (q >= 0) {
          const e = easeInOut(q);
          if (a.q !== q) {
            a.q = q;
            paintArcs(rec, lerpArcs(a.from, a.to, e));
          }
          rot = lerpAngle(a.rotFrom, faceRotation(rec.face), e);
          if (rec.countEl) rec.countEl.textContent = String(a.nTo);
          if (a.nFrom !== a.nTo) countPop = 1 + 0.25 * Math.sin(Math.PI * q);
        } else rot = a.rotFrom; // starts later (pins still arriving)
      }
      if (rec.arcsG) setRotation(rec, rot ?? faceRotation(rec.face));
      if (rec.countEl) {
        const cs = counter * countPop;
        setStyle(rec.countEl, "scale", Math.abs(cs - 1) < 1e-4 ? "" : cs.toFixed(4), rec.shown, "countScale");
      }
      // A face swap: a cross-dissolve whose halves overlap (the new face is
      // well in before the old one is gone), so the disc never flashes
      // empty, with a slight 10% scale between an icon and a ring. The
      // counts follow their own curves that never overlap.
      let oldOpacity = "", oldScale = "", newOpacity = "", newScale = "", newCountOpacity = "";
      if (rec.swap) {
        const q = clamp01((t - rec.swap.t0) / SWAP_MS);
        const qo = smooth(clamp01((q - 0.1) / 0.7)), qn = smooth(clamp01(q / 0.7));
        oldOpacity = (1 - qo).toFixed(3);
        newOpacity = qn.toFixed(3);
        if (!rec.swap.morph) {
          oldScale = (1 - 0.1 * qo).toFixed(3);
          newScale = (0.9 + 0.1 * easeOutCubic(clamp01(q / 0.8))).toFixed(3);
        }
        if (rec.swap.oldCount) {
          setStyle(rec.swap.oldCount, "opacity", (1 - smooth(clamp01(q / 0.3))).toFixed(3), rec.shown, "oldCountOpacity");
        }
        // over a nearly solid new face, so the number appears on its own
        newCountOpacity = Math.min(1, smooth(clamp01((q - 0.45) / 0.35)) / Math.max(qn, 1e-3)).toFixed(3);
      }
      setStyle(rec.faceOld, "opacity", oldOpacity, rec.shown, "oldOpacity");
      setStyle(rec.faceOld, "scale", oldScale, rec.shown, "oldScale");
      setStyle(rec.faceEl, "opacity", newOpacity, rec.shown, "newOpacity");
      setStyle(rec.faceEl, "scale", newScale, rec.shown, "newScale");
      if (rec.countEl) setStyle(rec.countEl, "opacity", newCountOpacity, rec.shown, "countOpacity");
    }
    items.forEach((it, i) => {
      const pr = pinRec(it);
      if (pr.glide && t - pr.glide.t0 >= ANIM_MS) pr.glide = null;
      if (pr.dying && t >= pr.dying.tEnd) {
        pr.dying = null;
        pr.glide = null;
      }
      if (pr.waitFor?.removed) pr.waitFor = null;
      if (!pinDrawn(pr)) {
        if (it.el.style.visibility !== "hidden") {
          it.pin.style.transform = "";
          it.pin.style.boxShadow = "";
        }
        setStyle(it.el, "visibility", "hidden", it.shown, "visibility");
        setStyle(it.pin, "translate", "", it.shown, "translate");
      } else {
        setStyle(it.el, "visibility", "", it.shown, "visibility");
        setStyle(it.pin, "translate", pr.glide || pr.dying ? offsetOf(currentLL(pr, t), P[i]) : "", it.shown, "translate");
      }
      setStyle(it.pin, "scale", scale, it.shown, "scale");
    });
  }

  function layout(skipAnimation = false): void {
    if (dead) return;
    const t = now();
    const s = pinScale(map.getZoom());
    const P = items.map((it) => map.project(it.ll));
    regroup(P, disc * s, t);
    if (skipAnimation || reducedMotion.matches) finishAll();
    draw(P, s, t);
    if (isAnimating() && !raf) {
      raf = requestAnimationFrame(() => {
        raf = 0;
        layout();
      });
    }
  }
  // Recomputed inside Mapbox's own 'move' (no frame of lag behind the map)
  const onMove = (): void => layout();
  // A resize can change the pin size too (globals.css switches it on the
  // pointer type), and a pin measured while the map was hidden read 0
  const onResize = (): void => {
    const width = items[0]?.el.offsetWidth;
    if (width) disc = width;
    layout();
  };
  map.on("move", onMove);
  map.on("resize", onResize);

  // A new set of bridges (or one moved): start again without animating
  function reset(bridges: PinBridge[]): void {
    const wasLive = [...els.values()].filter((r): r is GroupRec => r.kind === "group" && r.live);
    for (const rec of els.values()) if (rec.kind === "group") removeGroup(rec);
    for (const it of items) restore(it);
    items = bridges.map((b, n) => ({ n, id: b.id, ll: { lng: b.lng, lat: b.lat }, status: b.status, el: b.element, pin: b.pin, shown: {} }));
    els.clear();
    groupOf.clear();
    for (const it of items) {
      els.set(pinKey(it), { kind: "pin", key: pinKey(it), item: it, members: [it], live: true, glide: null, dying: null, waitFor: null });
    }
    disc = items[0]?.el.offsetWidth || disc;
    for (const rec of wasLive) options.onGroupChange(rec.wrap, null);
  }
  function restore(it: Item): void {
    it.el.style.visibility = "";
    it.pin.style.translate = "";
    it.pin.style.scale = "";
  }

  return {
    update(bridges) {
      if (dead) return;
      const same =
        bridges.length === items.length &&
        bridges.every((b, k) => {
          const it = items[k];
          return it.id === b.id && it.el === b.element && it.ll.lng === b.lng && it.ll.lat === b.lat;
        });
      if (!same) {
        reset(bridges);
        layout(true);
        return;
      }
      let changed = false;
      bridges.forEach((b, k) => {
        if (items[k].status === b.status) return;
        items[k].status = b.status;
        changed = true;
      });
      if (!changed) return;
      // Arcs recolour in place; a hidden bridge's status changes nothing else
      refreshFaces(now(), true);
      layout();
    },

    focusBridge(id) {
      const it = items.find((x) => x.id === id);
      if (!it || dead) return;
      endClickZoom(); // a group click still zooming gives way
      // The zoom at which it's a disc plus a gap from its nearest neighbour
      // (the same rule as clicking a group)
      const p = world(it);
      const zoom = map.getZoom();
      let nearest = Infinity;
      for (const o of items) {
        if (o === it) continue;
        const q = world(o);
        const d0 = Math.hypot(p.x - q.x, p.y - q.y);
        if (zoomToSeparate(d0, zoom, disc, CLICK_GAP_PX) > MAX_CLICK_ZOOM) continue; // its inseparable twin
        nearest = Math.min(nearest, d0);
      }
      const z = zoomToSeparate(nearest, zoom, disc, CLICK_GAP_PX);
      const open = (): void => {
        layout();
        options.onBridgeFocus(it.id);
      };
      // Already apart, or would only part past MAX_CLICK_ZOOM (no bridges
      // today): open its card now
      if (!(z > zoom + 1e-3) || !Number.isFinite(z)) {
        open();
        return;
      }
      const token = ++focusToken;
      const current = (): boolean => token === focusToken;
      // originalEvent: a user zoom, which clears the selected region (BridgeMap)
      zoomInto(it.ll, z, [it], { originalEvent: new Event("click") }, current, () =>
        later(() => {
          if (current()) open();
        }, ANIM_MS + 40), // once its pin has slid out
      );
    },

    cancelMotion() {
      endClickZoom();
      cancelFocus();
      if (pendingMoveEnd) {
        map.off("moveend", pendingMoveEnd);
        pendingMoveEnd = null;
      }
    },

    destroy() {
      if (dead) return;
      dead = true;
      map.off("move", onMove);
      map.off("resize", onResize);
      map.off("dragstart", endClickZoom);
      map.off("wheel", endClickZoom);
      map.off("rotatestart", endClickZoom);
      map.off("zoomstart", onZoomStart);
      container.removeEventListener("pointerdown", cancelFocus, true);
      container.removeEventListener("click", onPinClickCapture, true);
      container.removeEventListener("pointerdown", onPressCapture, true);
      container.removeEventListener("keydown", onKeyCapture, true);
      container.removeEventListener("wheel", cancelFocus, true);
      if (pendingMoveEnd) map.off("moveend", pendingMoveEnd);
      if (raf) cancelAnimationFrame(raf);
      for (const id of timers) clearTimeout(id);
      timers.clear();
      releaseDoubleTapZoom();
      for (const rec of els.values()) {
        if (rec.kind !== "group") continue;
        if (rec.live) options.onGroupChange(rec.wrap, null);
        removeGroup(rec);
      }
      for (const it of items) restore(it);
      els.clear();
      items = [];
    },
  };
}
