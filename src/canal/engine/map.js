// What the map knows about itself: the places worth flying to, what is under the pointer, and the short tour it gives on its own.
import { BRIDGES, FLIGHT_SETS, LOCKS, U_END } from './canal.js'
import { t } from './lang.js'

/** The locks, as places you can go. Three of them stand in a row like a staircase. */
export const FLIGHTS = FLIGHT_SETS.map((set) => {
  const l = set.map((i) => LOCKS[i]), up = l.reduce((n, x) => n + x.lift, 0)
  return { id: `lock${l[0].no}`, name: l.length > 1 ? t('staircase') : t('lock', { number: l[0].no }), many: l.length, u: (l[0].c + l.at(-1).c) / 2, from: l[0].c - 117, to: l.at(-1).c + 117, up, rise: up < 1 ? t('nearlyLevel') : t('upMetres', { height: Math.round(up) }) }
})

/** How far a point is from a line between two others, all on the screen. */
export function offLine(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - dx * t, y - ay - dy * t)
}

/**
 * Where the tour goes, from what is really happening: the bridge that needs attention, then a ship that is moving, then everything.
 * `status(id)` is a bridge's live state, `ships` the live ships. On a quiet day it shows a bridge and the staircase of locks instead.
 */
export function itinerary(status, ships, home) {
  const rank = { closed: 5, closing: 4, opening: 3, closingSoon: 2 }
  const busy = BRIDGES.filter((b) => rank[status(b.id)]).sort((a, b) => rank[status(b.id)] - rank[status(a.id)])[0]
  const big = ships.filter((s) => s.L > 70), moving = big.filter((s) => s.v.knots > 0.4).sort((a, b) => b.L - a.L), near = (s) => busy && Math.abs(s.u - busy.u) < 420
  const ship = moving.find((s) => !near(s)) ?? moving[0] ?? big.find((s) => !near(s))
  const bridge = busy ?? BRIDGES.find((b) => b.id === home) ?? BRIDGES[3]
  return [{ bridge: bridge.id }, ship ? { ship: ship.id } : { place: 'lock4' }]
}
export const onCanal = (u) => u > -250 && u < U_END + 250
