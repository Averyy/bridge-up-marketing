// The sky, and the air between the camera and whatever it is looking at. The water mirrors this same sky, so the two always agree.
import * as THREE from 'three/webgpu'
import { Fn, If, fwidth, hash, mrt, sin, vec4, cameraPosition, color, dot, exp, float, fog, length, mix, normalize, positionGeometry, positionWorld, pow, smoothstep, renderGroup, screenUV, texture, time, uniform, vec2, vec3 } from 'three/tsl'
import { cut, night, shared, soft } from './kit.js'

export const golden = shared(0) // how low the sun is: 0 high, 1 on the horizon
export const sunDir = shared(new THREE.Vector3(0.5, 0.6, 0.4))
export const sea = shared(0) // the level of the water in view
export const near_ = shared(230) // how far off the air starts to show
export const murk = shared(1) // how much haze there is: full close to the ground, none once the canal is a model on a table
export const edgeAt = shared(new THREE.Vector4(0, 0, 0, 0))

const disc = (near) => smoothstep(0.99992, 0.999982, near) // half a degree across, as it really is, with no edge the haze would not have softened
/** Bright haze at the horizon, deeper above, with thin high cloud. */
export const cold = shared(1) // 1 in winter: mist on the water, ice along the walls
const SPIKES = (near) => color('#ffdca2').mul(pow(near, 1400)).mul(1.5).add(color('#ffe4b4').mul(pow(near, 12000)).mul(2.6)).add(color('#ffeccb').mul(pow(near, 52000)).mul(7)).add(disc(near).mul(color('#fff2d4')).mul(16)) // the sun itself, low over the canal
const skyOf = (clouds, sun = true) => Fn(([r]) => {
  const up = r.y.max(0.004).toVar(), across = r.xz.div(up.add(0.16))
  let cloud = float(0), body = float(0.5)
  if (clouds) {
    const veil = clouds > 1 ? soft(across.mul(0.085).add(time.mul(0.0004))) : vec4(0.5), wisps = soft(across.mul(0.05).add(vec2(0.31, 0.17)).add(veil.rg.sub(0.5).mul(0.16)))
    const combed = soft(vec2(across.x.mul(0.46).add(across.y.mul(0.3)), across.y.mul(0.052).sub(across.x.mul(0.034))).add(veil.ba.sub(0.5).mul(0.05)).add(0.43)) // high ice cloud, drawn out along the wind
    body = wisps.r.mul(0.5).add(wisps.g.mul(0.5)).toVar(); cloud = smoothstep(0.4, 0.86, wisps.r.mul(0.55).add(wisps.g.mul(0.3)).add(wisps.b.mul(0.15)).add(combed.g.sub(0.5).mul(0.3)).add(combed.b.sub(0.5).mul(0.2)).add(combed.a.sub(0.5).mul(0.12))).mul(smoothstep(0.02, 0.16, up)).toVar()
  }
  const near = dot(r, normalize(sunDir)).clamp(0, 1).toVar()
  // three skies, and only the ones that are showing are worked out
  const day = mix(mix(mix(color('#c9dde9'), color('#82b6dc'), smoothstep(0.0, 0.2, up)), color('#2f6fa8'), smoothstep(0.08, 0.7, up)), mix(color('#dfe7ee'), color('#ffffff'), smoothstep(0.35, 0.62, body)), cloud.mul(clouds ? 0.82 : 0.6)).mul(0.88).add(color('#fff0d2').mul(pow(near, 9)).mul(0.2))
  let gold = mix(mix(mix(color('#ffcf94'), color('#f0a98c'), smoothstep(0.0, 0.13, up)), color('#4c68a8'), smoothstep(0.06, 0.5, up)), clouds ? mix(mix(color('#9a7698'), color('#f3906c'), smoothstep(0.38, 0.6, body)), color('#ffd9a6'), pow(near, 5).mul(0.75).add(smoothstep(0.56, 0.74, body).mul(0.45)).clamp(0, 1)) : color('#ffab80'), cloud.mul(clouds ? smoothstep(0, 0.1, up).mul(0.86) : 0.62)).add(color('#ff9a45').mul(pow(near, 7)).mul(clouds ? 0.5 : 0.3)).add(color('#ffcb84').mul(pow(near, 70)).mul(clouds ? 0.5 : 0.16)) /* the air in front of a ship must not outshine the ship */
  if (clouds && sun) gold = gold.add(SPIKES(near))
  const town = exp(up.mul(-13)), dark = mix(mix(color('#1a2938'), color('#050b15'), smoothstep(0.0, 0.46, up)), color('#26323f'), cloud.mul(0.34)).add(color('#7a4c2a').mul(town).mul(0.36))
  const air = vec3(0).toVar(), page = mix(mix(color('#dfe3e2'), color('#e2cfbd'), golden), color('#0e1720'), night)
  If(night.lessThan(0.999), () => {
    If(golden.lessThan(0.999), () => { air.addAssign(day.mul(golden.oneMinus())) })
    If(golden.greaterThan(0.001), () => { air.addAssign(gold.mul(golden)) })
    air.mulAssign(night.oneMinus())
  })
  If(night.greaterThan(0.001), () => { air.addAssign(dark.mul(night)) })
  return mix(air, page, smoothstep(-0.02, -0.2, r.y))
})
export const skyAt = skyOf(2), hazeAt = skyOf(0)

// Two small pictures that save working the same thing out at every dot of the screen. Neither loses anything: both are smooth, and the
// sun, which is not, is always worked out exactly.
// 1. The colour of the air in every direction the camera sees. Every surface is tinted towards it with distance.
const airMap = new THREE.RenderTarget(480, 300, { /* one size for every window: scenery that stands still keeps hold of this picture, so it must never be swapped for another */ type: THREE.HalfFloatType, depthBuffer: false }), unproject = uniform(new THREE.Matrix4()), turned = uniform(new THREE.Matrix4())
export const flipped = uniform(0).setGroup(renderGroup) // 1 while the water's mirror is being drawn, whose picture is the other way round
const airPaint = new THREE.NodeMaterial(); airPaint.fragmentNode = Fn(() => {
  const at = unproject.mul(vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), 1, 1)), look = normalize(turned.mul(vec4(at.xyz.div(at.w), 0)).xyz).toVar()
  const glow = hazeAt(normalize(vec3(look.x, look.y.max(0).mul(0.6).add(0.012), look.z)))
  return vec4(mix(glow, color('#4f6590').mul(0.62), smoothstep(-0.07, -0.36, look.y).mul(golden).mul(0.9)), 1) // towards the horizon haze glows with the low sun; looking down through it, it only scatters the blue of the sky overhead
})()
// 2. The whole sky overhead, as the water mirrors it: the horizon is the rim of a circle, and straight up is its middle.
const skyMap = new THREE.RenderTarget(1024, 1024, { type: THREE.HalfFloatType, depthBuffer: false })
const skyPaint = new THREE.NodeMaterial(); skyPaint.fragmentNode = Fn(() => {
  const p = screenUV.mul(2).sub(1).toVar(), q = p.div(length(p).max(1)).toVar(), r = dot(q, q).min(0.9995)
  return vec4(skyOf(1, false)(vec3(q.x.mul(2), r.oneMinus(), q.y.mul(2)).div(r.add(1))), 1)
})()
export const skyMirrored = (r) => Fn(() => { // r points up from the water
  const sky = texture(skyMap.texture, r.xz.div(r.y.add(1)).mul(0.5).add(0.5)).level(0).rgb.toVar()
  If(golden.mul(night.oneMinus()).greaterThan(0.001), () => { sky.addAssign(SPIKES(dot(r, sunDir).clamp(0, 1)).mul(golden).mul(night.oneMinus())) })
  return sky
})()
const airQuad = new THREE.QuadMesh(airPaint), skyQuad = new THREE.QuadMesh(skyPaint); let skyKey = '', skyAge = 99
/** Paint both, before anything that uses them is drawn. The clouds drift so slowly that their picture keeps for half a second. */
export function paintAir(renderer, camera) {
  unproject.value.copy(camera.projectionMatrixInverse); turned.value.copy(camera.matrixWorld)
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(airMap); airQuad.render(renderer)
  const key = `${golden.value.toFixed(3)} ${night.value.toFixed(3)} ${sunDir.value.x.toFixed(3)} ${sunDir.value.y.toFixed(3)} ${sunDir.value.z.toFixed(3)}`
  if (key !== skyKey || ++skyAge > 30) { skyKey = key; skyAge = 0; renderer.setRenderTarget(skyMap); skyQuad.render(renderer) }
  renderer.setRenderTarget(was)
}
export const freshSky = () => { skyKey = '' }

/** What the air adds between the camera and a point, and how much: for things that darken what is behind them instead of covering it. */
export const haze = { veil: null }
export function buildSky(scene, summer) {
  const m = new THREE.MeshBasicNodeMaterial({ lights: false, side: THREE.BackSide, depthWrite: false, transparent: true, fog: false })
  const ray = normalize(positionGeometry), starry = Fn(() => { // after dark, a few hundred stars, the way they thin out towards a town
    const sum = vec3(0).toVar()
    If(night.greaterThan(0.4), () => {
      for (const [size, few, power] of [[95, 0.982, 1.5], [210, 0.975, 0.62]]) {
        const p = ray.xz.div(ray.y.max(0).add(1)).mul(size), cell = p.floor(), id = cell.x.add(cell.y.mul(977)).add(size * 60 + 200000), pick = hash(id), dot_ = fwidth(p.x).add(fwidth(p.y)).mul(0.5).max(0.0001), d = length(p.fract().sub(vec2(hash(id.add(7)), hash(id.add(19))).mul(0.7).add(0.15))).div(dot_)
        sum.addAssign(mix(color('#bcd0ff'), color('#ffe9cf'), hash(id.add(31))).mul(smoothstep(1.35, 0.25, d)).mul(smoothstep(few, 1, pick).mul(0.8).add(0.2)).mul(pick.greaterThan(few).select(float(1), float(0))).mul(sin(time.mul(hash(id.add(43)).mul(2.6).add(0.9)).add(pick.mul(90))).mul(0.18).add(0.82)).mul(power))
      }
      sum.mulAssign(smoothstep(0.05, 0.34, ray.y).mul(smoothstep(0.55, 0.95, night)))
    })
    return sum
  })()
  m.colorNode = skyAt(ray).add(starry); m.opacityNode = smoothstep(0.55, 0, cut)
  const look_ = normalize(positionGeometry), hot = disc(dot(look_, normalize(sunDir)).clamp(0, 1)).mul(golden)
  const toSun = dot(look_, sunDir).clamp(0, 1), aura = pow(toSun, 1500).mul(0.18).mul(golden).mul(night.oneMinus()) // too faint to glow by itself: it is what the beams of light are made from
  m.mrtNode = mrt({ emissive: vec4(color('#ffd9a0').mul(hot).add(vec3(1, 0.86, 0.66).mul(aura)), 0) }) // the sun itself is what blooms, and the sky is never out of focus
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m)
  dome.layers.set(5); dome.renderOrder = -100; dome.frustumCulled = false; scene.add(dome) // seen by the camera only: the water mirrors a small picture of the sky
  const under = new THREE.MeshBasicNodeMaterial({ lights: false, side: THREE.BackSide, depthWrite: false, fog: false }); under.colorNode = m.colorNode // except when it lies perfectly still, and has to mirror every wisp of cloud
  const below = new THREE.Mesh(dome.geometry, under); below.layers.set(4); below.renderOrder = -100; below.frustumCulled = false; scene.add(below)
  // aerial perspective: distance takes everything gently towards the colour of the sky behind it
  const off = positionWorld.sub(cameraPosition), far = length(off), low = exp(positionWorld.y.max(0).div(-420)), look = off.div(far)
  const thick = exp(pow(far.sub(near_).max(0).div(mix(float(1500), float(1250), golden)), 1.2).negate().mul(low)).oneMinus()
  // sea smoke: on a freezing day the canal is warmer than the air, and a thin mist drifts just over it. Worked out along the line of sight.
  const H = 2.6, top = cameraPosition.y.sub(sea).max(1), low_ = positionWorld.y.sub(sea).max(0), drift = soft(positionWorld.xz.div(230).add(vec2(time.mul(0.0035), time.mul(0.0022)))), wisp = smoothstep(0.34, 0.74, drift.g.mul(0.6).add(drift.b.mul(0.4))).mul(1.5).add(0.22)
  const mist_ = () => exp(far.mul(H).mul(exp(low_.div(-H)).sub(exp(top.div(-H)))).div(top.sub(low_).abs().max(0.6)).mul(0.0052).mul(wisp).negate()).oneMinus().clamp(0, 0.6).mul(mix(mix(float(0.13), float(0.3), golden), float(0.6), night)).mul(cold)
  const tint = texture(airMap.texture, vec2(mix(screenUV.x, screenUV.x.oneMinus(), flipped), screenUV.y)).level(0).rgb
  const veil = Fn(() => { // what the air adds, and how much of it there is
    const out = vec4(0).toVar()
    If(murk.greaterThan(0.002), () => { const mist = summer ? float(0) : mist_().toVar(), full = (summer ? thick.mul(smoothstep(0, 0.8, thick)) : thick.max(mist)).mul(murk).toVar(); If(full.greaterThan(0.002), () => { out.assign(vec4(tint.mul(night.mul(0.5).mul(mist).add(1)), full)) }) })
    const rim = smoothstep(edgeAt.z, edgeAt.w, length(positionWorld.xz.sub(edgeAt.xy))).mul(edgeAt.w.greaterThan(1).select(float(1), float(0))).toVar()
    If(rim.greaterThan(out.a), () => { out.assign(vec4(mix(tint, out.rgb, out.a.div(rim)), rim)) })
    return out
  })().toVar()
  scene.fogNode = fog(veil.rgb, veil.a); haze.veil = veil
  return (camera) => { for (const d of [dome, below]) { d.position.copy(camera.position); d.scale.setScalar(camera.far * 0.6); d.visible = cut.value < 0.55 } }
}

