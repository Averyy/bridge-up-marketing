// Rules for bridge pins that would overlap on the map (docs/map-pin-grouping.md):
// which pins combine into one group pin, where a group pin sits
// (the middle of its bridges), the order of its ring's arcs, and how far to
// zoom in to split it. Pure geometry with no DOM or map, so it can be tested
// on its own; bridgePinGroups.ts draws the result.

export interface Point {
  x: number;
  y: number;
}

export interface LngLat {
  lng: number;
  lat: number;
}

/** Pins combine once they'd overlap by more than this much of a disc. */
export const MERGE_OVERLAP = 0.4;
/** A group splits again only once its pins would overlap by less than this. */
export const SPLIT_OVERLAP = 0.25;

export interface GroupablePin extends Point {
  /** The group this pin is in now (any id shared by its members), if any */
  group?: string;
}

/**
 * Which pins draw as one group pin, as lists of indices into `pins`
 * (ascending; a pin on its own is a list of one). Overlap is 1 - centre
 * distance / disc diameter, with `pins` in screen pixels and `disc` the
 * pin's diameter. Two pins combine when they'd overlap by more than
 * MERGE_OVERLAP, and pins already in one group stay together until they'd
 * overlap by less than SPLIT_OVERLAP. That gap is what keeps a pinch at the
 * threshold from flickering. Groups chain: A near B and B near C is one group.
 */
export function groupPins(pins: readonly GroupablePin[], disc: number): number[][] {
  const parent = pins.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const mergeWithin = (1 - MERGE_OVERLAP) * disc;
  const keepWithin = (1 - SPLIT_OVERLAP) * disc;
  for (let i = 0; i < pins.length; i++) {
    for (let j = i + 1; j < pins.length; j++) {
      const d = Math.hypot(pins[i].x - pins[j].x, pins[i].y - pins[j].y);
      if (d >= keepWithin) continue;
      const together = pins[i].group !== undefined && pins[i].group === pins[j].group;
      if (d < mergeWithin || together) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, number[]>();
  pins.forEach((_, i) => {
    const root = find(i);
    const members = groups.get(root);
    if (members) members.push(i);
    else groups.set(root, [i]);
  });
  return [...groups.values()];
}

// Position on the Web Mercator square (0..1 each way): flat-map distances,
// the same at every zoom
export function mercator({ lng, lat }: LngLat): Point {
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
}

export function fromMercator({ x, y }: Point): LngLat {
  return { lng: x * 360 - 180, lat: (Math.asin(Math.tanh(2 * Math.PI * (0.5 - y))) * 180) / Math.PI };
}

/**
 * Where a group pin sits: the middle of its bridges as drawn on the (flat,
 * north-up) map, i.e. the midpoint of two and the centroid of three or more.
 */
export function groupCentre(members: readonly LngLat[]): LngLat {
  const pts = members.map(mercator);
  return fromMercator({
    x: pts.reduce((sum, p) => sum + p.x, 0) / pts.length,
    y: pts.reduce((sum, p) => sum + p.y, 0) / pts.length,
  });
}

/**
 * Members in route order, the order of a group's arcs clockwise from 12
 * o'clock and of its list: the Welland Canal north to south, the St.
 * Lawrence west to east (every river bridge is east of 77°W). Ties keep
 * the input order.
 */
export function routeOrder<T>(members: readonly T[], position: (member: T) => LngLat): T[] {
  const canal = members.reduce((sum, m) => sum + position(m).lng, 0) / members.length < -77;
  return [...members].sort((a, b) => {
    const pa = position(a), pb = position(b);
    return canal ? pb.lat - pa.lat : pa.lng - pb.lng;
  });
}

/**
 * How far to turn a two-bridge ring (degrees clockwise) so the cut runs
 * across the line joining the bridges and the first bridge's half (the
 * ring's first 180°, clockwise from 12 o'clock) faces it. `a` and `b` are
 * the two bridges on screen (y down). A north/south pair splits top/bottom
 * with the northern bridge on top, a west/east pair left/right.
 */
export function pairRotation(a: Point, b: Point): number {
  return (Math.atan2(a.x - b.x, b.y - a.y) * 180) / Math.PI - 90;
}

/** Pin and group size at a zoom: 90% far out (zoom 6.2 or less), full size again by zoom 6.9 */
export function pinScale(zoom: number): number {
  const small = 0.9, zSmall = 6.2, zFull = 6.9;
  if (zoom <= zSmall) return small;
  if (zoom >= zFull) return 1;
  const p = (zoom - zSmall) / (zFull - zSmall);
  return small + (1 - small) * p * p * (3 - 2 * p);
}

/**
 * The smallest zoom (from `fromZoom` up, at most 24) at which two points
 * `distance` apart in world pixels (512 px tiles at zoom 0) are a whole disc
 * (at that zoom's pin size) plus `gap` px apart. Infinity for points that
 * never part.
 */
export function zoomToSeparate(distance: number, fromZoom: number, disc: number, gap = 0): number {
  if (!(distance > 0)) return Infinity;
  let z = fromZoom;
  while (z < 24 && distance * 2 ** z < disc * pinScale(z) + gap) z += 0.02;
  return z;
}

/**
 * The zoom at which a group comes fully apart: every pair of its pins a disc
 * plus `gap` px apart, so its closest pair decides. Pairs that would only
 * part beyond `limit` are left out: they stay together as a group. Infinity
 * when no pair parts by `limit`.
 * Points are in world pixels (see zoomToSeparate).
 */
export function zoomToSeparateAll(points: readonly Point[], fromZoom: number, disc: number, gap: number, limit: number): number {
  let zoom = -Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const z = zoomToSeparate(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y), fromZoom, disc, gap);
      if (z <= limit) zoom = Math.max(zoom, z);
    }
  }
  return zoom === -Infinity ? Infinity : zoom;
}

/** One bridge's arc of a group ring: a share of the ring (fractions, clockwise from 12 o'clock) and its CSS colour */
export interface Arc {
  id: number;
  u0: number;
  u1: number;
  color: string;
}

// A colour part-way between two CSS colours, round the hue wheel (green to
// red passes through amber, never through a muddy brown)
function mixColor(a: string, b: string, p: number): string {
  if (a === b || p >= 1) return b;
  if (p <= 0) return a;
  return `color-mix(in hsl, ${a} ${((1 - p) * 100).toFixed(1)}%, ${b})`;
}

// Where a bridge that's only in `list` grows from (or shrinks to): the end of
// its nearest neighbour along the route that's in both
function bornAt(id: number, list: readonly Arc[], other: Map<number, Arc>): number {
  const i = list.findIndex((s) => s.id === id);
  for (let k = i - 1; k >= 0; k--) {
    const o = other.get(list[k].id);
    if (o) return o.u1;
  }
  for (let k = i + 1; k < list.length; k++) {
    const o = other.get(list[k].id);
    if (o) return o.u0;
  }
  return 0;
}

/**
 * A ring part-way (p = 0..1) from one set of arcs to another: shared bridges
 * move and recolour, a bridge joining grows from nothing at its place along
 * the route, and one leaving shrinks to nothing beside its neighbour.
 */
export function lerpArcs(from: readonly Arc[], to: readonly Arc[], p: number): Arc[] {
  const fromById = new Map(from.map((s) => [s.id, s]));
  const toById = new Map(to.map((s) => [s.id, s]));
  const mix = (a: Arc, b: Arc): Arc => ({
    id: b.id,
    u0: a.u0 + (b.u0 - a.u0) * p,
    u1: a.u1 + (b.u1 - a.u1) * p,
    color: mixColor(a.color, b.color, p),
  });
  const out: Arc[] = [];
  for (const s of to) {
    const a = fromById.get(s.id);
    if (a) out.push(mix(a, s));
    else {
      const u = bornAt(s.id, to, fromById);
      out.push(mix({ ...s, u0: u, u1: u }, s));
    }
  }
  for (const s of from) {
    if (toById.has(s.id)) continue;
    const u = bornAt(s.id, from, toById);
    out.push(mix(s, { ...s, u0: u, u1: u }));
  }
  return out.sort((a, b) => a.u0 - b.u0 || a.u1 - b.u1);
}
