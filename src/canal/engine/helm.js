// How a ship really moves. A laker weighs tens of thousands of tonnes: it takes minutes to gather way, minutes to lose it,
// it holds the middle of the canal, and it never rocks. Nothing here is allowed to happen quickly.
import { BRIDGES, LOCKS, LOCK_LEN, halfWidth, pose, shipToU } from './canal.js'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => { const t = clamp(x, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10) }
/** Most it can speed up or slow down, in m/s each second, and how gently that push itself comes on. */
const heft = (L) => (L > 85 ? { a: 0.02, j: 0.005 } : L > 40 ? { a: 0.05, j: 0.02 } : { a: 0.3, j: 0.3 })
/** A critically damped pull towards a goal: no overshoot, no wobble, slow to start and slow to finish. */
export function drift(now, v, goal, w, dt) { const x = now - goal, e = Math.exp(-w * dt), t = (v + w * x) * dt; return [goal + (x + t) * e, (v - w * t) * e] }

/** The level of the pool at a point along the canal, ignoring lock chambers. */
export const pool = (u) => LOCKS.reduce((y, l) => y + (u > l.c ? l.lift : 0), 0)
/** The lock a ship is lying in, if she is. Ships lie within a few metres of the middle of the chamber. */
export const inLock = (s) => LOCKS.find((l) => Math.abs(s.u - l.c) < Math.max(0, (LOCK_LEN - s.L) / 2) + 14)
const lockAt = (s) => LOCKS.find((l) => Math.abs(s.u - l.c) < (LOCK_LEN + s.L) / 2 - 4)

/**
 * A tracker reports where its aerial is, and the aerial stands on the wheelhouse: far aft on most ships here, far forward on the old lakers.
 * So the middle of a ship is not where she says she is, but `ahead` metres nearer her bow. Drawn without this, one bridge in three came down on the ship it had opened for.
 */
const lead = (s) => (s.v.sample ? 0 : (s.dir ?? 0) * (s.ahead ?? 0)), middle = (s) => s.v.s + lead(s)

/** Put a ship on the water already doing whatever it is really doing. */
export function launch(s) {
  const v = s.v, way = v.knots > 0.4 ? v.knots * 0.5144 * s.dir : 0
  Object.assign(s, { s: middle(s), lead: lead(s), way, push: 0, u: shipToU(middle(s)), gap: null, gapV: 0, lat: 0, latV: 0, lean: 0, leanV: 0, rise: 0 })
  const l = lockAt(s); s.level = l ? (Math.abs(s.u - l.c) < (LOCK_LEN - s.L) / 2 + 8 ? l.low + l.lift / 2 : s.u < l.c ? l.low : l.high) : pool(s.u)
}

function steam(s, dt, now) {
  const v = s.v, { a, j } = heft(s.L), under = v.knots > 0.4, way = under ? v.knots * 0.5144 * s.dir : 0
  if (s.lead !== lead(s)) { s.s += lead(s) - s.lead; s.lead = lead(s) } // she has turned round, about the wheelhouse, which is the part we know
  const there = middle(s) + way * Math.min(90, (now - v.at) / 1000) // where it should be by now, at its last reported speed
  let off = there - s.s
  if (Math.abs(off) > 800) { launch(s); s.s = there; s.u = shipToU(there); return } // the page was asleep: start again from the truth
  if (!under && (Math.abs(off) < 40 || (off * s.dir < 0 && off * s.dir > -150))) off = 0 // tied up, it does not wander with its GPS, and having overshot a little it does not shuffle back
  const most = 0.3 * Math.abs(way) + 0.25
  let want = way + clamp(off / 50, -most, most)
  if (under && want * s.dir < 0) want = 0 // it slows and waits; it never jerks backwards
  s.push += clamp(clamp((want - s.way) / 7, -a, a) - s.push, -j * dt, j * dt)
  s.way += s.push * dt; s.s += s.way * dt
}

/** `low`: the bridges that are down, or not fully up. */
export function steer(ships, dt, now, low = []) {
  const list = [...ships.values()]
  for (const s of list) {
    if (s.v.sample) { s.s = s.v.s; continue } // the lift and its ship share one clock
    let left = Math.min(dt, 0.5)
    while (left > 1e-4) { const d = Math.min(left, 0.05); steam(s, d, now); left -= d }
  }
  // long empty reaches are shortened, so big ships far apart can end up on top of each other in the model: ease them apart, in order
  const row = list.filter((s) => s.L > 60).sort((p, q) => p.s - q.s)
  row.forEach((s) => (s.goal = shipToU(s.s)))
  for (let n = 0; n < 8; n++) for (let i = 1; i < row.length; i++) {
    const p = row[i - 1], q = row[i], apart = (p.L + q.L) / 2 + 64, over = apart - (q.goal - p.goal)
    if (over <= 0 || Math.abs(q.s - p.s) < apart * 0.8) continue // really side by side: they are passing
    const grip = (s) => (lockAt(s) ? 0.001 : BRIDGES.some((b) => Math.abs(b.s - s.s) < 260) ? 0.03 : 1), fp = grip(p), fq = grip(q) // one in a lock must stay in it; one at a bridge may shift a little
    p.goal -= (over * fp) / (fp + fq); q.goal += (over * fq) / (fp + fq)
  }
  // Nobody brings a bridge down on a ship. The two reports can disagree by a minute or so, and then she is eased clear: onwards if most of her is through, otherwise back.
  for (const s of row) for (const b of low) { const off = s.goal - b.u, half = s.L / 2 + 15, way = s.dir ?? (off < 0 ? -1 : 1); if (Math.abs(off) < half) s.goal = b.u + (off * way > -s.L * 0.15 ? way : -way) * half }
  row.forEach((s) => (s.room = 9))
  for (let i = 1; i < row.length; i++) { const p = row[i - 1], q = row[i], r = Math.max(1, ((q.goal - p.goal) * 1.88) / (p.L + q.L)); p.room = Math.min(p.room, r); q.room = Math.min(q.room, r) }
  for (const s of list) {
    const at = shipToU(s.s), gap = s.goal === undefined ? 0 : s.goal - at; s.goal = undefined
    if (s.gap === null) { s.gap = gap; s.gapV = 0 } else [s.gap, s.gapV] = drift(s.gap, s.gapV, gap, 0.09, dt)
    s.u = at + s.gap
  }
  for (const s of list) {
    // the middle of the canal, always, unless another ship is coming past: then each keeps to its own right, a little, well in time
    let aside = 0
    for (const o of list) if (o !== s && o.L > 20) {
      const clear = Math.abs(o.u - s.u) - (o.L + s.L) / 2
      if (clear < 280 && (o.dir !== s.dir || Math.abs(o.way - s.way) > 0.8 || clear < 0)) aside = Math.max(aside, (1 - ease(clear / 280)) * ((o.B + s.B) / 4 + 6))
    }
    const reach = s.L * 0.42, room = Math.max(0, Math.min(halfWidth(s.u - reach), halfWidth(s.u), halfWidth(s.u + reach)) - s.B / 2 - 4)
    ;[s.lat, s.latV] = drift(s.lat, s.latV, (s.dir > 0 ? 1 : -1) * Math.min(room, aside), s.L > 85 ? 0.06 : 0.16, dt)
    ;[s.lean, s.leanV] = drift(s.lean, s.leanV, clamp((s.latV * s.dir) / Math.max(1.5, Math.abs(s.way)), -0.03, 0.03), 0.12, dt)
    // in a lock it rises or falls with the water, and the water takes its time
    const l = lockAt(s)
    let goal = pool(s.u), rate = 0.12
    if (l) {
      const inside = Math.abs(s.u - l.c) < (LOCK_LEN - s.L) / 2 + (Math.abs(s.way) < 0.6 ? 34 : 8) // positions are only good to a few tens of metres
      goal = !inside ? (s.u < l.c ? l.low : l.high) : Math.abs(s.way) < 0.5 ? (s.dir > 0 ? l.high : l.low) : s.level
      rate = inside ? 0.035 : 0.12
    }
    const need = goal - s.level
    s.rise += clamp(clamp(need / 8, -rate, rate) - s.rise, -0.006 * dt, 0.006 * dt) // the valves open slowly too
    s.level = Math.abs(need) < 0.004 && Math.abs(s.rise) < 0.004 ? goal : s.level + s.rise * dt
  }
}

/** Where to draw it: a rigid hull laid along the canal, turning only as fast as the canal itself bends. */
const A = {}, B = {}, Q = {}
export function berth(s, k) {
  const reach = Math.min(s.L * 0.36, 90), q = pose(s.u, s.lat * k, Q), a = pose(s.u - reach, s.lat * k, A), b = pose(s.u + reach, s.lat * k, B)
  // half way between the curve and its chord, so a long hull cuts the corner the way a straight thing must
  return { x: (q.x * 2 + a.x + b.x) / 4, z: (q.z * 2 + a.z + b.z) / 4, h: Math.atan2(b.x - a.x, b.z - a.z) - s.lean + (s.dir > 0 ? 0 : Math.PI) }
}
