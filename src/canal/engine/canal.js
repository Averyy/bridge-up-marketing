// The real Welland Canal, straightened into a model.
// Chainages are metres south of the Lake Ontario pier heads. They come from the Bridge Up
// backend's surveyed line (data © OpenStreetMap contributors, ODbL). Near every lock and bridge the
// model is true to scale; the long empty reaches between them are shortened. Order is never changed.
import line from './welland.json' with { type: 'json' }
import { t } from './lang.js'

const D = Math.PI / 180
const R = 6371008.8
const LAT0 = 43.05 * D
const toXY = (lat, lon) => [(lon + 79.21) * D * R * Math.cos(LAT0), (lat - 43.05) * D * R]

const P = line.map(([lat, lon]) => toXY(lat, lon))
const CUM = [0]
for (let i = 1; i < P.length; i++) CUM.push(CUM[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]))
const STUB = 411 // the line starts this far out in Lake Ontario
export const S_END = 43462 // Lake Erie pier heads

export const BRIDGES = [
  { id: 'SCT_LakeshoreRd', slug: 'lakeshore-rd', name: t('lakeshoreRd'), brief: t('lakeshoreRdShort'), no: '1', s: 3251, kind: 'bascule', model: 'bascule', span: 34, look: [-177, 0.4, 0.82] },
  { id: 'SCT_CarltonSt', slug: 'carlton-st', name: t('carltonSt'), brief: t('carltonStShort'), no: '3A', s: 6115, kind: 'bascule', model: 'bascule', span: 34, look: [-178, 0.4, 0.82] },
  { id: 'SCT_QueenstonSt', slug: 'queenston-st', name: t('queenstonSt'), brief: t('queenstonStShort'), no: '4', s: 9066, kind: 'double', model: 'double', span: 62, up: 3, look: [4, 0.6, 1.06] },
  { id: 'SCT_GlendaleAve', slug: 'glendale-ave', name: t('glendaleAve'), brief: t('glendaleAveShort'), no: '5', s: 11366, kind: 'lift', model: 'lift', span: 63.6 },
  { id: 'SCT_Highway', slug: 'highway-20', name: t('highway20'), no: '11', s: 19251, kind: 'lift', model: 'lift', span: 63.6 },
  { id: 'PC_MainSt', slug: 'main-st', name: t('mainSt'), no: '19', s: 39028, kind: 'bascule', model: 'bascule19', span: 34, look: [3, 0.4, 0.84] },
  { id: 'PC_MellanbyAve', slug: 'mellanby-ave', name: t('mellanbyAve'), brief: t('mellanbyAveShort'), no: '19A', s: 39596, kind: 'bascule', model: 'bascule19', span: 34, look: [-174, 0.4, 0.82] },
  { id: 'PC_ClarenceSt', slug: 'clarence-st', name: t('clarenceSt'), brief: t('clarenceStShort'), no: '21', s: 40734, kind: 'lift', model: 'lift21', span: 73.2 },
]
export const LOCKS = [
  { no: 1, s: 3219, lift: 14.1 }, { no: 2, s: 6077, lift: 14.1 }, { no: 3, s: 10364, lift: 14.1 },
  { no: 4, s: 12492, lift: 14.2 }, { no: 5, s: 12754, lift: 14.2 }, { no: 6, s: 13040, lift: 14.2 },
  { no: 7, s: 13858, lift: 14.1 }, { no: 8, s: 39553, lift: 0.4 },
]
export const LOCK_LEN = 234
export const FLIGHT_SETS = [[0], [1], [2], [3, 4, 5], [6], [7]]

// ---- chainage -> model distance u
const features = [...LOCKS, ...BRIDGES].map((f) => f.s).sort((a, b) => a - b)
const NEAR = 190
const anchors = [[0, 0]]
{
  let u = 0
  const stops = [0, ...features, S_END]
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1], b = stops[i], g = b - a
    if (g <= NEAR * 2 + 60) { u += g; anchors.push([b, u]); continue }
    const mid = Math.min(g - NEAR * 2, 110 + 1.6 * Math.sqrt(g - NEAR * 2))
    anchors.push([a + NEAR, u + NEAR], [b - NEAR, u + NEAR + mid])
    u += NEAR * 2 + mid
    anchors.push([b, u])
  }
}
export const U_END = anchors[anchors.length - 1][1]
// Near every feature a metre is a metre. Between them the scale eases down and back up again, so nothing that moves ever lurches.
const FINE = 4, TABLE = new Float64Array(Math.ceil(S_END / FINE) + 2)
for (let i = 0, k = 1; i < TABLE.length; i++) {
  const s = Math.min(S_END, i * FINE)
  while (k < anchors.length - 1 && anchors[k][0] < s) k++
  const [s0, u0] = anchors[k - 1], [s1, u1] = anchors[k], g = s1 - s0, mid = u1 - u0, x = s - s0
  if (g - mid < 1) { TABLE[i] = u0 + x * (mid / g || 1); continue }
  const l = Math.min(mid * 0.42, g / 5), q = 1 - Math.exp(-g / l), m = (mid - 2 * l * q) / (g - 2 * l * q)
  TABLE[i] = u0 + m * x + (1 - m) * l * (1 - Math.exp(-x / l) + Math.exp(-(g - x) / l) - Math.exp(-g / l))
}
export const sToU = (s) => {
  if (s <= 0) return s * 0.5
  if (s >= S_END) return U_END + (s - S_END) * 0.5
  const f = s / FINE, i = Math.floor(f); return TABLE[i] + (TABLE[i + 1] - TABLE[i]) * (f - i)
}
export const uToS = (u) => {
  if (u <= 0) return u * 2
  if (u >= U_END) return S_END + (u - U_END) * 2
  let lo = 0, hi = TABLE.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TABLE[m] <= u) lo = m; else hi = m }
  return Math.min(S_END, (lo + (u - TABLE[lo]) / (TABLE[hi] - TABLE[lo] || 1)) * FINE)
}

/**
 * How far along to draw a ship whose middle is at s. Locks 3 to 6 stand 117 metres too far south in the model, because their upper gates were taken for their middles.
 * So a ship is carried along with them: in a lock she lies in the chamber, at a bridge she is exactly where she is, and in between it eases from one to the other.
 * The true middles come from logs of big ships lying still in the locks, which always stop within a few metres of the same place.
 */
const CARRY = [[9316, 0], [10117, 117], [10377, 117], [11116, 0], [11616, 0], [12245, 117], [13053, 117], [13741, -13], [14001, -13], [14400, 0]]
export function shipToU(s) {
  const i = CARRY.findIndex(([at]) => at > s)
  if (i < 1) return sToU(s)
  const [a, x] = CARRY[i - 1], [b, y] = CARRY[i], t = (s - a) / (b - a)
  return sToU(s + x + (y - x) * t * t * (3 - 2 * t))
}

for (const b of BRIDGES) b.u = sToU(b.s)
for (const l of LOCKS) {
  l.u = sToU(l.s)
  const b = BRIDGES.find((x) => Math.abs(x.s - l.s) < 60)
  if (b) b.atLock = true
  l.c = b ? b.u - 24 - LOCK_LEN / 2 : l.u // these three bridges cross at the south end of their lock
}

// ---- water level, in metres above Lake Ontario
export const POOLS = []
{
  let y = 0, from = -Infinity
  for (const l of LOCKS) {
    POOLS.push({ from, to: l.c - LOCK_LEN / 2, y })
    POOLS.push({ from: l.c - LOCK_LEN / 2, to: l.c + LOCK_LEN / 2, y: y + l.lift / 2, lock: l })
    l.low = y
    y += l.lift
    l.high = y
    from = l.c + LOCK_LEN / 2
  }
  POOLS.push({ from, to: Infinity, y })
}
export const TOP = POOLS[POOLS.length - 1].y
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Water surface under a ship: it rises or falls only while the whole ship is inside a lock chamber, as it really does. */
export function waterY(u, length = 0) {
  let y = 0
  for (const l of LOCKS) { const h = Math.max(4, (LOCK_LEN - length) / 2 - 5); y += l.lift * sm(l.c - h, l.c + h, u) }
  return y
}
/** Top of the bank. Rises before each lock so its chamber has full-height walls. */
export function bankY(u) {
  let y = 3.4
  for (const l of LOCKS) y += l.lift * sm(l.c - LOCK_LEN / 2 - 96, l.c - LOCK_LEN / 2 - 4, u)
  return y
}
/** Half the width of the water. */
export function halfWidth(u) {
  let w = 41
  for (const l of LOCKS) {
    const k = sm(l.c - LOCK_LEN / 2 - 190, l.c - LOCK_LEN / 2 - 8, u) * (1 - sm(l.c + LOCK_LEN / 2 + 36, l.c + LOCK_LEN / 2 + 220, u))
    w += (13.4 - w) * k
  }
  for (const b of BRIDGES) {
    if (b.atLock) continue
    const k = sm(b.u - 190, b.u - 36, u) * (1 - sm(b.u + 36, b.u + 190, u))
    w += (b.span / 2 - 2.6 - w) * k
  }
  return w
}

/** How far each bank moves out, per unit of swell, when zoomed out. Evens out the narrow locks. */
export const pushWidth = (u) => halfWidth(u) * 0.5 + 12

// ---- the curve of the model: the real heading, followed over the shortened length
function rawHeading(s) {
  const t = Math.min(CUM[CUM.length - 1] - 1, Math.max(1, s + STUB))
  let i = 1
  while (i < CUM.length - 1 && CUM[i] < t) i++
  return Math.atan2(P[i][0] - P[i - 1][0], -(P[i][1] - P[i - 1][1])) // 0 = due south, + = towards east
}
function heading(s) {
  let h = 0, n = 0
  for (let d = -900; d <= 900; d += 150) { h += rawHeading(s + d); n++ }
  return h / n
}
export const U0 = -1500, U1 = U_END + 1500, STEP = 5
const N = Math.ceil((U1 - U0) / STEP) + 1
const path = new Float64Array(N * 3)
{
  let x = 0, z = 0
  // shortening the long reaches also tightens the bends in them, so ease the heading out over the model's own length
  const raw = Float64Array.from({ length: N }, (_, i) => heading(Math.min(S_END, Math.max(0, uToS(U0 + i * STEP))))), soften = 70
  for (let i = 0; i < N; i++) {
    let h = 0, n = 0
    for (let k = -soften; k <= soften; k += 5) { const w = 1 + Math.cos((Math.PI * k) / (soften + 5)); h += raw[Math.min(N - 1, Math.max(0, i + k))] * w; n += w }
    h /= n
    path.set([x, z, h], i * 3)
    x += Math.sin(h) * STEP
    z += Math.cos(h) * STEP
  }
}
const O = { x: 0, z: 0, h: 0 }, A_ = { x: 0, z: 0, h: 0 }, B_ = { x: 0, z: 0, h: 0 }
/** The canal's heading at `u`, taken over `reach` metres either side. The line turns by fractions of a degree from one sample to the next; a camera a kilometre away that followed every one of those turns would jerk sideways several metres at each. */
export function headAt(u, reach = 0) {
  if (reach < 3) return pose(u, 0, A_).h
  const a = pose(u - reach, 0, A_), b = pose(u + reach, 0, B_)
  return Math.atan2(b.x - a.x, b.z - a.z)
}
/** Model position of a point `lat` metres to the west (right-hand side when heading south). */
export function pose(u, lat = 0, out = O) {
  const f = Math.min(N - 1.001, Math.max(0, (u - U0) / STEP))
  const i = Math.floor(f), t = f - i, a = i * 3, b = a + 3
  const h = path[a + 2] + (path[b + 2] - path[a + 2]) * t
  out.h = h
  out.x = path[a] + (path[b] - path[a]) * t - Math.cos(h) * lat
  out.z = path[a + 1] + (path[b + 1] - path[a + 1]) * t + Math.sin(h) * lat
  return out
}

/** Real latitude/longitude -> chainage and distance off the channel, both in metres. */
export function locate(lat, lon) {
  const [x, y] = toXY(lat, lon)
  let best = Infinity, s = 0
  for (let i = 1; i < P.length; i++) {
    const [ax, ay] = P[i - 1], dx = P[i][0] - ax, dy = P[i][1] - ay, L = dx * dx + dy * dy
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / L))
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy)
    if (d < best) { best = d; s = CUM[i - 1] + t * Math.sqrt(L) - STUB }
  }
  return { s, off: best }
}
