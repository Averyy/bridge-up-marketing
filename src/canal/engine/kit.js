import * as THREE from 'three/webgpu'
import { Fn, If, Loop, attribute, cameraViewMatrix, directPointLight, uniform, uniformArray, mix, color, float, length, normalWorld, positionLocal, positionView, positionWorld, pow, renderGroup, texture, vec3, vec4 } from 'three/tsl'
import { SIZE, grown, had, rand } from './grain.js'

/** A setting that everything reads. It goes to the graphics chip once a picture, instead of once for every object in it. */
export const shared = (v) => uniform(v).setGroup(renderGroup), sharedList = (v, type) => uniformArray(v, type).setGroup(renderGroup)

/** 0 = day, 1 = night. Every themed material follows it. */
export const night = shared(0)
export const themed = (day, dark) => mix(color(day), color(dark), night)

/** 0 = true scale, >0 = wider canal for the zoomed-out view. Geometry carries its own outward `push`. */
export const swell = shared(0)
export const rise = shared(1)
/** How many metres off a tree or house can still be seen. Near the ground the air swallows them sooner; from higher up the view is clearer. */
export const sight = shared(2500)
/** 0 = the land runs on into haze. 1 = it is a clean block cut out of the country, with its rock showing. */
export const cut = shared(0)
export const pushed = () => { const v = attribute('push', 'vec2'); return positionLocal.add(vec3(v.x, 0, v.y).mul(swell)) }

/** Light from the sky on broad matt surfaces. One colour does the job of a full environment lookup at every pixel. */
export const air = shared(new THREE.Color('#555'))
/** The four floodlights at a bridge, for broad matt things: plain diffuse light, and no work at all by day. x, y, z, reach. Then colour times strength, and how it falls off. */
const FOUR = () => sharedList([0, 1, 2, 3].map(() => new THREE.Vector4(0, -1e5, 0, 1)), 'vec4')
export const floodAt = FOUR(), floodOf = FOUR()
export const floodlight = Fn(() => {
  const sum = vec3(0).toVar()
  If(night.greaterThan(0.02), () => {
    Loop(4, ({ i }) => {
      const at = floodAt.element(i), by = floodOf.element(i), to = at.xyz.sub(positionWorld).toVar(), d = length(to).toVar()
      If(d.lessThan(at.w), () => { const edge = float(1).sub(pow(d.div(at.w), 4)).toVar(); sum.addAssign(by.xyz.mul(edge.mul(edge)).div(pow(d, by.w).max(0.01)).mul(normalWorld.dot(to.div(d)).max(0))) })
    })
  })
  return sum.mul(1 / Math.PI).min(0.95) // bright snow under a lamp, but never so bright that it glows like one
})
class FloodsNode extends THREE.LightingNode {
  static get type() { return 'FloodsNode' }
  constructor(light = null) { super(); this.light = light }
  getHash() { return this.light.uuid }
  setup(builder) {
    const from = builder.context.positionView || positionView
    Loop(this.light.count, ({ i }) => {
      const at = floodAt.element(i), by = floodOf.element(i)
      builder.lightsNode.setupDirectLight(builder, this, directPointLight({ color: by.xyz, lightVector: cameraViewMatrix.mul(vec4(at.xyz, 1)).xyz.sub(from), cutoffDistance: at.w, decayExponent: by.w }))
    })
  }
}
class Floods extends THREE.Light { constructor(count) { super(0xffffff, 1); this.count = count; this.type = 'Floods' } }
Floods.registerNode(FloodsNode)
export const floods = (count) => new Floods(count)
const simple = []
let few = null
/** Lit by the sun and the sky alone. Everything else that falls on it is worked out in the material itself. */
export const plainly = (m) => { simple.push(m); if (few) m.lightsNode = few; return m }
export const litBy = (node) => { few = node; for (const m of simple) m.lightsNode = node }
/** Something matt. */
export const matt = (m) => {
  m.setupEnvironment = () => null
  if (m.colorNode) m.emissiveNode = (m.emissiveNode ?? vec3(0)).add(m.colorNode.mul(air.add(floodlight())))
  return plainly(m)
}

const mats = new Map()
export function mat(name, day, dark, { push, ...opt } = {}) {
  if (!mats.has(name)) {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0.05, ...opt })
    m.colorNode = mix(uniform(new THREE.Color(day)), uniform(new THREE.Color(dark)), night)
    if (push) m.positionNode = pushed()
    mats.set(name, m)
  }
  return mats.get(name)
}

/** Collects boxes and beams into one geometry. */
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.col = null }
  color(hex) { this.col = new THREE.Color(hex); return this }
  quad(a, b, c, d) {
    const u = new THREE.Vector3().subVectors(b, a), v = new THREE.Vector3().subVectors(d, a), n = u.cross(v).normalize()
    for (const q of [a, b, c, a, c, d]) {
      this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z)
      if (this.col) this.c.push(this.col.r, this.col.g, this.col.b)
    }
  }
  hex(v) { // eight corners: 0-3 one end, 4-7 the other, same winding
    this.quad(v[0], v[1], v[2], v[3]); this.quad(v[7], v[6], v[5], v[4])
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(v[i + 4], v[j + 4], v[j], v[i]) }
  }
  beam(ax, ay, az, bx, by, bz, w = 0.6, h = w) {
    const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz)
    const d = new THREE.Vector3().subVectors(b, a).normalize()
    const up = Math.abs(d.y) > 0.95 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
    const s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(w / 2)
    const t = new THREE.Vector3().crossVectors(s, d).normalize().multiplyScalar(h / 2)
    const c = (o, i, j) => o.clone().addScaledVector(s, i).addScaledVector(t, j)
    this.hex([c(a, -1, -1), c(a, 1, -1), c(a, 1, 1), c(a, -1, 1), c(b, -1, -1), c(b, 1, -1), c(b, 1, 1), c(b, -1, 1)])
    return this
  }
  /** Box by centre (x, z), base y and size. */
  box(x, y, z, w, h, d) { return this.beam(x, y + h / 2, z - d / 2, x, y + h / 2, z + d / 2, w, h) }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    return g
  }
  mesh(material, cast = true) {
    const m = new THREE.Mesh(this.build(), material)
    m.castShadow = cast; m.receiveShadow = true
    return m
  }
}

// small repeatable noise
export { rand }
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j
  const a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g)
  return (rand(i, j) * (1 - a) + rand(i + 1, j) * a) * (1 - b) + (rand(i, j + 1) * (1 - a) + rand(i + 1, j + 1) * a) * b
}
export const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 5) * 0.15
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// ---- soft, seamless noise in two small pictures. Reading one costs a fraction of working noise out at every pixel.
function picture(d) {
  const t = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = +(new URLSearchParams(location.search).get('aniso') ?? 2); t.needsUpdate = true
  return t
}
let softTex = null
const makeSoft = () => picture(had('soft') ?? new Uint8Array(SIZE * SIZE * 4))
/** Four sizes at once, each 0 to 1: 8, 16, 32 and 64 cells across one repeat. */
const cold = new URLSearchParams(location.search).has('cold') ? Math.random() * 1e-5 : 0 // design check: a fresh set of shaders, as on a first visit
export const soft = (at) => texture((softTex ??= makeSoft()), cold ? at.add(cold) : at)
/** Water: slope in x and y (0.5 is flat), then height. */
export async function prepareKit() { softTex ??= makeSoft(); if (softTex.image.data !== had('soft')) { softTex.image.data = await grown('soft'); softTex.needsUpdate = true } }
