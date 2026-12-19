// The eight real bridges, moving the way each one really moves, and the traffic that waits for them.
import * as THREE from 'three/webgpu'
import { abs, attribute, float, fract, fwidth, instancedBufferAttribute, max, mix, normalGeometry, positionLocal, positionWorld, smoothstep, step, time, transformNormalToView, uniform, uv, vec2, vec3 } from 'three/tsl'
import { BRIDGES, bankY, halfWidth, pose, pushWidth, sToU } from './canal.js'
import { EDGE, FULL, OUT, groundY, winter } from './ground.js'
import { Geo, cut, fbm, floodAt, floodOf, floods, mat, matt, night, noise, rand, shared, smooth, soft, swell, themed } from './kit.js'
import { joined, model, painted, palette, rest } from './models.js'
import { phone } from './fleet.js'
import { asleep } from './quiet.js'

export const STATUS = { open: '#30d158', closingSoon: '#ffb340', closing: '#ff4245', closed: '#ff4245', opening: '#ffd600', construction: '#ff4245', unknown: '#b78a66' }
const STEEL = { steel: '#828d94', dark: '#3d474e', trim: '#b3bbbe', concrete: '#c3c0b8', road: '#4b5156', gear: '#d3a02c', house: '#d4d6d1', grate: '#727b80', wood: '#5f4c3a', tile: '#7a4238', mast: '#aab2b6' }
const CAR_PAINT = ['#e9ecee', '#e9ecee', '#c3c9ce', '#8f989f', '#3a444d', '#20272d', '#20272d', '#8c2a26', '#274b74', '#5d6a5c']
const PARTS = { lift: ['static', 'span', 'weight'], lift21: ['static', 'span', 'weight'], bascule: ['static', 'leaf'], bascule19: ['static', 'leaf'], double: ['static', 'leaf'] }
const RAISE = 34
const dummy = new THREE.Object3D()

/** Old snow, pushed up by a plough: greyer low down, where the road's grit is, and broken into lumps. */
let heap
function ploughed() {
  if (heap) return heap
  heap = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, side: THREE.DoubleSide }); const at = positionWorld, lumps = soft(at.xz.div(26)), fine = soft(at.xz.div(7).add(at.y.mul(0.05)))
  heap.colorNode = mix(themed('#a5a39e', '#3a434d'), themed('#f1f4f6', '#56657a'), smoothstep(0.16, 0.66, lumps.r.mul(0.42).add(fine.g.mul(0.42)).add(smoothstep(6, 8.4, abs(positionLocal.z)).mul(0.3)))).mul(fine.b.mul(0.1).add(0.94))
  const b = vec2(fine.b, fine.a).sub(0.5).mul(1.7).add(vec2(soft(at.xz.div(2.1).add(at.y.mul(0.2))).rg.sub(0.5).mul(1.3))), n = normalGeometry
  heap.normalNode = transformNormalToView(vec3(n.x.add(b.x), n.y, n.z.add(b.y)))
  return matt(heap)
}
let road
function roadMaterial() {
  if (road) return road
  road = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide, transparent: true, forceSinglePass: true })
  const x = uv().x, z = abs(uv().y), aa = fwidth(z).max(0.004) // z is metres from the centre line
  const band = (c, w) => float(1).sub(smoothstep(aa.mul(0.5).add(w), aa.mul(1.5).add(w), abs(z.sub(c))))
  const paved = float(1).sub(smoothstep(5.3, 5.45, z)), dash = step(0.5, fract(x.div(9))).mul(band(0, 0.08)), edge = band(4.75, 0.07)
  const tar = themed('#5b6166', '#3c4348').mul(soft(vec2(x.mul(0.027), uv().y.mul(0.12))).r.mul(0.12).add(0.94))
  const salt = soft(vec2(x.mul(0.0042), uv().y.mul(0.055))), slush = smoothstep(5.2, 8.6, z.add(salt.g.sub(0.5).mul(3.2))) // ploughed snow, dirty by the road and clean further out
  road.colorNode = mix(mix(winter ? mix(themed('#a7a6a3', '#39434d'), themed('#eef1f4', '#445367'), slush) : mix(themed('#918776', '#4e5354'), themed('#698c40', '#394e3f'), slush), mix(tar, themed('#8f9396', '#4a545e'), smoothstep(0.36, 0.86, salt.g.mul(0.6).add(salt.b.mul(0.4))).mul(0.3).add(smoothstep(4.3, 5.2, z).mul(0.4))), paved), themed('#e8eae8', '#a9b6bf'), max(dash, edge).mul(paved).mul(smoothstep(1.1, 0.35, aa)).mul(0.85))
  road.opacityNode = mix(smoothstep(800, 520, x), step(attribute('lat', 'vec2').x, attribute('lat', 'vec2').y.negate().add(OUT).mul(swell).add(FULL + EDGE)), smoothstep(0.02, 0.36, cut))
  return matt(road)
}
/** The road from the bridge out into town, with its markings drawn in. */
function approach(b, E, deckY, up) {
  return [-1, 1].map((s) => {
    const pos = [], uvs = [], lats = [], idx = [], n = 64, pw = pushWidth(b.u)
    const yAt = (x) => (groundY(b.u, -s * x) - deckY + 0.35) * smooth(8, 60 + up * 34, x - E)
    for (let i = 0; i <= n; i++) {
      const x = E + (i / n) ** 1.25 * 820, y = yAt(x), g = groundY(b.u, -s * x) - deckY - 1.4
      for (const [z, yy] of [[-9.5 - up * 2, g], [-5.6, y], [5.6, y], [9.5 + up * 2, g]]) { pos.push(s * x, yy, z); uvs.push(x - E, z); lats.push(x, pw) }
      if (i) for (let k = 0; k < 3; k++) { const a = i * 4 + k, c = a + 1, d = a - 4, e = d + 1; s > 0 ? idx.push(a, c, d, d, c, e) : idx.push(a, d, c, d, e, c) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setAttribute('lat', new THREE.Float32BufferAttribute(lats, 2)); g.setIndex(idx); g.computeVertexNormals()
    const m = new THREE.Mesh(g, roadMaterial()); m.receiveShadow = true; m.renderOrder = 2
    const ys = Float32Array.from({ length: 230 }, (_, i) => yAt(E + i * 2)), high = (x) => { const f = Math.max(0, (x - E) / 2), i = Math.min(228, Math.floor(f)); return ys[i] + (ys[i + 1] - ys[i]) * Math.min(1, f - i) }
    const o = new THREE.Group().add(m); o.userData = { s, yAt: high, x0: E }
    if (winter) o.userData.pile = (function* () { // ridges of ploughed snow along both edges of the road, higher here and lower there, broken where drives come out
      const P = [], I = [], N = 480, from = E + 16, shape = [[5.5, -0.06], [5.75, 0.2], [6.1, 0.46], [6.5, 0.66], [6.95, 0.74], [7.45, 0.62], [8.0, 0.4], [8.8, 0.15], [10.2, -0.5]], W = shape.length
      for (const z0 of [-1, 1]) for (let i = 0; i <= N; i++) {
        if (!(i & 31)) yield
        const x = from + (i / N) ** 1.5 * 430, y = yAt(x), /* finest by the bridge, where the camera comes close */ lump = fbm(x * 0.12 + b.s * 0.01, z0 * 9 + s * 4), gap = smooth(0.3, 0.44, noise(x * 0.028 + z0 * 7 + b.s, 3.1)), tall = (0.45 + lump * 1.5) * gap * smooth(0, 22, x - from) * (1 - smooth(350, 430, x - from)), k = P.length / 3
        shape.forEach(([z, h], j) => { const edge = h <= 0 ? 0 : 1, clod = (fbm(x * 1.3, z * 1.9 + z0 * 4) - 0.5) * 0.74 + (noise(x * 4.3, z * 5.1 + z0) - 0.5) * 0.24; P.push(s * (x + (noise(x * 0.8, j * 3 + z0) - 0.5) * 0.4 * edge), y + (h > 0 ? h * tall * (0.82 + noise(x * 0.31, z0 * 3) * 0.36) + clod * Math.min(1, h * 2.2) * Math.min(1, tall * 1.6) : h), z0 * (z + (noise(x * 0.22, z0 * 5) - 0.5) * 0.6 * edge)) })
        if (i) for (let j = 0; j < W - 1; j++) { const p = k + j, q = p + 1, r = p - W, t = r + 1; (s * z0 > 0) ? I.push(p, r, q, q, r, t) : I.push(p, q, r, q, t, r) }
      }
      yield
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg.setIndex(I); sg.computeVertexNormals()
      const ridge = new THREE.Mesh(sg, ploughed()); ridge.castShadow = ridge.receiveShadow = true; ridge.renderOrder = 1; ridge.visible = false; o.add(ridge); o.userData.ridge = ridge
    })()
    return o
  })
}

/** Vehicles that follow whichever bridge the camera is near. Illustrative: they queue when the bridge is closed. */
function buildTraffic(scene) {
  const kinds = [['sedan', 15], ['suv', 15], ['pickup', 8], ['van', 4], ['truck', 4]], group = new THREE.Group(), cars = [], meshes = {}, tints = {}
  scene.add(group); group.visible = false
  for (const [k, n] of kinds) for (let i = 0; i < n; i++) cars.push({ kind: k, i, half: k === 'truck' ? 5.6 : k === 'pickup' || k === 'van' ? 2.9 : 2.4, x: 0, v: 0, dir: 1 })
  cars.sort((a, b) => rand(a.i, a.kind.length) - rand(b.i, b.kind.length)).forEach((c, i) => { c.dir = i % 2 ? 1 : -1; c.n = i })
  const stops = {}
  for (const [k, n] of kinds) model(`props/${k}_${phone ? 0 : 2}`).then(({ body }) => {
    const tint = new Float32Array(n * 3), c = new THREE.Color()
    for (let i = 0; i < n; i++) c.set(CAR_PAINT[Math.floor(rand(i, k.charCodeAt(0)) * CAR_PAINT.length)]).toArray(tint, i * 3)
    const stop = (stops[k] = new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); stop.setUsage(THREE.DynamicDrawUsage)
    const m = new THREE.InstancedMesh(body, painted(palette({ house: '#e3e6e6' }), { tint: instancedBufferAttribute((tints[k] = new THREE.InstancedBufferAttribute(tint, 3))), brake: instancedBufferAttribute(stop) }), n)
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; meshes[k] = m; group.add(m)
  })
  // headlights on the road ahead of every car, after dark
  const beam = new THREE.PlaneGeometry(19, 6.4); beam.rotateX(-Math.PI / 2); beam.translate(12, 0.1, 0)
  const bm = new THREE.MeshBasicNodeMaterial({ lights: false, fog: false, transparent: true, depthWrite: false, color: "#ffedd0", blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), bx = uv().x, by = abs(uv().y.sub(0.5)).mul(2)
  bm.opacityNode = smoothstep(1, 0.05, bx).pow(1.5).mul(smoothstep(0, 0.08, bx)).mul(smoothstep(bx.mul(0.7).add(0.3), 0, by)).mul(night).mul(0.42)
  const beams = new THREE.InstancedMesh(beam, bm, cars.length); beams.frustumCulled = false; beams.renderOrder = 3; beams.visible = false; group.add(beams)
  const t = { bridge: null, group, cars, meshes, tints, upTo: 1e9, lap: 450 }
  t.attach = (b) => {
    if (t.bridge === b) return
    t.bridge = b; group.visible = !!b
    if (!b) return
    b.g.add(group)
    cars.forEach((c) => { c.x = -430 + ((c.n + rand(c.n, b.s) * 0.6) / cars.length) * 860; c.v = 12 })
    if (b.gate > 0.5) for (const dir of [-1, 1]) { // already closed when you arrive: traffic is already waiting
      let edge = b.stop
      for (const c of cars.filter((c) => c.dir === dir).sort((p, r) => (r.x - p.x) * dir)) if (c.x * dir < b.stop) { c.x = -dir * (edge + c.half); c.v = 0; edge += c.half * 2 + (edge > b.stop + 130 ? 18 : 2.2) }
    }
  }
  t.update = (dt) => {
    const b = t.bridge
    if (!b) return
    const shut = b.gate > 0.02 || b.f > 0.004
    for (const c of cars) {
      let room = 1e9
      for (const o of cars) if (o !== c && o.dir === c.dir) { const gap = (o.x - c.x) * c.dir - o.half - c.half; if (gap > -c.half && gap < room) room = gap }
      room -= 2.2
      const bar = -c.dir * c.x - b.stop - c.half
      if (shut && bar > -2 && bar < room) room = bar
      const v = Math.max(0, Math.min(13.5, room * 0.62))
      const slowing = v < c.v - 0.5 || c.v < 0.35; c.stop = (c.stop ?? 0) + ((slowing ? 1 : 0) - (c.stop ?? 0)) * Math.min(1, dt * (slowing ? 14 : 7)); if (stops[c.kind]) stops[c.kind].array[c.i] = c.stop
      c.v += (v - c.v) * Math.min(1, dt * (v < c.v ? 4 : 0.9)); c.x += c.dir * c.v * dt
      if (c.x * c.dir > t.lap) c.x -= c.dir * 2 * t.lap
      const ax = Math.abs(c.x), side = b.sides[c.x < 0 ? 0 : 1].userData, at = (x) => (x < side.x0 ? 0 : side.yAt(x)), y = ax > t.upTo ? -90 : at(ax) // a photograph can keep the road clear just in front of the lens
      dummy.position.set(c.x, y + 0.02, c.dir > 0 ? 2.45 : -2.45); dummy.rotation.set(0, c.dir > 0 ? 0 : Math.PI, Math.atan2((at(ax + 2) - y) * Math.sign(c.x) * c.dir, 2)); dummy.updateMatrix()
      meshes[c.kind]?.setMatrixAt(c.i, dummy.matrix); beams.setMatrixAt(c.n, dummy.matrix)
    }
    beams.visible = night.value > 0.02; beams.instanceMatrix.needsUpdate = true
    for (const k in meshes) { meshes[k].instanceMatrix.needsUpdate = true; if (stops[k]) stops[k].needsUpdate = true }
  }
  return t
}
/** The Garden City Skyway is a motorway: three lanes each way, and never empty. */
function skywayTraffic(deck) {
  const kinds = phone ? [['sedan', 14], ['suv', 12], ['truck', 8]] : [['sedan', 30], ['suv', 28], ['van', 11], ['truck', 18]], LONG = 835, LANES = [3.9, 7.5, 11.1], SPEED = [29.9, 27.7, 24], all = [], rows = {}
  const plans = kinds.map(([k, n], j) => Array.from({ length: n }, (_, i) => { const dir = i % 2 ? 1 : -1, lane = k === 'truck' ? 2 : Math.floor(rand(i, 3.3 + j) * 3), c = { dir, lane, z: -dir * LANES[lane], v: SPEED[lane], order: rand(i, 17 + j), jit: rand(i, 29 + j) }; (rows[`${dir}${lane}`] ??= []).push(c); return c }))
  for (const row of Object.values(rows)) { const gap = (2 * LONG) / row.length; row.sort((a, b) => a.order - b.order).forEach((c, i) => { c.x = -LONG + gap * (i + 0.5 + (c.jit - 0.5) * 0.4) }) }
  kinds.forEach(([k, n], j) => model(`props/${k}_0`).then(({ body }) => { // half a kilometre off, the plain ones will do
    const tint = new Float32Array(n * 3), c = new THREE.Color(), m = new THREE.InstancedMesh(body, null, n); for (let i = 0; i < n; i++) c.set(CAR_PAINT[Math.floor(rand(i + 5, k.charCodeAt(1)) * CAR_PAINT.length)]).toArray(tint, i * 3)
    m.material = painted(palette({ house: '#e3e6e6' }), { tint: instancedBufferAttribute(new THREE.InstancedBufferAttribute(tint, 3)), brake: instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(n), 1)) }); m.castShadow = m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 38, 0), LONG + 20); deck.add(m)
    all.push({ m, cars: plans[j] })
  }))
  return (dt) => { for (const { m, cars } of all) { cars.forEach((c, i) => { c.x += c.dir * c.v * dt; if (c.x * c.dir > LONG) c.x -= c.dir * 2 * LONG; dummy.position.set(c.x, 38.03, c.z); dummy.rotation.set(0, c.dir > 0 ? 0 : Math.PI, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix) }); m.instanceMatrix.needsUpdate = true } }
}

/** Where the Skyway stands, and which way it runs, for whoever needs to know what it shades. */
export const skywayAt = shared(new THREE.Vector4(0, 0, 0, 0)), skywayWay = shared(new THREE.Vector2(1, 0))
export const fetchSpan = (type) => { for (const part of PARTS[type] ?? []) model(`spans/${type}-${part}_2`); if (type?.startsWith('lift')) model(`spans/${type}-sheave_2`) }
export function buildBridges(scene, { far = Infinity } = {}) {
  const steel = palette(STEEL), cable = mat('cable', '#2d3439', '#59666f', { roughness: 0.6, metalness: 0.4 })
  const mine = (o) => o.userData.bridge ?? list[0], washed = uniform(new THREE.Color()).onObjectUpdate(({ object }) => mine(object).tint), strength = uniform(1).onObjectUpdate(({ object }) => mine(object).glowBy)
  const coat = painted(steel, { glowTint: washed, glowAmount: strength, snowy: winter, trussed: true })
  const shine = uniform(new THREE.Color()).onObjectUpdate(({ object }) => mine(object).beacon), beat = uniform(1).onObjectUpdate(({ object }) => mine(object).pulse)
  const lamp = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 }); lamp.colorNode = shine.mul(beat); lamp.emissiveNode = shine.mul(beat).mul(night.mul(2.6).add(1.3))
  const stripes = new THREE.MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0.05 }); stripes.colorNode = mix(themed('#c2302a', '#d2453e'), themed('#f1f2f0', '#c9d3da'), attribute('color', 'vec3').x)
  const list = BRIDGES.map((b) => {
    const q = pose(b.u), up = b.up ?? 0, deckY = bankY(b.u) + 1.3 + up, g = new THREE.Group(), root = new THREE.Group()
    g.position.set(q.x, deckY, q.z); g.rotation.y = q.h; scene.add(g); g.add(root)
    const tint = new THREE.Color('#ffc88c'), beacon = new THREE.Color(STATUS.unknown)
    const H = b.span / 2, E = H + (b.kind === 'double' ? 45 : 21.8), sides = approach(b, E, deckY, up)
    sides.forEach((s) => g.add(s))
    // road signals and barrier arms carry the status. Nothing on the bridge itself is lit up like a sign.
    const heads = new Geo(), signalAt = H + (b.kind === 'double' ? 18 : b.kind === 'bascule' ? 21 : 23.5)
    for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) heads.box(s * (signalAt + 0.4), 5.5, z, 0.12, 0.46, 0.46)
    const signal = heads.mesh(lamp, false), barrier = new THREE.Group(), posts = new Geo(); g.add(signal, barrier)
    const arms = [-1, 1].map((s) => {
      const z = s > 0 ? -6.6 : 6.6, bar = new Geo()
      for (let k = 0; k < 8; k++) bar.color(k % 2 ? '#ffffff' : '#000000').box(0, -0.12, -(0.7 + k * 1.3), 0.16, 0.24, 1.3)
      const a = bar.mesh(stripes); a.position.set(s * (E + 2.5), 1.15, z); a.rotation.order = 'YXZ'; if (s > 0) a.rotation.y = Math.PI
      barrier.add(a); posts.box(s * (E + 2.5), -0.6, z, 0.7, 2.3, 0.7)
      return a
    })
    barrier.add(posts.mesh(mat('post', '#d3a02c', '#b8913a')))
    const me = { ...b, g, root, deckY, tint, beacon, pulse: 1, glowBy: b.kind === 'lift' ? 0.8 : 0.9, sides, signal, barrier, arms, w: halfWidth(b.u), pw: pushWidth(b.u), stop: E + 5, f: 0, want: 0, gate: 0, vel: 0, status: 'unknown', first: true, size: 1, lod: {}, wait: {}, tries: {} }
    signal.userData.bridge = me
    return me
  })

  // ---- fetch each bridge's parts, light version first, and join them up
  async function fit(b, d) {
    if (b.lod[d]) return b.lod[d]
    if (performance.now() < (b.wait[d] ?? 0)) throw new Error(`${b.name} parts missing`)
    return (b.lod[d] = (async () => {
      const type = b.model, names = PARTS[type], H = b.span / 2
      const sheave = type.startsWith('lift') && d === 2 ? model(`spans/${type}-sheave_2`) : null
      const got = await Promise.all([...names.map((n) => model(`spans/${type}-${n}_${d}`)), sheave].filter(Boolean)), geo = Object.fromEntries(names.map((n, i) => [n, got[i].body]))
      if (got.some((g) => g.missing)) { delete b.lod[d]; b.tries[d] = (b.tries[d] ?? 0) + 1; b.wait[d] = performance.now() + Math.min(120000, 4000 * 2 ** b.tries[d]); throw new Error(`${b.name} parts missing`) }
      const wheel = sheave ? got.at(-1).body : null
      const set = new THREE.Group(), mesh = (geom) => { const m = new THREE.Mesh(geom, coat); m.userData.bridge = b; m.castShadow = m.receiveShadow = true; return m }
      set.add(mesh(geo.static))
      let move
      if (type.startsWith('lift')) {
        const T = 53, X = H + 4.7, span = mesh(geo.span), weights = mesh(joined([-1, 1].map((s) => [geo.weight, s * X]))), wheels = [], ropes = []
        set.add(span, weights); await rest()
        if (wheel) { const pair = joined([-5.2, 5.2].map((z) => [wheel, 0, 0, z])); for (const s of [-1, 1]) { const r = mesh(pair); r.position.set(s * X, T + 2.4, 0); set.add(r); wheels.push([r, s]) } }
        if (d === 2) for (const toSpan of [true, false]) { // ropes are only as thick as a wrist: from far away there is nothing to draw
          const g = new Geo(); for (const s of [-1, 1]) for (const z of [-5.2, 5.2]) for (let k = -2; k <= 2; k++) g.box(toSpan ? s * (H + 2.6) : s * (X + 2), 0, z * (toSpan ? 1 : 0.82) + k * 0.2, 0.11, 1, 0.11)
          const r = g.mesh(cable, false); set.add(r); ropes.push([r, toSpan])
        }
        move = (f) => {
          const y = f * RAISE
          span.position.y = y; weights.position.y = T - 2.6 - y; wheels.forEach(([r, s]) => (r.rotation.z = (-s * y) / 2))
          for (const [r, toSpan] of ropes) { const y0 = toSpan ? y + 5 : T - 2.8 - y; r.position.y = y0; r.scale.y = Math.max(0.1, T + 2.4 - y0) }
        }
      } else if (type.startsWith('bascule')) {
        const R = type === 'bascule' ? 7.6 : 7, hx = -H - 3.4, leaf = mesh(geo.leaf); set.add(leaf)
        move = (f) => { const a = f * 1.42; leaf.rotation.z = a; leaf.position.set(hx - R * a, R + 0.9, 0) } // it rocks back as it tips up
      } else {
        const leaves = [0, Math.PI].map((r) => { const o = new THREE.Group(), l = mesh(geo.leaf); l.position.x = -(H + 4.2); o.rotation.y = r; o.add(l); set.add(o); return l })
        move = (f) => leaves.forEach((l) => (l.rotation.z = f * 1.3))
      }
      set.visible = false; b.root.add(asleep(set)); move(b.f); b.inMirror = null
      return (b.lod[d] = { set, move })
    })())
  }

  // after dark: two floods washing the steel in the colour of the bridge's status, and two white ones over the water for ship and banks
  const rig = [0, 1, 2, 3].map((i) => new THREE.PointLight('#fff', 0, i < 2 ? 130 : 230, i < 2 ? 2 : 1.7)), at = {}
  scene.add(floods(4))
  // the same light, caught in the cold air above each flood
  const beamTint = uniform(new THREE.Color()), beamOn = uniform(0), bmx = abs(uv().x.sub(0.5)).mul(2), bmy = uv().y, spread = mix(float(0.1), float(0.8), bmy.pow(0.8))
  const beamMat = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  beamMat.colorNode = beamTint; beamMat.opacityNode = bmx.div(spread).pow(2).mul(-2.4).exp().mul(bmy.oneMinus().pow(1.9)).mul(smoothstep(0, 0.02, bmy)).mul(soft(vec2(uv().x.mul(0.16), bmy.mul(0.3).sub(time.mul(0.006)))).g.mul(0.9).add(0.5)).mul(beamOn).mul(0.1)
  const beams = [0, 1].map(() => { const o = new THREE.Sprite(beamMat); o.center.set(0.5, 0); o.layers.set(1); o.renderOrder = 6; o.visible = false; scene.add(o); return o })
  function light(b, k) {
    const H = b.span / 2, lift = b.kind === 'lift', on = night.value ** 2 * Math.max(0, 1 - (k - 1) * 3)
    rig.forEach((l, i) => {
      const s = i % 2 ? 1 : -1, flood = i > 1, q = pose(b.u + (flood ? -34 : -12), s * (flood ? H * 1.05 : H + (lift ? 1 : 6)), at)
      l.position.set(q.x, b.g.position.y + (flood ? (lift ? 27 : 20) : lift ? 2.5 : 5.5), q.z) // a little higher on a bascule: a softer pool, and the deck is not out-shone
      if (flood) l.color.set('#ffe3c0'); else l.color.copy(b.tint)
      l.intensity = on * (flood ? 240 : (lift ? 520 : 200) * (b.status === 'open' ? 0.72 : 1))
      floodAt.array[i].set(l.position.x, l.position.y, l.position.z, l.distance); floodOf.array[i].set(l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity, l.decay)
    })
    beams.forEach((o, i) => { const s = i ? 1 : -1, q = pose(b.u - (lift ? 7 : 9), s * (H + (lift ? 4.7 : 6)), at); o.visible = on > 0.05 && cut.value < 0.2 && (b.kind !== 'bascule' || i === 1); /* a tipping bridge has steel on one side only */ o.position.set(q.x, b.g.position.y + 0.5, q.z); o.scale.set(lift ? 34 : 24, lift ? 62 : 30, 1) })
    beamTint.value.copy(b.tint); beamOn.value = on
  }
  const halo = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }), hr = uv().sub(0.5).length().mul(2)
  halo.colorNode = washed; halo.opacityNode = smoothstep(1, 0, hr).pow(3.6).mul(0.42).add(smoothstep(0.16, 0.05, hr).mul(1.1)).mul(night).mul(smoothstep(0.35, 1, cut))
  list.forEach((b) => {
    const o = new THREE.Sprite(halo); o.userData.bridge = b; o.renderOrder = 8; o.layers.set(1); o.visible = false; scene.add(o); b.glow = o
  })
  let flow = null
  const reflects = (b, on) => { if (b.inMirror === on) return; b.inMirror = on; b.g.traverse((o) => { o.layers.set(1); if (on) o.layers.enable(0) }) }
  const raised = (s) => (s === 'closed' ? 1 : s === 'closing' ? 0.45 : s === 'opening' ? 0.3 : 0)
  const traffic = buildTraffic(scene), c0 = new THREE.Color(), warm = new THREE.Color('#ffc88c'), work = new THREE.Color('#ffd9ae')
  function setStatus(b, status) {
    if (b.status === status && !b.first) return
    b.status = status; b.want = raised(status); b.beacon.set(STATUS[status])
    if (b.first && status !== 'unknown') { b.f = b.want; b.gate = b.want > 0 ? 1 : 0; b.first = false; if (traffic.bridge === b) { traffic.bridge = null; traffic.attach(b) } }
  }
  const piled = (b, { userData: s }) => { if (s.pile?.next().done) { s.pile = null; b.inMirror = null } return !s.pile }
  const want2 = (b, u, dist, k) => k < 1.3 && Math.abs(b.u - u) < 900 && dist < 1700
  let limit = null
  function update(dt, t, focusU, dist, k, rise) {
    const near = list.reduce((a, c) => (Math.abs(c.u - focusU) < Math.abs(a.u - focusU) ? c : a))
    for (const b of list) {
      const inside = !limit || (b.u > limit[0] - 150 && b.u < limit[1] + 150)
      b.g.visible = inside
      if (!inside) { b.glow.visible = false; continue }
      const shut = b.under || b.f > 0.01 || ['closed', 'closing', 'opening', 'construction'].includes(b.status) ? 1 : 0 // the arms lift only when the deck is down
      b.gate += Math.sign(shut - b.gate) * Math.min(Math.abs(shut - b.gate), dt * 0.4)
      const clear = traffic.bridge !== b || traffic.cars.every((c) => Math.abs(c.x) > b.span / 2 + 8)
      const target = b.want > 0 && b.f < 0.01 && (!clear || b.gate < 0.98) ? 0 : b.under && b.want < b.f ? b.f : b.want, d = target - b.f // and the deck waits while there is a ship under it
      const room = Math.sign(d) * Math.min(0.044, Math.sqrt(2 * 0.007 * Math.abs(d))) // fast enough to arrive, slow enough to stop
      b.vel += Math.max(-0.0085 * dt, Math.min(0.0085 * dt, room - b.vel))
      b.f = Math.abs(d) < 0.0006 && Math.abs(b.vel) < 0.003 ? ((b.vel = 0), target) : Math.min(1, Math.max(0, b.f + b.vel * dt))
      b.pulse = ['closingSoon', 'closing', 'opening'].includes(b.status) && Math.sin(t * 4.4) < 0 ? 0.25 : 1
      // after dark an open bridge stands in plain working light. Any other state colours it, so from a distance a red bridge is a shut one.
      if (b.status === 'unknown') c0.copy(warm); else c0.set(STATUS[b.status]).lerp(work, b.status === 'open' ? 0.86 : 0.2)
      b.tint.lerp(c0, Math.min(1, dt * 1.4))
      b.arms.forEach((a) => (a.rotation.x = (1 - b.gate) * 1.4))
      b.size = 1 + ((k - 1) * b.pw) / b.w
      b.root.scale.setScalar(b.size); b.g.position.y = b.deckY * rise
      const close = want2(b, focusU, dist, k)
      for (const s of b.sides) { if (close) while (!piled(b, s)); if (s.userData.ridge) s.userData.ridge.visible = close; s.position.x = s.userData.s * b.pw * (k - 1); s.scale.set(1, 1 + swell.value * 0.12, 1 + (k - 1) * 0.5) }
      b.barrier.visible = b.signal.visible = k < 1.2
      const gl = b.glow; gl.visible = night.value > 0.4 && cut.value > 0.35
      if (gl.visible) { gl.position.set(b.g.position.x, b.g.position.y + 18 * b.size, b.g.position.z); gl.scale.setScalar(dist * (b.status === 'open' ? 0.015 : 0.034)) }
      const want = k < 1.5 && Math.abs(b.u - focusU) < 620 && dist < 1600 ? 2 : 0
      reflects(b, want === 2)
      if (Math.abs(b.u - focusU) < far) fit(b, want).catch(() => {})
      const show = b.lod[want]?.set ? want : [2, 0].find((i) => b.lod[i]?.set)
      for (const i in b.lod) if (b.lod[i].set) { const on = +i === show; b.lod[i].set.visible = on; if (on) b.lod[i].move(b.f) }
    }
    traffic.attach(dist < 1500 && Math.abs(near.u - focusU) < 700 ? near : null)
    traffic.update(dt); light(near, k); if (list.skyway?.visible && Math.abs(list.skyway.position.x - near.g.position.x) + Math.abs(list.skyway.position.z - near.g.position.z) < 2600 && dist < 2600) flow?.(dt)
    return near
  }

  // the Garden City Skyway, the high road that passes Queenston Street
  model(`spans/skyway-static_${phone ? 0 : 2}`).then(({ body, missing }) => {
    if (missing) return
    const u = sToU(9066 + 278), q = pose(u), m = new THREE.Mesh(body, coat)
    m.position.set(q.x, bankY(u), q.z); m.rotation.y = q.h + 0.16; m.userData.bridge = list.find((b) => b.slug === 'queenston-st'); m.userData.u = u; m.receiveShadow = true; scene.add(m); list.skyway = m; skywayAt.value.set(q.x, bankY(u), q.z, 1); skywayWay.value.set(Math.cos(q.h + 0.16), -Math.sin(q.h + 0.16)); flow = skywayTraffic(m)
    for (const s of [-1, 1]) { const on = new THREE.Mesh(body, m.material); on.position.x = s * 560; on.userData.bridge = m.userData.bridge; on.receiveShadow = true; on.frustumCulled = m.frustumCulled; m.add(on) } // the real one runs on for more than two kilometres
  })
  return { list, rig, traffic, setStatus, update, limit: (w) => (limit = w), ready: async (id) => { const b = list.find((x) => x.id === id), parts = fit(b, 2).catch(() => fit(b, 0)); for (const s of b.sides) while (!piled(b, s)) await rest(); return parts } }
}
