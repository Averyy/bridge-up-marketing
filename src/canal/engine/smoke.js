// Smoke: a thin thread from a few chimneys on a cold day, and a faint one from the funnel of any big ship that is under way. Illustrative.
// Each thread is a short string of soft puffs. One string's puffs are born at its mouth, rise, lean with the wind, widen and are gone.
import * as THREE from 'three/webgpu'
import { Fn, attribute, cameraPosition, cameraWorldMatrix, color, dot, exp, float, fract, length, mix, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, time, uv, varying, vec2, vec3 } from 'three/tsl'
import { winter } from './ground.js'
import { golden, sunDir } from './sky.js'
import { night, soft, themed } from './kit.js'

const PUFFS = 26, SHIPS = 3, HOMES = 16, WIND = [0.86, 0.51]
/** Where each kind of ship's exhaust pipes end, as shares of its length (aft of the middle) and metres above the water. */
const FUNNEL = { self_unloader: [0.412, 28.7, 0], gearless_laker: [0.443, 28.7, 0], geared_bulker: [0.437, 24.3, 0], geared_bulker_3: [0.437, 24.3, 0], tanker: [0.413, 21.7, 0], general_cargo: [0.426, 23.5, -0.0224], classic_laker: [0.412, 20.9, 0], coastguard: [0.189, 17.8, 0] }
const CHIMNEY = { house_b: [1.3, 6.5, -1.8], house_c: [-3.1, 5.8, -1.8], row: [1.4, 9, -2.2] }

export function buildSmoke(scene) {
  const n = (SHIPS + HOMES) * PUFFS, g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1)
  for (const k of ['position', 'uv']) g.setAttribute(k, quad.attributes[k]); g.setIndex(quad.index)
  const from = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), puff = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) { const string = Math.floor(i / PUFFS), ship = string < SHIPS; puff.set([(i % PUFFS) / PUFFS + (string * 0.37) % 1, (i * 0.618) % 1, ship ? 1 : 0, 0.75 + ((i * 0.377) % 1) * 0.5], i * 4) }
  from.setUsage(THREE.DynamicDrawUsage); g.setAttribute('mouth', from); g.setAttribute('puff', new THREE.InstancedBufferAttribute(puff, 4)); g.instanceCount = n
  const F = attribute('mouth', 'vec4'), P = attribute('puff', 'vec4'), ship = P.z, t = fract(time.mul(mix(float(0.052), float(0.04), ship)).add(P.x)), old = varying(t), seed = varying(P.y), strength = varying(F.w)
  const m = new THREE.MeshBasicNodeMaterial({ lights: false, transparent: true, depthWrite: false })
  m.positionNode = Fn(() => {
    const reach = mix(float(34), float(120), ship), climb = mix(float(19), float(26), ship), size = mix(mix(float(1.3), float(11), pow(t, 0.75)), mix(float(3.4), float(25), pow(t, 0.75)), ship).mul(P.w)
    const away = pow(t, 1.15).mul(reach), up = float(1).sub(exp(t.mul(-2.3))).mul(climb), sway = sin(P.y.mul(40).add(t.mul(7)).add(time.mul(0.3))).mul(t).mul(mix(float(1.2), float(3), ship))
    const at = F.xyz.add(vec3(away.mul(WIND[0]).sub(sway.mul(WIND[1])), up, away.mul(WIND[1]).add(sway.mul(WIND[0])))), q = positionGeometry
    return at.add(cameraWorldMatrix.element(0).xyz.mul(q.x.mul(size))).add(cameraWorldMatrix.element(1).xyz.mul(q.y.mul(size)))
  })()
  const c = uv().sub(0.5), d = length(c), tuft = soft(c.mul(0.42).add(vec2(seed.mul(3.7), seed.mul(9.1).add(old.mul(0.16))))), lump = tuft.r.mul(0.55).add(tuft.g.mul(0.3)).add(tuft.b.mul(0.15)), body = smoothstep(0.5, 0.1, d.add(lump.sub(0.5).mul(0.5)))
  m.opacityNode = body.mul(smoothstep(0, 0.05, old)).mul(pow(old.oneMinus(), 1.2)).mul(strength).mul(night.mul(-0.35).add(1))
  // Lit from where the sun is. With the sun behind it, thin smoke lights up: that is the look of a cold evening.
  const side = vec2(dot(sunDir, cameraWorldMatrix.element(0).xyz), dot(sunDir, cameraWorldMatrix.element(1).xyz)), facing = dot(c.mul(2), side).mul(0.55).add(0.5).add(lump.sub(0.5).mul(1.3)).clamp(0, 1)
  const through = pow(dot(normalize(positionWorld.sub(cameraPosition)), sunDir).clamp(0, 1), 6).mul(body.mul(0.65).oneMinus()).mul(night.oneMinus())
  const lit = mix(themed('#f6f8fa', '#3b4557'), color('#ffd8ab'), golden), shade = mix(themed('#8797a8', '#171d27'), color('#84697f'), golden)
  m.colorNode = mix(shade, lit, facing).add(mix(color('#ffffff').mul(0.25), color('#ffae62').mul(0.95), golden).mul(through))
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.layers.set(1); mesh.renderOrder = 5; mesh.visible = false; scene.add(mesh)

  let homes = [], lastHome = null
  /** Put the chimneys of one bridge's nearest houses to work. `list` is [[x, y, z, turn, size, kind], ...]. */
  function light(list) {
    homes = winter ? list.filter(([, , , , , k]) => CHIMNEY[k]).slice(0, HOMES).map(([x, y, z, a, s, k]) => { const [cx, cy, cz] = CHIMNEY[k], si = Math.sin(a), co = Math.cos(a); return [x + (cx * co + cz * si) * s, y + cy * s, z + (cz * co - cx * si) * s] }) : []
    for (let h = 0; h < HOMES; h++) for (let i = 0; i < PUFFS; i++) { const q = homes[h], o = ((SHIPS + h) * PUFFS + i) * 4; from.array.set(q ? [q[0], q[1], q[2], 0.62] : [0, -500, 0, 0], o) }
    from.needsUpdate = true
  }
  light([])
  function update(ships, dist, near, houses) {
    if (near !== lastHome) { lastHome = near; light(houses?.(near) ?? []) }
    const on = dist < 1500; mesh.visible = on; if (!on) return
    const going = ships.filter((s) => FUNNEL[s.kind] && s.L > 60).sort((a, b) => a.eyeAt - b.eyeAt).slice(0, SHIPS)
    for (let k = 0; k < SHIPS; k++) {
      const s = going[k]; let q = [0, -500, 0, 0]
      if (s) { const [aft, high, off] = FUNNEL[s.kind], p = s.group.position, sn = Math.sin(s.h), cs = Math.cos(s.h), b = -aft * s.L, y = high * (s.hull?.scale.y ?? 1); q = [p.x + sn * b + cs * off * s.L, p.y + y, p.z + cs * b - sn * off * s.L, 0.4 + Math.min(0.25, Math.abs(s.way) * 0.12)] }
      for (let i = 0; i < PUFFS; i++) from.array.set(q, (k * PUFFS + i) * 4)
    }
    from.needsUpdate = true
  }
  return { update, mesh }
}
