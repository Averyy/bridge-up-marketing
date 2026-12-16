// Loads the baked Blender models and paints them.
import * as THREE from 'three/webgpu'
import { abs, attribute, diffuseColor, float, Fn, fract, fwidth, hash, If, materialColor, max, min, mix, normalLocal, normalView, normalWorld, positionGeometry, positionViewDirection, sin, smoothstep, texture, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4, color as hex } from 'three/tsl'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import paints from './paints.json'
import { air, floodlight, night, plainly, soft, themed } from './kit.js'

export const SLOT = Object.fromEntries(paints.slots.map((s, i) => [s, i]))
try { MeshoptDecoder.useWorkers?.(2) } catch {} // unpack off the main thread
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const cache = new Map()

/** Once the scene is on screen, heavy jobs stop for breath every couple of milliseconds so that no frame is ever late. */
export const manners = { live: false }
const channel = new MessageChannel(), queue = []
channel.port1.onmessage = () => queue.shift()?.()
export const breathe = () => new Promise((r) => { queue.push(r); channel.port2.postMessage(0) })
let began = 0
export async function rest() { if (manners.live && performance.now() - began > 2.5) { await new Promise(requestAnimationFrame); await breathe(); began = performance.now() } }

async function unpack(gltf) {
  const found = [], meshes = []
  gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => o.isMesh && meshes.push(o))
  for (const o of meshes) {
    const src = o.geometry, n = src.attributes.position.count, g = new THREE.BufferGeometry(), m = o.matrixWorld.elements, k = new THREE.Matrix3().getNormalMatrix(o.matrixWorld).elements
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2), col = new Uint8Array(n * 4), P = src.attributes.position, N = src.attributes.normal, t = src.attributes.uv, c = src.attributes.color
    for (let i = 0; i < n; i++) {
      if (!(i & 1023)) await rest()
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), a = N.getX(i), b = N.getY(i), d = N.getZ(i), j = i * 3
      pos[j] = m[0] * x + m[4] * y + m[8] * z + m[12]; pos[j + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; pos[j + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]
      const u = k[0] * a + k[3] * b + k[6] * d, v = k[1] * a + k[4] * b + k[7] * d, w = k[2] * a + k[5] * b + k[8] * d, l = 1 / (Math.hypot(u, v, w) || 1)
      nor[j] = u * l; nor[j + 1] = v * l; nor[j + 2] = w * l
      if (t) { uvs[i * 2] = t.getX(i); uvs[i * 2 + 1] = t.getY(i) }
      if (c) { col[i * 4] = c.getX(i) * 255 + 0.5; col[i * 4 + 1] = c.getY(i) * 255 + 0.5; col[i * 4 + 2] = c.getZ(i) * 255 + 0.5; col[i * 4 + 3] = c.getW(i) * 255 + 0.5 }
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true))
    g.setIndex(src.index); await rest(); g.computeBoundingSphere(); found.push(g)
  }
  if (!found.length) throw Error('Empty model')
  found.sort((a, b) => b.attributes.position.count - a.attributes.position.count) // the ship first, then its small name skins
  return { body: found[0], name: found[1] }
}
/** Returns { body, name } geometries in metres. `name` is the blank skin a ship's name is painted on. */
export function model(path) {
  const load = () => loader.loadAsync(`/${path}.glb`).then(unpack)
  if (!cache.has(path)) cache.set(path, load().catch(load).catch((error) => {
    cache.delete(path)
    if (path.startsWith('fleet/')) throw error
    // Scenery is assembled in batches. Leave just the missing part out of its batch.
    console.warn(path, error)
    const body = new THREE.BufferGeometry()
    for (const [key, size] of Object.entries({ position: 3, normal: 3, uv: 2, color: 4 })) body.setAttribute(key, new THREE.Float32BufferAttribute([], size))
    body.setIndex([])
    return { body, missing: true }
  }))
  return cache.get(path)
}
/** Several parts that always move together, joined into one. Each part is [geometry, x, y, z]. */
export function joined(parts) {
  const total = parts.reduce((n, [g]) => n + g.attributes.position.count, 0), idx = [], out = new THREE.BufferGeometry(); let at = 0
  for (const [name, size] of Object.entries(Object.fromEntries(Object.entries(parts[0][0].attributes).map(([k, a]) => [k, a.itemSize])))) {
    const like = parts[0][0].attributes[name], arr = new like.array.constructor(total * size); let o = 0
    for (const [g, x = 0, y = 0, z = 0] of parts) {
      arr.set(g.attributes[name].array, o)
      if (name === 'position') for (let i = o; i < o + g.attributes[name].array.length; i += 3) { arr[i] += x; arr[i + 1] += y; arr[i + 2] += z }
      o += g.attributes[name].array.length
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size, like.normalized))
  }
  for (const [g] of parts) { const n = g.attributes.position.count; if (g.index) for (const i of g.index.array) idx.push(i + at); else for (let i = 0; i < n; i++) idx.push(i + at); at += n }
  out.setIndex(idx); out.computeBoundingSphere()
  return out
}

// ---- paint: one small strip of colours per livery, looked up by slot
const W = 64, HULL = ['hull', 'boot', 'band'], GLASSY = ['glass', 'window']
const props = new Uint8Array(W * 4)
paints.slots.forEach((s, i) => {
  props[i * 4] = paints.base[s][2] * 255
  props[i * 4 + 1] = HULL.includes(s) ? 255 : 0
  props[i * 4 + 2] = GLASSY.includes(s) ? 255 : 0
  props[i * 4 + 3] = ['lamp', 'red', 'green'].includes(s) ? 255 : 0
})
const strip = (data, space) => { const t = new THREE.DataTexture(data, W, 1, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = space; t.needsUpdate = true; return t }
const propTex = strip(props, THREE.NoColorSpace)
function strokes(over) {
  const d = new Uint8Array(W * 4), c = new THREE.Color()
  paints.slots.forEach((s, i) => { c.set(over[s] ?? paints.base[s][0]).getRGB(c, THREE.SRGBColorSpace); d.set([c.r * 255, c.g * 255, c.b * 255, paints.base[s][1] * 255], i * 4) })
  return d
}
export const palette = (over = {}) => strip(strokes(over), THREE.SRGBColorSpace)
/** Every fleet's colours, one row each, so all ships share a single material. Each ship says which row it wears. */
const FLEET_ROWS = Object.keys(paints.liveries)
export const coat = (key) => Math.max(0, FLEET_ROWS.indexOf(FLEET_ROWS.includes(key) ? key : 'plain'))
function fleetPalette() {
  const d = new Uint8Array(W * 4 * FLEET_ROWS.length)
  FLEET_ROWS.forEach((k, r) => d.set(strokes(paints.liveries[k]), r * W * 4))
  const t = new THREE.DataTexture(d, W, FLEET_ROWS.length, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true
  return t
}
export const defaultLivery = (kind) => paints.default[kind] ?? (kind.startsWith('geared') ? 'plain' : 'plain')

/**
 * The one material every model wears. Shadow and each ship's own lamps are baked into the model;
 * plates, streaks and scrapes are drawn here so nothing needs a texture download.
 */
export function painted(pal, { ship = false, glowTint = null, glowAmount = null, tint = null, walls = null, lit = 1, snowy = false, brake = null, trussed = false } = {}) {
  const m = ship ? new THREE.MeshPhysicalNodeMaterial({ roughness: 0.5 }) : new THREE.MeshStandardNodeMaterial({ roughness: 0.5 })
  if (ship) pal = fleetPalette()
  const row = ship ? uniform(0).onObjectUpdate(({ object }) => object.userData.coat ?? 0).add(0.5).div(FLEET_ROWS.length) : 0.5 // whose colours these are
  // a beam's corners are buried in the joints at its ends, where no light was recorded, so in a truss that record is only half believed
  const c = attribute('color', 'vec4'), ao = trussed ? c.x.mul(0.72).add(0.2) : c.x, lamp = c.y.mul(c.y), slot = c.z.mul(255).add(0.5).floor(), rnd = c.w
  const at = vec2(slot.add(0.5).div(W), row), P = texture(pal, at), Q = texture(propTex, vec2(slot.add(0.5).div(W), 0.5))
  const is = (s) => slot.sub(SLOT[s]).abs().lessThan(0.5)
  const g = positionGeometry, girth = uv().x, up = uv().y.oneMinus(), speck = soft(g.xz.add(vec2(g.y.mul(0.83), g.y.mul(0.57))).div(26))
  const line = (x, gap, w) => { const d = abs(fract(x.div(gap)).sub(0.5)).mul(gap), a = fwidth(x).max(0.001); return float(1).sub(smoothstep(a.mul(0.5).add(w), a.mul(1.5).add(w), d)).mul(float(1).sub(smoothstep(gap * 0.1, gap * 0.45, a))) }

  m.colorNode = Fn(() => {
    const col = P.rgb.toVar()
    if (tint) col.assign(mix(col, tint, is('body').select(1, 0)))
    if (walls) col.assign(mix(col, walls, is('house').select(1, 0)))
    col.mulAssign(rnd.mul(0.13).add(0.935)) // no two hatches, plates or cars are quite the same
    col.mulAssign(speck.r.mul(0.15).add(speck.b.mul(0.09)).add(0.88))
    if (ship) If(Q.g.greaterThan(0.5), () => {
      const weld = soft(vec2(girth.mul(0.021), up.mul(0.05)).add(0.7)), seams = max(line(girth, 9, 0.02).mul(smoothstep(0.4, 0.62, weld.g)), line(up, 2.35, 0.016).mul(smoothstep(0.42, 0.66, weld.r)))
      const run = soft(vec2(girth.mul(0.0875), up.mul(0.0062)).add(0.13)), streak = run.g.sub(0.5).mul(1.5).add(run.a.sub(0.5).mul(1.1))
      col.mulAssign(float(1).sub(seams.mul(0.13)))
      col.mulAssign(float(1).sub(smoothstep(0.16, 0.72, streak).mul(0.34)))
      col.mulAssign(soft(vec2(girth.mul(0.0062), up.mul(0.021)).add(0.57)).r.mul(0.3).add(0.85)) // no two tanks of paint, no two summers of sun
      const rust = smoothstep(0.56, 0.84, run.b.mul(0.55).add(run.a.mul(0.45))).mul(smoothstep(0.0, 2.2, up)); col.assign(mix(col, hex('#7c4a2e'), rust.mul(0.5)))
      // scraped back to primer where the lock walls rub
      const rub = smoothstep(3.6, 2.2, up).mul(smoothstep(-0.2, 0.9, up)), worn = soft(vec2(girth.mul(0.0046), up.mul(0.19)).add(0.41)), fine = soft(vec2(girth.mul(0.013), up.mul(0.61)).add(0.23)), chip = worn.r.sub(0.5).mul(1.1).add(fine.a.sub(0.5).mul(1.2)) // long and level: the wall stays put and the ship slides by
      col.assign(mix(col, col.mul(0.34).add(hex('#6e625a').mul(0.5)), smoothstep(0.06, 0.5, chip).mul(rub).mul(0.8)))
      const scum = smoothstep(0.85, 0.1, abs(up.sub(0.1)))
      col.assign(mix(col, hex('#3b3f2f'), scum.mul(worn.b.mul(0.6).add(0.15))))
    })
    if (ship) If(is('deck').or(is('hatch')), () => { col.mulAssign(soft(vec2(g.x.mul(0.11), g.z.mul(0.028))).r.mul(0.2).add(0.88)) })
    if (!ship) col.mulAssign(is('canvas').select(night.mul(-0.52).add(1), 1)) // snow on branches is no brighter than snow on the ground
    if (snowy) { // a hundred winters: soot and water run down the steel, and rust starts where pieces meet and water sits
      const run = soft(vec2(g.x.add(g.z.mul(0.83)).mul(0.27), g.y.mul(0.031)).add(0.21)), blotch = soft(vec2(g.x.sub(g.z).mul(0.071), g.y.mul(0.083)).add(0.63)), fine = soft(vec2(g.x.add(g.z).mul(0.9), g.y.mul(0.21)).add(0.4)), metal = is('steel').or(is('dark')).or(is('mast')).or(is('grate')).select(float(1), float(0))
      const tears = smoothstep(0.5, 0.82, run.g.mul(0.5).add(run.b.mul(0.3)).add(fine.r.mul(0.2))), joint = smoothstep(0.7, 0.1, c.x), rusty = smoothstep(0.55, 0.8, blotch.r.mul(0.42).add(run.a.mul(0.3)).add(fine.g.mul(0.28)).add(joint.mul(0.13)))
      col.mulAssign(float(1).sub(tears.mul(0.3).mul(metal))); col.mulAssign(blotch.b.sub(0.5).mul(0.3).mul(metal).add(1)); col.assign(mix(col, hex('#6b3f29').mul(fine.b.mul(0.7).add(0.65)), rusty.mul(0.62).mul(metal)))
    }
    if (snowy) col.assign(mix(col, themed('#eef2f5', '#4f5c6b'), is('tile').select(smoothstep(0.5, 0.75, normalLocal.y).mul(smoothstep(0.02, 0.3, soft(g.xz.div(19)).g.add(0.08))).mul(0.94), smoothstep(0.72, 0.92, normalLocal.y).mul(is('road').select(smoothstep(0.1, 0.9, soft(g.xz.div(37)).g).mul(0.07).add(0.05), smoothstep(0.34, 0.5, soft(g.xz.div(37)).g.add(ao.mul(0.12))).mul(0.88))))))
    return col.mul(mix(float(0.74), float(1), smoothstep(0.0, 0.42, ao)))
  })()

  const wet = ship ? Q.g.mul(smoothstep(1.1, 0.2, up)) : float(0)
  m.roughnessNode = P.a.mul(float(1).sub(wet.mul(0.6))).add(speck.g.sub(0.5).mul(0.1).mul(float(1).sub(Q.b)))
  m.metalnessNode = Q.r
  m.aoNode = smoothstep(-0.12, 0.46, ao)
  if (ship) {
    m.clearcoatNode = Q.g.mul(0.34); m.clearcoatRoughnessNode = speck.r.mul(0.22).add(0.2)
    m.specularIntensityNode = mix(float(1), float(0.5), Q.g) // years of weather: seen along its length in low sun, the paint still has to read as red
    // plates bow very slightly between the frames, which is what makes a steel hull catch light like steel
    const k = (2 * Math.PI) / 2.4, n = normalLocal, side = vec3(n.z.add(0.0001), 0, n.x.negate()).normalize()
    const a = Q.g.mul(0.034), du = girth.mul(k).cos().mul(up.mul(k).sin()).mul(a), dv = girth.mul(k).sin().mul(up.mul(k).cos()).mul(a)
    m.normalNode = transformNormalToView(n.sub(side.mul(du)).sub(vec3(0, 1, 0).mul(dv)).normalize())
  }

  // ---- after dark
  const on = rnd.greaterThan(0.46).select(1, 0), warm = mix(hex('#ffb469'), hex('#ffe2b0'), rnd.mul(7.3).fract())
  const room = soft(vec2(g.x.add(g.z).mul(0.085), g.y.mul(0.11)).add(0.31)), glowing = room.r.mul(1.5).add(room.b.mul(0.8)).sub(0.35).clamp(0.12, 1.5)
  const rooms = mix(warm, hex('#ffd49a'), room.g).mul(is('window').select(1, 0)).mul(on).mul(glowing).mul(1.55 * lit)
  const bulbs = is('lamp').select(hex('#ffdba6').mul(ship ? 5 : 8), vec3(0)).add(is('red').select(hex('#ff3b30').mul(ship ? 3 : 2.6), vec3(0))).add(is('green').select(hex('#30d158').mul(ship ? 3 : 0), vec3(0)))
  const wash = P.rgb.mul(lamp).mul(glowTint ?? hex('#ffc88c')).mul(glowAmount ?? 1).mul(ship ? mix(float(2.1), float(0.5), Q.g) : 5.5)
  // by day a window is a dark mirror of the sky, brightest where you look along it
  const skim = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus(), pane = mix(hex('#6f8ba1'), hex('#cfe0ec'), skim).mul(skim.pow(2).mul(0.75).add(0.16)).mul(Q.b).mul(rnd.mul(0.5).add(0.7))
  m.emissiveNode = rooms.add(bulbs).add(wash).mul(night).add(pane.mul(night.mul(-0.86).add(1)))
  if (snowy) m.emissiveNode = m.emissiveNode.add(diffuseColor.rgb.mul(air).mul(normalWorld.y.mul(-0.5).add(0.5).mul(0.62).add(0.06)).mul(smoothstep(-0.1, 0.6, ao))) // snow lies all round and throws light back up: the undersides are never black
  if (brake) m.emissiveNode = m.emissiveNode.add(is('red').select(hex('#ff2a1c').mul(brake).mul(mix(float(2.2), float(4.5), night)), vec3(0))) // pressed, they show at any hour
  return m
}

/**
 * The plainer coat that crowds wear: trees, houses, street lamps. Matt, lit by sun and sky. Colour is worked out at the corners, not at
 * every pixel, because a tree three hundred metres off has no use for more.
 */
export function folk(pal, { walls = null, bareRoof = null, plain = false } = {}) {
  const m = new THREE.MeshLambertNodeMaterial(), c = attribute('color', 'vec4'), ao = c.x, lamp = c.y.mul(c.y), slot = c.z.mul(255).add(0.5).floor(), rnd = c.w
  const at = vec2(slot.add(0.5).div(W), 0.5), P = texture(pal, at).level(0), is = (s) => slot.sub(SLOT[s]).abs().lessThan(0.5), g = positionGeometry
  const base = varying(Fn(() => {
    const col = P.rgb.mul(rnd.mul(0.13).add(0.935)).toVar()
    if (walls) col.assign(mix(col, walls, is('house').select(1, 0)))
    if (bareRoof) col.assign(mix(col, vec3(0.13, 0.135, 0.15), is('tile').select(bareRoof.mul(0.8), 0)))
    col.mulAssign(is('canvas').select(night.mul(-0.52).add(1), 1)) // snow on branches is no brighter than snow on the ground
    return col.mul(mix(float(0.74), float(1), smoothstep(0.0, 0.42, ao)))
  })()), hush = varying(smoothstep(-0.12, 0.46, ao))
  m.colorNode = base
  const glow = plain ? vec3(0) : Fn(() => {
    const out = P.rgb.mul(lamp).mul(hex('#ffc88c')).mul(5.5).mul(night).toVar()
    If(is('glass').or(is('window')), () => {
      const on = rnd.greaterThan(0.46).select(1, 0), warm = mix(hex('#ffb469'), hex('#ffe2b0'), rnd.mul(7.3).fract()), room = soft(vec2(g.x.add(g.z).mul(0.085), g.y.mul(0.11)).add(0.31)), glowing = room.r.mul(1.5).add(room.b.mul(0.8)).sub(0.35).clamp(0.12, 1.5)
      const skim = normalView.dot(positionViewDirection).clamp(0, 1).oneMinus(), pane = mix(hex('#6f8ba1'), hex('#cfe0ec'), skim).mul(skim.mul(skim).mul(0.75).add(0.16)).mul(rnd.mul(0.5).add(0.7))
      out.addAssign(mix(warm, hex('#ffd49a'), room.g).mul(is('window').select(1, 0)).mul(on).mul(glowing).mul(1.55).mul(night)); out.addAssign(pane.mul(night.mul(-0.86).add(1)))
    })
    out.addAssign(is('lamp').select(hex('#ffdba6').mul(8), vec3(0)).add(is('red').select(hex('#ff3b30').mul(2.6), vec3(0))).mul(night))
    return out
  })().toVar()
  m.emissiveNode = glow.add(base.mul(air.mul(hush).add(floodlight()))); m.setupEnvironment = () => null
  return plainly(m)
}

const inkGlow = materialColor.rgb.mul(night).mul(0.1)
/** The ship's real name, painted on its bow and stern. */
export function nameMaterial(text, ink = '#eef0ec') {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 96
  const x = cv.getContext('2d')
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 96)
  let size = 84
  do { x.font = `680 ${size}px Archivo, "Arial Narrow", sans-serif`; size -= 2 } while (x.measureText(text).width > 1000 && size > 24)
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 512, 51)
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, roughness: 0.5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, color: ink, alphaMap: t, opacity: 0.94 })
  m.emissiveNode = inkGlow
  return m
}
