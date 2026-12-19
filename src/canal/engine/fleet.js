// Live ships: the right model, the right colours, the real name, at the real size.
import * as THREE from 'three/webgpu'
import { abs, smoothstep, uniform, uv, vec3 } from 'three/tsl'
import { berth, launch, steer } from './helm.js'
import { cut, night, smooth } from './kit.js'
import { coat, defaultLivery, model, nameMaterial, painted } from './models.js'
import { asleep } from './quiet.js'
import { t } from './lang.js'

let META = {}, KNOWN = {}, AERIALS = {}
/** For a ship nobody has measured: how far ahead of her aerial her middle lies, as a share of her length. Typical of 165 ships in the logs. */
const AHEAD = { self_unloader: 0.38, gearless_laker: 0.38, geared_bulker: 0.36, geared_bulker_3: 0.36, general_cargo: 0.38, tanker: 0.31, classic_laker: -0.45 }
export async function prepareFleet() {
  const read = async (file) => {
    const r = await fetch(`/fleet/${file}.json`, { signal: AbortSignal.timeout(9000) })
    if (!r.ok) throw Error(r.status)
    const data = await r.json()
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error(file)
    return data
  }
  const [meta, ships, aerials] = await Promise.allSettled(['meta', 'ships', 'aerials'].map((f) => read(f).catch(() => read(f))))
  META = meta.value ?? {}; KNOWN = ships.value ?? {}; AERIALS = aerials.value ?? {}
}
export const phone = matchMedia('(max-width: 820px), (pointer: coarse)').matches

// the fleet a ship belongs to can usually be read from its name
const FLEETS = [[/^(ALGOMA|ALGO)/, 'algoma'], [/^CSL |^(THUNDER BAY|WHITEFISH BAY|BAIE |OAKGLEN|SPRUCEGLEN|FRONTENAC|NUKUMI|RT HON)/, 'csl'], [/^FEDERAL/, 'fednav'], [/DESGAGN/, 'desgagnes'], [/^POLSTEAM/, 'polsteam'],
  [/BORG$/, 'wagenborg'], [/^BBC/, 'bbc'], [/ SPIRIT$/, 'mckeil'], [/^OCEAN /, 'ocean'], [/^AML/, 'aml'], [/^CCGS|COAST ?GUARD/, 'coastguard']]
const SMALL = ['tug', 'pilot_boat', 'yacht', 'sailboat', 'excursion', 'coastguard']
export function identify(v) {
  if (v.model) return v.model // the labelled demonstration ship
  const name = (v.name || '').toUpperCase(), known = KNOWN[v.mmsi], cat = `${v.cat} ${v.type}`.toLowerCase()
  let kind = known?.[0]
  if (v.len > 70 && ['pilot_boat', 'yacht', 'sailboat'].includes(kind)) kind = null // too big for its listed type: go by size instead
  if (!kind) {
    if (/sail/.test(cat)) kind = 'sailboat'
    else if (/pleasure|yacht/.test(cat)) kind = v.len > 40 ? 'excursion' : 'yacht'
    else if (/tug|tow/.test(cat)) kind = 'tug'
    else if (/pilot|search|patrol|law|port tender|dredg|diving/.test(cat)) kind = v.len > 45 ? 'coastguard' : 'pilot_boat'
    else if (/passenger|cruise|ferry|high speed/.test(cat)) kind = 'excursion'
    else if (/tanker/.test(cat)) kind = 'tanker'
    else if (v.len > 210) kind = 'self_unloader'
    else if (v.len > 170) kind = 'geared_bulker'
    else if (v.len > 80) kind = 'general_cargo'
    else kind = v.len > 24 ? 'tug' : 'pilot_boat'
  }
  const fleet = known?.[1] ?? FLEETS.find(([re]) => re.test(name))?.[1]
  return { kind, fleet: fleet ?? (SMALL.includes(kind) ? defaultLivery(kind) : 'plain') }
}
const titled = (n) => n.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, (c) => c.toUpperCase())
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

/**
 * The long empty reaches are shortened in the model, so a ship ten kilometres off can end up beside a bridge. From above, on the whole map, that is fair.
 * Close up it would be a lie. This is how many metres farther away she truly is than she looks from a place, beyond what the eye forgives.
 * Ships that flatter themselves shrink away as the camera comes down, and grow out of the distance again as they really arrive.
 */
export const stray = (ship, at) => Math.abs(ship.s - at.s) - 1.6 * Math.abs(ship.u - at.u)

export function buildShips(scene, { near = Infinity } = {}) {
  const ships = new Map(), paint = painted(null, { ship: true }) // one material for the whole fleet
  // seen from above the whole canal, a moving ship draws a pale V behind it
  const vee = new THREE.PlaneGeometry(1, 1); vee.rotateX(-Math.PI / 2)
  const trail = new THREE.MeshBasicNodeMaterial({ lights: false, transparent: true, depthWrite: false, fog: false, color: '#eaf6fa', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), back = uv().y.oneMinus(), side = abs(uv().x.sub(0.5)).mul(2), way = uniform(0).onObjectUpdate(({ object }) => object.userData.way ?? 0)
  trail.opacityNode = smoothstep(0.13, 0, abs(side.sub(back.mul(0.82).add(0.14)))).mul(0.75).add(smoothstep(0.3, 0, side).mul(0.5).mul(smoothstep(1, 0.1, back))).mul(smoothstep(1, 0.25, back)).mul(smoothstep(0, 0.03, back)).mul(way).mul(smoothstep(0.5, 0.95, cut)).mul(night.mul(-0.45).add(1)).mul(0.8)
  const available = (kind) => {
    const meta = META[kind]
    return [meta?.L, meta?.B, meta?.top].every((v) => Number.isFinite(v) && v > 0)
  }
  function make(v) {
    const id = identify(v)
    if (!available(id.kind)) return null
    const meta = META[id.kind], group = new THREE.Group(), hull = new THREE.Group()
    // scale the class model to this ship's own reported length and beam, within reason
    const L = v.len > 5 ? v.len : meta.L, B = v.wid > 1.5 ? v.wid : meta.B
    const sz = clamp(L / meta.L, 0.72, 1.35), sx = clamp(B / meta.B, 0.82, 1.2), sy = clamp((sz + sx) / 2, 0.85, 1.12)
    hull.scale.set(sx, sy, sz); hull.rotation.y = Math.PI; group.add(hull) // Blender's bow points to -z
    const wake = new THREE.Mesh(vee, trail); wake.layers.set(1); wake.renderOrder = 4; wake.visible = false; wake.scale.set(meta.B * sx * 3.1, 1, meta.L * sz * 0.95); wake.position.set(0, 0.6, -meta.L * sz * 0.5 - meta.L * sz * 0.4); group.add(wake)
    return { group, hull, wake, ...id, ahead: AERIALS[v.mmsi] ?? L * (AHEAD[id.kind] ?? 0), L: meta.L * sz, B: meta.B * sx, top: meta.top * sy, lods: {}, names: [], want: -1, v, dir: v.dir ?? null }
  }
  async function detail(s, d) {
    if (s.lods[d]) return s.lods[d]
    return (s.lods[d] = model(`fleet/${s.kind}_${d}`).then(({ body, name }) => {
      if (ships.get(s.id) !== s) return // left while the shared model was loading
      const g = new THREE.Group(), mesh = new THREE.Mesh(body, paint)
      mesh.userData.coat = coat(s.fleet); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh)
      if (name && d > 0 && s.v.name && s.v.name !== t('unnamedVessel')) { // Algoma, CSL and the classic lakers wear their name in black on a white bow
        const pale = (['algoma', 'csl', 'lower_lakes', 'example'].includes(s.fleet) && /laker|unloader/.test(s.kind)) || s.fleet === 'yacht'
        const tag = new THREE.Mesh(name, nameMaterial(/^(tug|yacht|sailboat|pilot)/.test(s.kind) ? titled(s.v.name) : s.v.name.toUpperCase(), pale ? '#1b2227' : '#eef0ec'))
        s.names.push(tag.material); tag.renderOrder = 2; g.add(tag)
      }
      g.visible = false; s.lods[d] = g; s.hull.add(asleep(g))
      return g
    }).catch((error) => {
      delete s.lods[d]; console.warn(s.kind, error)
      if ((s.tries = (s.tries ?? 0) + 1) < 6) setTimeout(() => { if (ships.get(s.id) === s && !s.lods[d] && (s.want === d || !Object.keys(s.lods).length)) detail(s, d) }, 2000 * 2 ** s.tries)
    }))
  }
  function sync(boats) {
    for (const [id, v] of boats) {
      let s = ships.get(id)
      if (!s) { s = make(v); if (!s) continue; s.id = id; launch(s); ships.set(id, s); scene.add(s.group); if (near === Infinity) detail(s, 0) } // it has a place, and its real speed, from its very first moment
      s.v = v; s.dir = v.dir ?? s.dir // waiting at a bridge or in a lock, a ship often stops saying which way she is going. She has not turned round.
      if (s.refresh && s.refresh !== v) { launch(s); s.refresh = null }
    }
    for (const [id, s] of ships) if (!boats.has(id)) {
      scene.remove(s.group); ships.delete(id)
      for (const m of s.names) { m.alphaMap.dispose(); m.dispose() }
    }
  }
  /** A ship that is on nobody's map: an example. Whoever asks for it decides where it goes. */
  async function example(v) {
    const s = make(v); if (!s) return null
    const { body, name } = await model(`fleet/${s.kind}_${phone ? 1 : 2}`), mesh = new THREE.Mesh(body, paint)
    mesh.userData.coat = coat(s.fleet); mesh.receiveShadow = true; s.hull.add(mesh); s.group.remove(s.wake)
    if (name) { const tag = new THREE.Mesh(name, nameMaterial(v.name.toUpperCase(), '#1b2227')); tag.renderOrder = 2; s.hull.add(tag) }
    return s
  }
  let drawn = Date.now()
  /** `view` is the place being looked at: how far along the real canal it is (s) and along the model (u), how close up we are (0 to 1), the ship being followed, if any, and which bridges are not up. */
  function update(dt, k = 1, eye = null, view = null) {
    const now = performance.now(), big = 1 + (k - 1) * 0.56
    const wall = Date.now()
    if (wall - drawn > 5000) for (const s of ships.values()) if (!s.v.sample) {
      launch(s); s.refresh = s.v // a new report may still be on its way
    }
    drawn = wall
    steer(ships, dt, now, view?.low)
    for (const s of ships.values()) {
      const { x, z, h } = berth(s, k), small = s.L < 60 ? 1 : 0
      s.h = h
      const bulk = Math.min(big, s.room ?? 9); s.bulk = s.bulk ? s.bulk + (bulk - s.bulk) * Math.min(1, dt * 6) : bulk
      s.here = view?.close && s.id !== view.keep ? 1 - view.close * smooth(560, 940, stray(s, view)) : 1
      s.group.visible = s.here > 0.1
      s.group.scale.setScalar(Math.min(big, s.bulk) * Math.max(0.1, s.here))
      // only small craft ever bob. Nothing this heavy rocks on a canal.
      s.group.position.set(x, s.level * update.rise + small * Math.sin(now / 900 + s.L * 7) * 0.035, z)
      s.group.rotation.set(small * Math.sin(now / 1300 + s.L * 3) * 0.004, h, small * Math.sin(now / 1100 + s.L * 5) * 0.007)
      s.wake.visible = cut.value > 0.5 && Math.abs(s.way) > 0.2 && s.L > 60; if (s.wake.visible) s.wake.userData.way = Math.min(1, Math.abs(s.way) / 1.2)
      const d = (s.eyeAt = eye && s.group.visible ? eye.distanceTo(s.group.position) : 1e9), want = d < (phone ? 380 : 900) ? (phone ? 1 : 2) : 0
      if (want !== s.want && (near === Infinity || !view || stray(s, view) < near)) { s.want = want; detail(s, want) }
      const show = s.lods[want]?.isObject3D ? want : [2, 1, 0].find((i) => s.lods[i]?.isObject3D)
      for (const i in s.lods) if (s.lods[i].isObject3D) s.lods[i].visible = +i === show
    }
  }
  update.rise = 1
  const ready = () => Promise.allSettled([...ships.values()].flatMap((s) => Object.values(s.lods)))
  return { ships, sync, update, detail, ready, available, example }
}
