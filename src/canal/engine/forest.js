// The forest. Eleven trees were grown twig by twig in Blender and photographed under light from the right, from the left, and from
// above and in front. Every tree on the land is one of those photographs, turned to face the camera, with the three lights mixed to match
// wherever the sun or moon really is. Two triangles each, so there can be thirty thousand of them, and each throws the shadow of its own branches.
import * as THREE from 'three/webgpu'
import { Fn, If, Loop, abs, attribute, cameraPosition, cameraWorldMatrix, color, dot, float, floor, fract, int, length, max, min, mix, normalize, positionGeometry, pow, screenCoordinate, select, sin, smoothstep, texture, time, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl'
import sheet from './forest.json'
import { cut, floodAt, floodOf, night, rise, shared, sight, swell, themed } from './kit.js'
import { haze, sunDir } from './sky.js'

export const SPECIES = Object.keys(sheet), EVERGREEN = ['spruce', 'fir', 'slim', 'young', 'pine', 'cedar']
export const tall = (k) => sheet[k].frame
/** Which tree an instance is travels in the slot where other things keep their bridge: below minus one, so it can never be mistaken for one. */
export const speciesMark = (k) => -2 - SPECIES.indexOf(k)
/** The light on broad matt things just now: what the sun gives, and what the sky gives. */
export const sunTone = shared(new THREE.Color('#fff')), skyTone = shared(new THREE.Color('#555'))

/** One upright card, a metre high, standing on its foot. */
export const card = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); card.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 0.72)

const blank = () => { const t = new THREE.DataTexture(new Uint8Array([60, 60, 60, 0]), 1, 1); t.needsUpdate = true; return t }
const picture = blank(), source = texture(picture), pictured = () => source.value !== picture
const load = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error(response.status)
  const bits = await createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const t = new THREE.Texture(bits); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t
}
let season = '', fine = false
function any(name) {
  const path = `/props/${name}${season}`, read = () => load(path + '.avif').catch(() => load(path + '.webp'))
  return read().catch(read)
}
const release = (t) => { t.dispose(); t.image?.close?.() }
function install(t, sharp) {
  if (fine) { release(t); return false }
  const old = source.value
  source.value = t; fine = sharp
  if (old !== picture) setTimeout(() => release(old), 3000)
  return true
}
let early = null
export function fetchForest(small, summer) { season = summer ? '-summer' : ''; early = any(small ? 'forest-small' : 'forest'); early.catch(() => {}) }
/** Fetch the sheet. A phone's trees are never more than a couple of hundred dots tall, so it is sent a quarter of the picture. */
export async function unrollForest(small, summer) {
  season = summer ? '-summer' : ''
  try { install(await (early ?? any(small ? 'forest-small' : 'forest')), false) } catch (error) { console.warn('Forest', error) }
}
/** The same sheet at four times the detail, for sharp screens. It is fetched once everything is on screen and calm, and takes the first one's place between two frames. */
export async function finerForest(renderer, then) {
  const t = await any('forest-fine')
  try { renderer.initTexture(t); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame) }
  catch (error) { release(t); throw error }
  if (install(t, true)) then()
}

const lamplight = Fn(([at]) => { // the floodlights at a bridge, on something with twigs facing every way
  const sum = vec3(0).toVar()
  If(night.greaterThan(0.02), () => { Loop(4, ({ i }) => { const p = floodAt.element(i), by = floodOf.element(i), d = length(p.xyz.sub(at)).toVar(); If(d.lessThan(p.w), () => { const edge = float(1).sub(pow(d.div(p.w), 4)).toVar(); sum.addAssign(by.xyz.mul(edge.mul(edge)).div(pow(d, by.w).max(0.01))) }) }) })
  return sum.mul(0.42 / Math.PI).min(0.6)
})

export function forestCoat(settle, summer) {
  const rects = uniformArray(SPECIES.map((k) => new THREE.Vector4(...sheet[k].at)), 'vec4'), shape = uniformArray(SPECIES.map((k) => new THREE.Vector4(sheet[k].wide, sheet[k].foot, EVERGREEN.includes(k) ? 1 : 0, k === 'scrub' ? 1.55 : 1)), 'vec4')
  const m = new THREE.MeshBasicNodeMaterial({ lights: false, side: THREE.DoubleSide, forceSinglePass: true, transparent: true /* drawn after land, sky and water, so that whatever shows between the twigs is already there */ }), S = attribute('spot', 'vec4'), W = attribute('way', 'vec4'), which = int(attribute('home', 'float').negate().sub(1.5)), R = rects.element(which), K = shape.element(which), q = positionGeometry
  const turned = fract(W.w.mul(3.73)).greaterThan(0.5), side = normalize(cameraWorldMatrix.element(0).xyz), back = cameraWorldMatrix.element(2).xyz
  m.positionNode = Fn(() => {
    const size = floor(S.w).div(100), rank = fract(S.w), gone = smoothstep(sight, sight.mul(0.82), S.xz.sub(cameraPosition.xz).length()).max(smoothstep(0.02, 0.3, cut)), keep = mix(float(1.03), float(0.46), smoothstep(0.1, 1.9, swell)), grow = size.mul(swell.mul(0.72).add(1)).mul(smoothstep(0, 0.06, keep.sub(rank))).mul(gone)
    const up = normalize(mix(vec3(0, 1, 0), cameraWorldMatrix.element(1).xyz, smoothstep(0.6, 0.95, back.y))) // looked down on from high above, a card leans back to meet the eye
    const sway = sin(time.mul(0.85).add(S.x.mul(0.13)).add(S.z.mul(0.11))).add(sin(time.mul(1.9).add(S.x)).mul(0.4)).mul(q.y.mul(q.y)).mul(0.0042)
    const off = side.mul(q.x.mul(K.x).add(sway)).add(up.mul(q.y.sub(K.y))).mul(grow)
    return vec3(S.x.add(W.x.mul(swell)).add(off.x), settle(W.y, S.y).add(off.y.div(rise)), S.z.add(W.z.mul(swell)).add(off.z))
  })()
  const at = varying(R.xy.add(vec2(select(turned, float(0.5).sub(q.x), q.x.add(0.5)), q.y.oneMinus()).mul(R.zw))), evergreen = varying(K.z), pale = varying(K.w), high = varying(q.y), own = varying(fract(W.w.mul(9.17)))
  // where the sun is, as this tree sees it: to its right or left, above and in front, or behind
  const face = normalize(vec3(back.x, 0, back.z)), x = dot(sunDir, side).mul(select(turned, float(-1), float(1))), z = dot(sunDir, face)
  const share = varying(vec4(x.max(0).mul(x.max(0)), x.min(0).mul(x.min(0)), sunDir.y.mul(sunDir.y).add(z.max(0).mul(z.max(0))), z.min(0).mul(z.min(0)))), near = varying(lamplight(vec3(S.x, S.y.add(6), S.z)))
  const photo = source.sample(at).bias(-0.45), lit = photo.rgb.mul(photo.rgb).toVar(), sides = lit.r.add(lit.g)
  const sunlit = lit.r.mul(share.x).add(lit.g.mul(share.y)).add(lit.b.mul(share.z)).add(sides.mul(0.2).mul(share.w)), open = lit.b.mul(0.66).add(sides.mul(0.2))
  const snowy = summer ? float(0) : smoothstep(0.17, 0.4, lit.b), bark = mix(color('#e9dccd'), color('#cdc8c6'), own), leafy = mix(mix(color('#b6d95d'), color('#72b864'), own), color('#b59a7c'), smoothstep(0.2, 0.06, high)), bare = summer ? leafy.mul(1.32) : bark, green = summer ? mix(color('#76b68a'), color('#a4c574'), own) : mix(color('#b9e3c0'), color('#d3e6b4'), own), tint = mix(mix(bare, green, evergreen).mul(1.12).mul(summer ? 1 : pale), themed('#ffffff', '#6c7a8c'), snowy)
  const mesh = fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189).fract().sub(0.5) // spreads the few steps of see-through that four samples can show
  m.colorNode = vec4(sunlit.mul(sunTone).add(open.mul(skyTone)).add(open.mul(near)).mul(tint).mul(own.mul(0.16).add(0.92)), photo.a.mul(1.08).add(mesh.mul(0.22).mul(smoothstep(0.02, 0.2, photo.a))).clamp(0, 1))
  m.maskNode = photo.a.greaterThan(0.03); m.maskShadowNode = source.sample(at).a.greaterThan(0.34)
  // where a twig covers part of a dot, the rest of the dot keeps what is behind it. Over solid ground the picture stays solid.
  m.alphaToCoverage = true; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor
  m.userData.gain = 0.72; m.userData.stay = 0.46; m.userData.ready = pictured
  return m
}

/** How a shadow's own numbers are packed: which tree, what it stands among (by itself, in a wood, in a hedge along the canal or one across it), and how far it is from the water, in one; the lie of the land in the other. */
export const REACH = 640, shadeMark = (k, lat, among) => -2 - SPECIES.indexOf(k) - 16 * [true, false, 'u', 'lat'].indexOf(among) - 0.01 - 0.96 * Math.min(1, Math.abs(lat) / REACH)
export const leanMark = (gx, gz) => { const q = (x) => Math.max(-0.45, Math.min(0.45, x)); return Math.round(q(gx) * 1000 + 500) + q(gz) + 0.5 }
/** The same trees again as the sun sees them, laid along the ground away from it: each throws the shadow of its own branches, as long and as
 *  blue as the hour makes it. They are laid on the land as it slopes, stop at the quay, and take away only the sun's share of the light. */
export function forestShade(settle, edge, summer) {
  const rects = uniformArray(SPECIES.map((k) => new THREE.Vector4(...sheet[k].at)), 'vec4'), shape = uniformArray(SPECIES.map((k) => new THREE.Vector4(sheet[k].wide, sheet[k].foot, 0, 0)), 'vec4')
  const m = new THREE.MeshBasicNodeMaterial({ lights: false, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, fog: false }), S = attribute('spot', 'vec4'), W = attribute('way', 'vec4'), code = attribute('home', 'float').negate().sub(2), among = floor(code.div(16)), which = int(code.sub(among.mul(16))), R = rects.element(which), K = shape.element(which), q = positionGeometry
  const fall = normalize(sunDir.xz).negate(), hilly = swell.mul(0.12).add(1), lie = vec2(floor(W.w).sub(500).div(1000), fract(W.w).sub(0.5)).mul(hilly)
  const size = floor(S.w).div(100), rank = fract(S.w), gone = smoothstep(sight, sight.mul(0.82), S.xz.sub(cameraPosition.xz).length()).max(smoothstep(0.02, 0.3, cut)), keep = mix(float(1.03), float(0.46), smoothstep(0.1, 1.9, swell)), grow = size.mul(swell.mul(0.72).add(1)).mul(smoothstep(0, 0.06, keep.sub(rank))).mul(gone)
  const long = float(1).div(sunDir.y.div(length(sunDir.xz)).add(dot(lie, fall)).max(0.082)).min(12), off = fall.mul(q.y.sub(K.y).mul(long)).add(vec2(fall.y.negate(), fall.x).mul(q.x.mul(K.x))).mul(grow)
  m.positionNode = Fn(() => {
    const at = vec3(S.x.add(W.x.mul(swell)).add(off.x), settle(W.y, S.y).mul(rise).add(dot(lie, off)).add(0.1), S.z.add(W.z.mul(swell)).add(off.y)).toVar()
    const eye = cameraPosition.sub(at).toVar(), far = length(eye).toVar() // drawn a little nearer along the same line of sight: the same dot on the screen, but never lost in a fold of the ground
    at.addAssign(eye.div(far).mul(far.mul(0.004).add(0.1).min(4)))
    return vec3(at.x, at.y.div(rise), at.z)
  })()
  // Shade is never darker than shade. Where several trees' shadows fall on the same snow each takes only its share, so together they come to one:
  // in a wood by how closely the trees stand, in a hedge by how nearly the sun shines along it.
  const beyond = normalize(vec2(W.x, W.z)), beside = vec2(beyond.y, beyond.x.negate()), reach = long.mul(grow), broad = K.x.mul(grow).mul(0.6), down = abs(dot(fall, among.lessThan(2.5).select(beside, beyond)))
  const many = among.lessThan(0.5).select(float(1), among.lessThan(1.5).select(reach.mul(broad).div(110), min(reach.mul(down), broad.div(down.mul(down).oneMinus().max(0.0004).sqrt())).div(6.5))), share = varying(float(1).div(many.clamp(1, 24)))
  const turned = fract(floor(W.w).mul(0.37)).greaterThan(0.5), at = varying(R.xy.add(vec2(select(turned, float(0.5).sub(q.x), q.x.add(0.5)), q.y.oneMinus()).mul(R.zw))), high = varying(q.y), wide = varying(q.x)
  const inland = varying(fract(code).sub(0.01).div(0.96).mul(REACH).add(dot(off, normalize(vec2(W.x, W.z))))), slope = varying(max(0, dot(normalize(vec3(lie.x.negate(), 1, lie.y.negate())), sunDir)))
  m.colorNode = Fn(() => {
    const cover = source.sample(at).bias(high.mul(1.5)).a.mul(1.12).min(1).mul(smoothstep(0.5, 0.47, abs(wide))).mul(smoothstep(1, 0.96, high)).toVar() // half a degree of sun: edges soften the further they fall
    const land = smoothstep(-0.2, 1.2, inland).mul(mix(float(1), smoothstep(edge, edge - 9, inland), smoothstep(0, 0.05, cut)))
    const sun = sunTone.mul(slope), open = skyTone.mul(vec3(1.03, 1.01, 1)), white = mix(vec3(summer ? 0.2 : 0.78), vec3(0.4), night), air = haze.veil, clear = air.a.oneMinus(), glow = air.rgb.mul(air.a)
    const left = open.mul(white).mul(clear).add(glow).div(sun.add(open).mul(white).mul(clear).add(glow).max(0.0001))
    return vec4(pow(mix(vec3(1), left, cover.mul(land).mul(mix(float(0.94), float(0.6), night))), vec3(share)), 1)
  })()
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor
  m.userData.gain = 0.72; m.userData.stay = 0.46; m.userData.ready = pictured
  return m
}
