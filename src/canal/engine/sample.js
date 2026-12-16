// The sample lift. Above the waterline the bridge goes on telling the truth: its road is open and the cars keep crossing. Below it, in a
// canal gone suddenly still, a ship comes and the road goes up. Only the reflection is ever pretend.
import * as THREE from 'three/webgpu'
import { LOCKS, LOCK_LEN, bankY, halfWidth, pose, waterY } from './canal.js'
import { berth } from './helm.js'
import { sunDir } from './sky.js'
import { t as tr } from './lang.js'

/** Things on this layer are seen by the mirror and by nothing else. */
export const ONLY_IN_WATER = 4
/** The lift plays on the real bridge, plainly marked as a replay. With ?replay=reflection it plays only in the still water, as it first did. */
export const ON_BRIDGE = new URLSearchParams(location.search).get('replay') !== 'reflection'
const ease = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * x * (x * (x * 6 - 15) + 10) }
const EYE = 4.6, RED = new THREE.Color('#ff453a')
// seconds: the water stills, the road goes up, the bow passes under it, and the wake takes it all away again
const HUSH = [0.9, 3.4], UP = [3.2, 8], MEET = 8.4, PACE = 10.5, BREAK = 20, GONE = 1.15, LAST = 3.2

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
/**
 * A real lift from the logs, replayed. Its clock is warped, never its order: the road going up and the long wait pass quickly, the ship passing
 * the bridge gets most of the time. `tau(t)` is the real second for a second of the replay; the rest read the record at that real second.
 */
function replay(rec, reach) { // `reach`: how far past the bridge her bow may come before the wake takes the picture, short of the camera
  const L = rec.ship.len, at = (name) => rec.states.find(([, s]) => s === name)?.[0]
  const raw = rec.track.map(([s, d]) => [s, d * rec.dir + rec.ship.ahead + L / 2]) // seconds, and where her bow is past the bridge
  const past = raw.map(([s], i) => { const w = raw.slice(Math.max(0, i - 1), i + 2); return [s, w.reduce((a, x) => a + x[1], 0) / w.length] }) // a fix every few seconds, each a few metres out: three at a time
  const read = (list, x) => { if (x <= list[0][0]) return list[0][1]; for (let i = 1; i < list.length; i++) if (x <= list[i][0]) { const [a, p] = list[i - 1], [b, q] = list[i]; return p + ((q - p) * (x - a)) / (b - a) } return list.at(-1)[1] }
  const when = (x) => { for (let i = 1; i < past.length; i++) if (past[i][1] >= x && past[i - 1][1] < x) { const [a, p] = past[i - 1], [b, q] = past[i]; return a + ((b - a) * (x - p)) / (q - p) } return x < past[0][1] ? past[0][0] : past.at(-1)[0] }
  const upFrom = at('closing') ?? at('closingSoon') ?? 0, up = Math.max(upFrom + 20, at('closed') ?? upFrom + 90), downFrom = at('opening'), down = Math.max((downFrom ?? 0) + 20, at('open') ?? (downFrom ?? 0) + 90)
  // the road goes up, she comes on, her bow reaches the bridge, and she passes under it slowly until the wake takes the picture
  // she slows as she comes on, so the last of it, where she is largest and easiest to know, gets the most time
  const A = when(-300), B = when(0), M = when(reach * 0.6), E = when(reach), keys = [[0, upFrom - 40], [3.2, upFrom], [6.6, Math.min(up, A - 2)], [7, A], [9.6, B], [14, M], [20, E]]
  for (let i = 1; i < keys.length; i++) keys[i][1] = Math.max(keys[i][1], keys[i - 1][1] + 1)
  keys.push([40, keys.at(-1)[1] + 120])
  const tau = (t) => read(keys, t), ease_ = (x) => x * x * (3 - 2 * x)
  return {
    rec, tau,
    deck: (s) => s < upFrom ? 0 : s < up ? ease_((s - upFrom) / (up - upFrom)) : downFrom == null || s < downFrom ? 1 : s < down ? 1 - ease_((s - downFrom) / (down - downFrom)) : 0,
    gate: (s) => ease_(clamp((s - upFrom + 40) / 30, 0, 1)) * (1 - ease_(clamp((s - down - 10) / 30, 0, 1))),
    bow: (s) => read(past, s),
  }
}

export function buildSample(scene, { bridges, fleet, water, land }) {
  let now = null, ship = null, starts = 0
  const made = new Map()
  const keep = { beacon: new THREE.Color(), pulse: 1, hidden: [] }
  /** The ship: a classic laker, black with a white forecastle. Nobody's colours, and they read against any sky. */
  /** The ship for a recorded lift is that very ship, in her own colours and with her name on the bow. Each is made once. */
  const cast = (rec) => {
    const key = rec ? rec.ship.mmsi : 'example', t = rec?.ship.type ?? 0
    if (!made.has(key)) made.set(key, fleet.example(rec ? { name: rec.ship.name, mmsi: rec.ship.mmsi, len: rec.ship.len, wid: rec.ship.wid ?? 0, dir: rec.dir, cat: t >= 80 && t < 90 ? 'tanker' : t >= 70 && t < 80 ? 'cargo' : '', type: '' } : { name: tr('example'), len: 195, wid: 22, dir: 1, model: { kind: 'classic_laker', fleet: 'sample' } }).then((s) => {
      if (!s) return null
      s.group.traverse((o) => o.layers.set(ONLY_IN_WATER)); s.group.visible = false; scene.add(s.group); return s
    }).catch(() => { made.delete(key); return null }))
    return made.get(key)
  }

  /** Where to stand: low over the middle of the water, back far enough to see the whole bridge twice, with no ship, lock or bend in between. */
  function spot(b, aspect, narrow, ships, sides) {
    const H = { lift: 68, bascule: 47, double: 42 }[b.kind], W = b.span + { lift: 22, bascule: 36, double: 44 }[b.kind], best = { lift: 305, bascule: 215, double: 215 }[b.kind], q = { ...pose(b.u, 0, {}) }, e = {}, m = {}
    for (const side of sides ?? ((b.look?.[0] ?? 0) < -90 ? [1, -1] : [-1, 1])) { // a recorded ship came the way she came: the camera waits on the side she was heading for
      let far = 0, at = null
      for (let d = 130; d <= best; d += 12) {
        let u = b.u; while (Math.abs(u - b.u) < 560) { pose(u, 0, e); if (Math.hypot(e.x - q.x, e.z - q.z) >= d) break; u += side * 2 }
        const near = Math.min(u, b.u), past = Math.max(u, b.u)
        if (LOCKS.some((l) => past > l.c - LOCK_LEN / 2 - 6 && near < l.c + LOCK_LEN / 2 + 6) || Math.abs(waterY(u) - waterY(b.u)) > 0.1) break
        if (ships.some((s) => s.L > 15 && s.u + s.L / 2 > near - 30 && s.u - s.L / 2 < past + 30)) break
        const bent = [0.25, 0.5, 0.75].some((f) => { const x = q.x + (e.x - q.x) * f, z = q.z + (e.z - q.z) * f; let close = 1e9, w = 1; for (let v = near; v <= past; v += 5) { pose(v, 0, m); const D = Math.hypot(m.x - x, m.z - z); if (D < close) { close = D; w = halfWidth(v) } } return close > w * 0.6 })
        if (bent) break
        far = d; at = { x: e.x - q.x, z: e.z - q.z, w: halfWidth(u) }
      }
      if (far < 150) continue
      // a little to one side of the middle, so that the ship shows its flank, and on the side where the sun stands clear of it
      const L = Math.hypot(at.x, at.z), off = Math.min(28, at.w * 0.7), s = sunDir.value, [cx, cz] = [1, -1].map((k) => [at.x - (at.z / L) * off * k, at.z + (at.x / L) * off * k]).map(([x, z]) => { const a = Math.atan2(at.x * 0.4 - x, at.z * 0.4 - z) - Math.atan2(s.x, s.z); return [x, z, Math.cos(a)] }).sort((a, b) => a[2] - b[2])[0]
      at.x = cx; at.z = cz
      const tan = Math.max((H * 1.14) / far, ((W / 2) * (narrow ? 1.24 : 1.08)) / far / (narrow ? aspect : aspect * 0.68)), tip = (0.4 * Math.PI) / 180
      return { side, eye: [q.x + at.x, q.z + at.z], room: at.w, shot: { u: b.u, x: 0, y: waterY(b.u) + EYE - Math.sin(tip) * far - (waterY(b.u) + bankY(b.u)) / 2, dist: far, az: ((Math.atan2(at.x, at.z) - q.h) * 180) / Math.PI, el: 0.4, sx: narrow ? 0 : 0.14, sy: 0, wide: (Math.atan(tan) * 360) / Math.PI } }
    }
    return null
  }

  /** Just before the mirror is drawn the bridge takes its other place, and straight afterwards it takes back its own. */
  /** The replay's own state put on the scene: the road up or down as it was, the barriers, the red light, and the real traffic and real ships near the bridge out of the way. */
  const aside = new Set()
  function apply() {
      const { b } = now
      if (!ON_BRIDGE) { keep.pulse = b.pulse; keep.beacon.copy(b.beacon); keep.hidden.length = 0 }
      const hide = (o) => { if (o?.visible) { if (ON_BRIDGE) aside.add(o); else keep.hidden.push(o); o.visible = false } }
      if (now.up > 0 || now.gate > 0) { b.beacon.copy(RED); b.pulse = 1; hide(bridges.traffic.group) } else if (ON_BRIDGE) { b.beacon.copy(keep.beacon); b.pulse = keep.pulse; const t_ = bridges.traffic.group; if (aside.has(t_)) { t_.visible = true; aside.delete(t_) } }
      for (const s of fleet.ships.values()) if (Math.abs(s.u - b.u) < 900) hide(s.group)
      hide(land.gates)
      for (const i in b.lod) if (b.lod[i].set?.visible) b.lod[i].move(now.up)
      b.arms.forEach((a) => (a.rotation.x = (1 - now.gate) * 1.4)); b.g.updateMatrixWorld(true)
      if (ship) ship.group.visible = now.here
  }
  /** And the live scene back again. */
  function restore() {
      const { b } = now
      for (const o of ON_BRIDGE ? aside : keep.hidden) o.visible = true
      aside.clear()
      b.beacon.copy(keep.beacon); b.pulse = keep.pulse
      for (const i in b.lod) if (b.lod[i].set?.visible) b.lod[i].move(b.f)
      b.arms.forEach((a) => (a.rotation.x = (1 - b.gate) * 1.4)); b.g.updateMatrixWorld(true)
      if (ship) ship.group.visible = false
  }
  // in the water only, the replay's state is put on just for the mirror's own picture and taken off straight after; on the bridge it stays on until the replay ends
  const stage = { before() { if (!ON_BRIDGE) apply() }, after() { if (!ON_BRIDGE) restore() } }
  /** `still` holds one moment of it, for people who have asked for no movement. */
  async function start(b, place, still, rec) {
    const mine = ++starts, s_ = await cast(rec); if (mine !== starts) return false // stopped while her model was coming
    if (ship && ship !== s_) ship.group.visible = false; ship = s_
    if (ON_BRIDGE && ship) { ship.group.traverse((o) => o.layers.enable(0)); keep.pulse = b.pulse; keep.beacon.copy(b.beacon) }
    now = { b, side: place.side, t: still ? 14.5 : 0, up: 0, gate: 0, here: false, still, over: null, lat: 0, yaw: 0, rec: rec && ship ? replay(rec, place.shot.dist * 0.42) : null }
    // it keeps to the far side of the channel and comes on a few degrees across it: a ship seen dead ahead is only a box
    const spare = Math.max(0, Math.min(place.room, halfWidth(b.u)) - 15), far = (lat) => { const p = pose(b.u, lat, {}); return Math.hypot(p.x - place.eye[0], p.z - place.eye[1]) }, lat = Math.min(4, spare * 0.3)
    now.lat = far(lat) > far(-lat) ? lat : -lat; const m = pose(b.u, 0, {}), to = Math.atan2(place.eye[0] - m.x, place.eye[1] - m.z), flank = berth({ u: b.u, L: 190, lat: 0, lean: 0, v: { dir: place.side } }, 1).h, turn = Math.sin(to - flank)
    now.yaw = -Math.sign(turn || 1) * Math.min(0.048, spare * 0.004)
    water.glass(stage); tick(0); return true
  }
  /** Move it on. False once the water has closed over it. */
  function tick(dt) {
    if (!now) return false
    if (!now.still || now.over !== null) now.t += dt
    if (now.over === null && now.t >= BREAK) now.over = now.t
    const { t, b } = now, gone = now.over === null ? 0 : t - now.over, away = ease(gone, 0, GONE), back = ease(gone, GONE, LAST)
    const R = now.rec, real = R && R.tau(Math.min(t, BREAK))
    if (gone >= GONE) { now.up = now.gate = 0; now.here = false } else if (R) { now.up = R.deck(real); now.gate = R.gate(real); now.here = !!ship } else if (now.over === null || !now.up) { now.up = ease(t, ...UP); now.gate = ease(t, 2, 4); now.here = !!ship && t > 1.6 }
    water.hush.value = ease(t, ...HUSH) * (1 - away); water.stir.value = away * (1 - back)
    if (ship && gone < GONE) {
      const bow = R ? -R.bow(real) : (MEET - t) * PACE, s = { u: b.u - now.side * (bow + ship.L / 2), L: ship.L, lat: now.lat, lean: 0, v: { dir: now.side } }, q = berth(s, 1)
      ship.group.position.set(q.x, waterY(b.u), q.z); ship.group.rotation.set(0, q.h + now.yaw, 0); ship.group.updateMatrixWorld(true)
    }
    water.twin?.(ship && now.here && gone < GONE ? ship : null)
    if (ON_BRIDGE) { if (gone < GONE) { apply(); now.shown = true } else if (now.shown) { restore(); now.shown = false } }
    return gone < LAST
  }
  /** Let the wake take it now. */
  const finish = () => { if (now && now.over === null) now.over = now.t }
  function stop() { starts++; if (!now) return; if (ON_BRIDGE) { if (now.shown) restore(); ship?.group.traverse((o) => o.layers.set(ONLY_IN_WATER)); if (ship) ship.group.visible = false } now = null; water.glass(null); water.twin?.(null); water.hush.value = water.stir.value = 0 }
  /** On the bridge, the replay's state goes on last, after the live scene has been brought up to date, just before the picture is drawn. */
  const hold = () => { if (ON_BRIDGE && now?.shown) apply() }
  return { spot, start, tick, hold, finish, stop, cast, get rec() { return now?.rec?.rec ?? null }, /** the moment of the real lift being shown, for the replay's clock */ get clock() { return now?.rec ? Date.parse(now.rec.rec.start) + now.rec.tau(Math.min(now.t, BREAK)) * 1000 : null }, get on() { return !!now }, get t() { return now?.t ?? 0 }, get ending() { return now?.over != null }, get parted() { return now?.over != null && now.t - now.over >= GONE }, total: BREAK + LAST }
}
