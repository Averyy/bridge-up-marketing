import * as THREE from 'three/webgpu'
import { abs, dot, emissive, float, Fn, fract, hash, If, int, lights, Loop, max, mix, mrt, output, pass, pmremTexture, positionWorld, renderGroup, renderOutput, screenCoordinate, shadow, sign, smoothstep, texture, time, uniform, uniformArray, uv, vec2, vec3, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { BRIDGES, LOCKS, TOP, U_END, bankY, headAt, pose, uToS, waterY } from './canal.js'
import { feed, inRecording, onFeed, startFeed } from './feed.js'
import { air, cut, floods, litBy, night, prepareKit, rise, shared, sight, smooth, swell } from './kit.js'
import { prepareWaves } from './waves.js'
import { EDGE, FULL, LAKE, OUT, buildLand, groundY, winter } from './ground.js'
import { breeze, buildWater } from './water.js'
import { buildSky, cold, edgeAt, freshSky, golden, murk, near_, paintAir, sea, sunDir } from './sky.js'
import { beams } from './rays.js'
import { buildSmoke } from './smoke.js'
import { fetchForest, finerForest, skyTone, sunTone } from './forest.js'
import { buildBridges, fetchSpan, skywayAt, skywayWay } from './spans.js'
import { buildSample, ON_BRIDGE } from './sample.js'
import { develop, lens, softness } from './lens.js'
import { buildShips, identify, phone, prepareFleet, stray } from './fleet.js'
import { breathe, manners, model } from './models.js'
import { drift, inLock } from './helm.js'
import { stir as resend } from './quiet.js'
import { buildGulls } from './gulls.js'
import { lightNow, onLight, startLight, turn, whenLive } from './light.js'
import { FLIGHTS, itinerary, offLine } from './map.js'
import { SAY, esc, clock, coming, icon, kindly, live, title, words, answer, works, ago, fresh, paint } from './words.js'
import { href, intlLocale, t as tr, tenth } from './lang.js'
import { detour, instead, opening } from './opening.js'
import { reel } from './reel.js'
import { avoidTransient } from './webkit.js'
import { allWritten, ask, atOnce, attend, complete, draft, drawable, goLive, keepAhead, queue } from './shaders.js'

const $ = (s) => document.querySelector(s) ?? document.createElement('div') // a bridge's own page has the stage but not the map's panels
const body = document.body, film = $('#film'), stage = $('#stage'), canvas = $('#view'), q = new URLSearchParams(location.search)
const still = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still')
const NARROW = matchMedia('(max-width: 820px)'), narrow = () => NARROW.matches, MAP = false
const solo = body.dataset.bridge // a page about one bridge: the stage holds its opening shot and never becomes the map
const held = solo || body.classList.contains('mapless'), lean = held && phone
body.classList.toggle('still', still)
const byId = Object.fromEntries(BRIDGES.map((b) => [b.id, b]))
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t
const SPAN = 1700, FADE = [1250, 1600]
const reachOf = (id) => [byId[id].u - SPAN, byId[id].u + SPAN]
let landFor = null, moving = null, knowHero = null
const heroKnown = new Promise((r) => (knowHero = r))
const covers = (id) => !!landFor && Math.abs(byId[id].u - (landFor[0] + landFor[1]) / 2) < 150
const aimEdge = (id) => { const q = pose(byId[id].u, 0, {}); edgeAt.value.set(q.x, q.z, FADE[0], FADE[1]) }

// ---------------------------------------------------------------- light
const LOOK = {
  day: { key: '#fff3e3', power: 7.7, sun: [66, 24], wide: [-0.3, 0.6, -0.78], sky: '#8fb4e6', earth: '#b4bcc4', fill: 0.45, ambient: 0.34, air: [0.18, 0.245, 0.34], expose: 0.94, sat: 1.2, firm: 0.7, night: 0, gold: 0, bloom: 0.16, breeze: 0.075 },
  golden: { key: '#ffbb7d', power: 10, sun: [7, 5.4], wide: [-0.5, 0.36, -0.8], sky: '#7f9fe0', earth: '#70707f', fill: 0.78, ambient: 0.4, air: winter ? [0.13, 0.185, 0.32] : [0.24, 0.225, 0.15], expose: 1.16, sat: 1.1, firm: 0.46, night: 0.16, gold: 1, bloom: 0.26, breeze: 0.06 },
  night: { key: '#aebfdc', power: 1.15, sun: [52, 30], wide: [-0.55, 0.55, -0.62], sky: '#6f88ab', earth: '#2c3744', fill: 0.46, ambient: 0.34, air: [0.0062, 0.0092, 0.0142], expose: 1.34, sat: 1.06, firm: 0.34, night: 1, gold: 0, bloom: 0.5, breeze: 0.05 },
}

// ---------------------------------------------------------------- renderer
const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false // worked out once a frame, below, and not again for the shadow and the mirror
const camera = new THREE.PerspectiveCamera(25, 1, 8, 24000)
let renderer, ok = false, failed = false
const key = new THREE.DirectionalLight('#fff', 3), hemi = new THREE.HemisphereLight('#fff', '#fff', 1), keyDir = new THREE.Vector3(), keyNear = new THREE.Vector3(), keyWide = new THREE.Vector3()
key.castShadow = true; key.shadow.mapSize.setScalar(phone ? 1536 : 3072); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.5; key.shadow.radius = 2.2
scene.add(key, key.target, hemi)
camera.layers.enable(1); camera.layers.enable(5); key.shadow.camera.layers.mask = 0b1011 /* layer 3 is lighter stand-ins that exist only to throw shadows */
key.shadow.autoUpdate = false // asked for below, never by the renderer: the mirror would draw it a second time
const skies = {}, orb = new THREE.SphereGeometry(50, 32, 20), tints = new THREE.Float32BufferAttribute(new Float32Array(orb.attributes.position.count * 3), 3), orbScene = new THREE.Scene()
orb.setAttribute('color', tints); orbScene.add(new THREE.Mesh(orb, new THREE.MeshBasicNodeMaterial({ lights: false, vertexColors: true, side: THREE.BackSide })))
function makeSky(name, top, horizon, ground, glow) {
  const c = new Float32Array(tints.array.length), p = orb.attributes.position, v = new THREE.Vector3(), w = new THREE.Vector3(0.1, Math.sin((LOOK[name].sun[1] * Math.PI) / 180), 0.9).normalize()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(50)
    new THREE.Color(horizon).lerp(new THREE.Color(v.y > 0 ? top : ground), Math.min(1, Math.abs(v.y) * 1.6)).lerp(new THREE.Color(glow), Math.max(0, v.dot(w)) ** 6 * 0.85).toArray(c, i * 3)
  }
  skies[name] = c
}
/** Steel and glass reflect a picture of the sky. Each light has one, painted once. While the light changes, one picture gives way to the other inside the materials, so nothing has to be repainted or rebuilt. */
const pictures = {}, share = shared(0); let painter = null, skyA = null, skyB = null
const picture = (name) => (pictures[name] ??= (() => { painter ??= new THREE.PMREMGenerator(renderer); tints.array.set(skies[name]); tints.needsUpdate = true; const mrt = renderer.getMRT(); renderer.setMRT(null); try { return atOnce(() => painter.fromScene(orbScene, 0.02, 0.1, 100).texture) } finally { renderer.setMRT(mrt) } })())
const sketchSky = () => draft(() => {
  painter ??= new THREE.PMREMGenerator(renderer)
  const mrt = renderer.getMRT(), tools = renderer.backend.textureUtils, shrink = tools?.generateMipmaps
  renderer.setMRT(null); if (shrink) tools.generateMipmaps = () => {}
  try { painter.fromScene(orbScene, 0.02, 0.1, 100).dispose() } finally { if (shrink) tools.generateMipmaps = shrink; renderer.setMRT(mrt) }
})
async function shrinkers() {
  const { device, textureUtils } = renderer.backend, from = textureUtils?._getPassUtils?.(), made = from?.transferPipelines, module = from?.mipmapShaderModule
  if (!device || !made || !module) return
  await Promise.allSettled(['rgba8unorm', 'rgba16float'].map(async (format) => {
    const key = `${format}-2d-array`
    if (made[key]) return
    const pipeline = await device.createRenderPipelineAsync({ label: `mipmap-${key}`, vertex: { module }, fragment: { module, entryPoint: 'main_2d_array', targets: [{ format }] }, layout: 'auto' })
    made[key] ??= pipeline
  }))
}
const hours = ['day', 'golden', 'night']
let hour = 0, moon = false
function paintSky(value) {
  hour = value
  const i = Math.floor(hour), t = hour - i, a = picture(hours[i]), b = t ? picture(hours[i + 1]) : a
  if (!skyA) { skyA = pmremTexture(a); skyB = pmremTexture(b); scene.environmentNode = Fn(() => { const sky = skyA.toVar(); If(share.greaterThan(0), () => { sky.assign(mix(sky, skyB, share)) }); return sky })() }
  if (skyA.value !== a) skyA.value = a
  if (skyB.value !== b) skyB.value = b
  share.value = t
}
let land, water, sky, bridges, fleet, gulls, smoke, sample
const sunX = uniform(new THREE.Vector3()).setGroup(renderGroup), sunY = uniform(new THREE.Vector3()).setGroup(renderGroup), sunMid = uniform(new THREE.Vector3()).setGroup(renderGroup)
/** How much of the sun reaches a point. Close by, a map of everything that stands in its way. The Skyway is two kilometres long and far too big for that map, so its shadow is worked out: does a line from here to the sun pass through the deck, or through one of its piers? */
let sunShadow = null
function shaded() {
  const near = (sunShadow = shadow(key))
  return Fn(() => {
    const p = positionWorld, d = p.sub(sunMid), rim = max(abs(dot(d, sunX)), abs(dot(d, sunY))), map = mix(near, float(1), smoothstep(0.86, 0.985, rim)).toVar()
    const out = skywayAt.w.mul(cut.lessThan(0.02).select(1, 0)).toVar()
    If(out.greaterThan(0.5), () => {
      const up = sunDir.y.max(0.03), q = p.sub(skywayAt.xyz).toVar(), along = vec3(skywayWay.x, 0, skywayWay.y), over = vec3(skywayWay.y.negate(), 0, skywayWay.x), a0 = dot(q, along).toVar(), c0 = dot(q, over).toVar(), a1 = dot(sunDir, along).toVar(), c1 = dot(sunDir, over).toVar()
      const climb = float(36.4).sub(q.y).toVar(), t = climb.div(up).toVar(), c = c0.add(c1.mul(t)), soft_ = t.mul(0.0047).add(0.25), ends = smoothstep(842, 834, abs(a0.add(a1.mul(t))))
      let dark = smoothstep(soft_, soft_.negate(), abs(c).sub(15)).mul(ends).mul(climb.greaterThan(0.5).select(1, 0))
      for (const row of [-9.9, 9.9]) { // two rows of piers, eighty metres apart
        const s = float(row).sub(c0).div(abs(c1).max(0.02).mul(sign(c1))).toVar(), a = a0.add(a1.mul(s)), h = q.y.add(up.mul(s)), half = abs(a1.div(abs(c1).max(0.02))).mul(2.6).min(60).add(1.95), off_ = abs(fract(a.div(80)).sub(0.5)).mul(80), blur = s.max(0).mul(0.0047).add(0.2)
        dark = max(dark, smoothstep(blur, blur.negate(), off_.sub(half)).mul(s.greaterThan(0).and(h.lessThan(33)).and(q.y.lessThan(30)).select(1, 0)).mul(smoothstep(842, 834, abs(a))))
      }
      out.assign(dark)
    })
    return map.mul(out.oneMinus())
  })()
}
let pipeline, halo, scenePass, rays = null, inked = null, noise = null
const TAPS = 11
function oneBlur(around, radius) {
  const sigma = radius / 3, c = Array.from({ length: radius }, (_, i) => (0.39894 * Math.exp((-0.5 * i * i) / (sigma * sigma))) / sigma), far = [], much = []
  for (let i = 1; i < radius; i += 2) { const a = c[i], b = i + 1 < radius ? c[i + 1] : 0, w = a + b; far.push((i * a + (i + 1) * b) / w); much.push(w) }
  const n = far.length; while (far.length < TAPS) { far.push(0); much.push(0) }
  const from = texture(null), at = uniformArray(far, 'float'), by = uniformArray(much, 'float'), count = uniform(n, 'int'), mid = uniform(c[0]), invSize = uniform(new THREE.Vector2()), direction = uniform(new THREE.Vector2(0.5, 0.5)), here = uv()
  const m = new THREE.NodeMaterial(); m.contextNode = around; m.name = 'Bloom_separable'
  m.fragmentNode = Fn(() => {
    const sum = from.sample(here).rgb.mul(mid).toVar()
    Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }) => { const w = by.element(i), off = direction.mul(invSize).mul(at.element(i)); sum.addAssign(from.sample(here.add(off)).rgb.add(from.sample(here.sub(off)).rgb).mul(w)) })
    return vec4(sum, 1)
  })()
  m.needsUpdate = true
  return Object.assign(m, { colorTexture: from, direction, invSize })
}
const replayLook = uniform(0), sat = uniform(1.18), day_ = night.oneMinus().mul(golden.oneMinus()), firm = uniform(0.5), dust = uniform(0.022) // the last is film grain
async function build(shrunk) {
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor('#000', 0)
  makeSky('day', '#9fc0dc', '#f3f5f5', '#c9c6bd', '#ffffff'); makeSky('golden', '#8c9cc2', '#ffd9ac', '#b79c84', '#fff0d0'); makeSky('night', '#111f2e', '#31475c', '#0c151d', '#5f7f9f')

  screen_(); inked = shrunk.then(() => draft(() => { const { mask } = camera.layers; camera.layers.mask = 0; try { paintAir(renderer, camera); renderer.setRenderTarget(null); renderer.setMRT(null); pipeline.render() } finally { camera.layers.mask = mask } }))
  noise = Promise.all([prepareKit(), prepareWaves()]).catch(() => {})
  if (!lean) { for (const name of FIRST) model(`props/${name}`); if (!q.has('fine')) fetchForest(phone, !winter) }
  await breathe(); await heroKnown
  if (!lean) fetchSpan(byId[hero].model)
  for (let id = null; id !== hero;) { id = hero; land?.dispose(); land = await buildLand(scene, { light: phone, breathe, window: reachOf(id) }); landFor = reachOf(id); aimEdge(id) }
  await breathe(); water = buildWater(scene, { reflections: !phone || q.has('mirror') }); await breathe()
  sky = buildSky(scene, !winter); bridges = buildBridges(scene, { far: lean ? 2700 : SPAN + 300 }); bridges.limit(landFor); await breathe(); fleet = buildShips(scene, { near: lean ? 1500 : SPAN }); gulls = buildGulls(scene); smoke = buildSmoke(scene); sample = buildSample(scene, { bridges, fleet, water, land }); await breathe()
  key.shadow.shadowNode = shaded()
  water.lit([key, hemi, floods(2)], bridges.rig.slice(0, 2)); litBy(lights([key, hemi])); cold.value = winter ? 1 : 0
  water.watch(camera, renderer, scenePass.getMRT()); water.mirror(false)
}
function screen_() {
  const sp = (scenePass = pass(scene, camera, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }))
  sp.setMRT(mrt({ output, emissive: vec4(emissive.mul(0.2), softness()) })) // beside the picture: its lamps, and how far out of focus each point is
  sp.renderTarget.storeMultisampledColorBuffer = sp.renderTarget.storeMultisampledDepthBuffer = false // four samples a pixel are only needed until they are averaged. Keeping them moved 15 GB of memory a second.
  const notes = sp.getTexture('emissive'); notes.type = THREE.UnsignedByteType; notes.generateMipmaps = false; notes.minFilter = THREE.LinearFilter // a fifth of full brightness fits in eight bits
  const seen = q.has('nolens') ? sp.getTextureNode('output') : develop(sp.getTextureNode('output'), sp.getTextureNode('emissive')).toVar(), glow = bloom(sp.getTextureNode('emissive'), 0.3, 0.55, 0.21).setResolutionScale(0.25) // only true lamps are bright enough to glow
  halo = glow; glow._getSeparableBlurMaterial = oneBlur
  // lamps are caught from sixteen dots each, not one, so a small bright lamp never flickers as the camera moves. By day there is almost nothing to glow, so every other picture is plenty.
  glow.highPassFn = ({ input, threshold, smoothWidth }) => vec4([[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => { const c = input.sample(uv().add(lens.pixel.mul(vec2(x, y)))).level(0).rgb.toVar(); return c.mul(smoothstep(threshold, threshold.add(smoothWidth), dot(c, vec3(0.2126, 0.7152, 0.0722)))) }).reduce((a, b) => a.add(b)).mul(0.25), 1)
  const glowNow = glow.updateBefore.bind(glow); let lit_ = false; glow.updateBefore = (f) => { rays?.cast(renderer, camera, SW * ratio, SH * ratio); if (lit_ && shade.due && night.value < 0.05) return; lit_ = true; glowNow(f) }
  const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931)).add(time.mul(60).floor().mul(7))).sub(0.5).mul(dust)
  pipeline = new THREE.RenderPipeline(renderer)
  pipeline.outputColorTransform = false
  // film response first, then the grade: firmer contrast, cool shadows, warm highlights
  rays = beams(notes); const shafts = rays.light
  const lamps = glow.mul(5), film_ = renderOutput(vec4(seen.rgb.add(lamps.rgb).add(shafts), max(seen.a, max(lamps.r, max(lamps.g, lamps.b))))), luma = dot(film_.rgb, vec3(0.2126, 0.7152, 0.0722))
  let c = mix(vec3(luma), film_.rgb, sat)
  c = mix(c, c.mul(c).mul(vec3(3).sub(c.mul(2))), firm)
  c = c.mul(mix(vec3(0.965, 0.995, 1.05), mix(vec3(1.022, 1.004, 0.975), vec3(0.995, 1, 1.008), day_), smoothstep(0.15, 0.85, luma))) // warm highlights, except under a high sun, when snow is simply white
  const l2 = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, mix(vec3(l2), c, 0.55).mul(vec3(0.94, 0.985, 1.07)), replayLook) // a replay looks like one: cooler, and two thirds of the colour
  pipeline.outputNode = vec4(c.mul(float(1).add(grain)), film_.a)
}
/** A light, taken apart so that two of them can be mixed. */
const COLOURS = ['key', 'sky', 'earth'], NUMBERS = ['fill', 'ambient', 'expose', 'sat', 'firm', 'night', 'gold', 'bloom', 'breeze'], PLAIN = [...NUMBERS, 'right', 'high', 'power']
const tone = (L) => ({ key: new THREE.Color(L.key), sky: new THREE.Color(L.sky), earth: new THREE.Color(L.earth), air: new THREE.Color().setRGB(...L.air), wide: new THREE.Vector3(...L.wide).normalize(), right: L.sun[0], high: L.sun[1], ...Object.fromEntries([...NUMBERS, 'power'].map((k) => [k, L[k]])) })
const lit = tone(LOOK.day), keepTone = () => ({ ...lit, ...Object.fromEntries([...COLOURS, 'air', 'wide'].map((k) => [k, lit[k].clone()])) })
let lightIs = 'day', dusk = null; const earthly = new THREE.Color()
function wear() {
  night.value = lit.night; golden.value = lit.gold; breeze.value = lit.breeze; key.color.copy(lit.key); key.intensity = lit.power; keyWide.copy(lit.wide)
  hemi.color.copy(lit.sky); hemi.groundColor.copy(lit.earth); hemi.intensity = lit.fill; scene.environmentIntensity = lit.ambient; renderer.toneMappingExposure = lit.expose
  sat.value = lit.sat; firm.value = lit.firm; air.value.copy(lit.air); sunTone.value.copy(lit.key).multiplyScalar(lit.power / Math.PI); skyTone.value.copy(lit.sky).multiplyScalar(0.68).add(earthly.copy(lit.earth).multiplyScalar(0.32)).multiplyScalar(lit.fill / Math.PI).add(lit.air); if (halo) halo.strength.value = lit.bloom
}
/** Straight to a light, with nothing in between. */
function applyLight() {
  const name = body.dataset.light, L = tone(LOOK[name]); lightIs = name; dusk = null
  for (const k of [...COLOURS, 'air', 'wide']) lit[k].copy(L[k])
  for (const k of PLAIN) lit[k] = L[k]
  moon = name === 'night'; key.shadow.radius = moon ? 4.2 : 2.2; paintSky(hours.indexOf(name)); wear()
}
/** Or through it, the way it really happens: the sun goes down before the moon comes up, and day reaches night by way of sunset. */
function relight(name) {
  if (name === lightIs && !dusk) return
  const far = (hour < 1 && name === 'night') || (hour > 1 && name === 'day')
  leg(far ? 'golden' : name, far ? name : null, far ? 0.6 : 1) // about a second in all: a change of light is asked for, not waited for
}
function leg(to, then, len) {
  const dark = (body.dataset.light === 'night') !== (to === 'night')
  dusk = { a: keepTone(), hour, moon, to, then, len, t: 0, turn: dark ? 0.44 : 0 }
}
function duskTick(dt) {
  if (!dusk) return
  const d = dusk, a = d.a, b = tone(LOOK[d.to]), t = (d.t = Math.min(1, d.t + dt / d.len)), e = t * t * (3 - 2 * t)
  for (const k of ['sky', 'earth', 'air']) lit[k].lerpColors(a[k], b[k], e)
  for (const k of NUMBERS) lit[k] = lerp(a[k], b[k], e)
  if (d.moon !== (d.to === 'night')) { // sun and moon change over while neither is shining
    const first = e < 0.5, s = first ? a : b, k = first ? 1 - e * 2 : e * 2 - 1
    moon = first ? d.moon : !d.moon
    lit.key.copy(s.key); lit.power = s.power * k ** 1.4; lit.right = s.right; lit.high = moon ? s.high : s.high * (0.2 + 0.8 * k); lit.wide.copy(s.wide); key.shadow.radius = moon ? 4.2 : 2.2
  } else { lit.key.lerpColors(a.key, b.key, e); for (const k of ['power', 'right', 'high']) lit[k] = lerp(a[k], b[k], e); lit.wide.lerpVectors(a.wide, b.wide, e).normalize() }
  if (d.turn !== null && t >= d.turn) { turn(d.to, d.turn > 0); d.turn = null }
  paintSky(lerp(d.hour, hours.indexOf(d.to), e))
  wear()
  if (t < 1) return
  lightIs = d.to
  if (d.then) leg(d.then, null, 0.7); else dusk = null
}

// ---------------------------------------------------------------- the camera: one shot, from the tower's foot to both lakes
let SW = 1, SH = 1, filmH = 1, sy = 0 // the stage, the film and how far down the page is, noted when they change and never asked for while drawing: that would make the browser lay the whole page out again
addEventListener('scroll', () => { sy = scrollY }, { passive: true })
function measure() { sy = scrollY; SW = stage.clientWidth || innerWidth; SH = stage.clientHeight || innerHeight; filmH = film.offsetHeight || 1 }
const roll = reel({ film, stage, phone, solo: held, changed: measure })
measure()
const D = Math.PI / 180, ANGLE = 25, KEYS = ['u', 'x', 'y', 'az', 'el', 'sx', 'sy', 'dist', 'ox', 'oy', 'oz']
const start = { u: 0, x: 0, y: 12, dist: 420, az: 219, el: 24, sx: 0.2, sy: 0 }
const cam = { ...start, ox: 0, oy: 0, oz: 0 }
let hero = 'SCT_GlendaleAve', focus = null, follow = null, place_ = null, exploring = false, flight = null, target = { ...start }
const free = { az: 0, el: 0 }, pointer = { x: 0, y: 0 }, leaning = { x: 0, y: 0, t: 0, free: 0 }
const tall = { lift: 55, bascule: 17, double: 26 }
/** Frame the whole block in whatever space the panels leave free, on any screen. */
const probe = new THREE.PerspectiveCamera(25, 1, 10, 90000), fits = new Map()
function whole() {
  const W = SW, H = SH, n = narrow(), key_ = `${W}x${H}`
  if (fits.has(key_)) return { ...fits.get(key_) }
  const top_ = Math.min(150, H * 0.25), room = n ? [64, top_, W - 64, Math.max(H * 0.57 - 76, top_ + Math.max(120, H * 0.25))] : [clamp(W * 0.042, 18, 64) + 306, 104, W - 46, H - 84], shot = { u: U_END / 2, x: 0, y: 0, dist: 12000, az: n ? 207 : 231, el: n ? 40 : 27, sx: 0, sy: 0 } // on a phone it runs corner to corner, so it can be drawn twice the size
  const c = pose(shot.u, 0, {}), up = 3.5, y = (TOP / 2) * up, az = shot.az * D, el = shot.el * D, pts = [], v = new THREE.Vector3(), w = FULL + EDGE + OUT * 3.9
  for (let i = 0; i <= 12; i++) for (const s of [-1, 1]) { const u = -LAKE + ((U_END + 2 * LAKE) * i) / 12, q = pose(u, s * w, {}); pts.push([q.x, groundY(clamp(u, 0, U_END), 600) * up + 30, q.z], [q.x, -56 * up, q.z]) }
  probe.aspect = W / H; probe.updateProjectionMatrix()
  for (let k = 0; k < 8; k++) {
    c.h = headOf(shot.u, shot.dist); probe.position.set(c.x + Math.sin(c.h + az) * Math.cos(el) * shot.dist, y + Math.sin(el) * shot.dist, c.z + Math.cos(c.h + az) * Math.cos(el) * shot.dist); probe.lookAt(c.x, y, c.z); probe.updateMatrixWorld()
    const b = [1e9, 1e9, -1e9, -1e9]
    for (const q of pts) { v.set(...q).project(probe); const x = (v.x * 0.5 + 0.5) * W, yy = (0.5 - v.y * 0.5) * H; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], yy); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], yy) }
    shot.sx = ((room[0] + room[2]) / 2 - (b[0] + b[2]) / 2) / W; shot.sy = ((room[1] + room[3]) / 2 - (b[1] + b[3]) / 2) / H
    shot.dist *= Math.max((b[2] - b[0]) / (room[2] - room[0]), (b[3] - b[1]) / (room[3] - room[1]))
  }
  fits.set(key_, shot)
  return { ...shot }
}
const gutter = () => clamp(SW * 0.042, 18, 64)
/** The space the panels leave free. `open` is for the tour, which has no card. */
const room = (open, tall_ = 0) => (narrow() ? [24, Math.min(112, SH * 0.2), SW - 24, Math.max(SH - (open ? 150 : 300 + tall_), Math.min(112, SH * 0.2) + Math.max(120, SH * 0.25))] : [gutter() + 306, 96, SW - (open ? 46 : gutter() + 350), SH - 112])
function fitTo(shot, pts, least, most, open, tall_) {
  const c = pose(shot.u, shot.x, {}), y = (waterY(shot.u) + bankY(shot.u)) / 2 + shot.y, az = shot.az * D, el = shot.el * D, v = new THREE.Vector3(), [l, t, r, d] = room(open, tall_)
  probe.aspect = SW / SH; probe.updateProjectionMatrix()
  for (let k = 0; k < 7; k++) {
    c.h = headOf(shot.u, shot.dist); probe.position.set(c.x + Math.sin(c.h + az) * Math.cos(el) * shot.dist, y + Math.sin(el) * shot.dist, c.z + Math.cos(c.h + az) * Math.cos(el) * shot.dist); probe.lookAt(c.x, y, c.z); probe.updateMatrixWorld()
    const b = [1e9, 1e9, -1e9, -1e9]
    for (const q of pts) { v.set(...q).project(probe); const x = (v.x * 0.5 + 0.5) * SW, yy = (0.5 - v.y * 0.5) * SH; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], yy); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], yy) }
    shot.sx = ((l + r) / 2 - (b[0] + b[2]) / 2) / SW; shot.sy = ((t + d) / 2 - (b[1] + b[3]) / 2) / SH
    shot.dist = clamp(shot.dist * Math.max((b[2] - b[0]) / (r - l), (b[3] - b[1]) / (d - t)), least, most)
  }
  return shot
}
const hullPoints = (s) => { const r = s.L * 0.5, g = s.group.position, sh = Math.sin(s.h), ch = Math.cos(s.h), w = waterY(s.u); return [[g.x - sh * r, w, g.z - ch * r], [g.x + sh * r, w, g.z + ch * r], [g.x - sh * r * 0.8, w + s.top, g.z - ch * r * 0.8], [g.x + sh * r * 0.8, w + s.top, g.z + ch * r * 0.8]] }
function bridgeShot(b, open) {
  const shut = live(b.id)?.status === 'closed', H = b.span / 2 + (b.kind === 'lift' ? 14 : 26), low = bankY(b.u) - 5, high = low + { lift: 72, bascule: shut ? 52 : 30, double: shut ? 44 : 26 }[b.kind], p1 = pose(b.u, -H, {}), p2 = pose(b.u, H, {})
  const pts = bridgePoints(b), ship = causes(live(b.id)).map((v) => fleet.ships.get(v.mmsi)).find((s) => s && Math.abs(s.u - b.u) < 300 && stray(s, b) < 560)
  if (ship) pts.push(...hullPoints(ship)) // the ship that is holding up the road belongs in the picture
  return fitTo({ u: b.u + (ship ? (ship.u - b.u) * 0.35 : 0), x: 0, y: (high - low) * 0.3, dist: 420, az: 206, el: narrow() ? 14 : 11, sx: 0, sy: 0 }, pts, narrow() ? 420 : 300, narrow() ? 1100 : 760, open, instead(b, live(b.id)) ? 72 : 0)
}
const shipShot = (s, open) => fitTo({ u: s.u, x: 0, y: s.top * 0.3, dist: 400, az: 206, el: 20, sx: 0, sy: 0 }, hullPoints(s), narrow() ? 150 : 110, 620, open)
const lockShot = (f, open) => fitTo({ u: f.u, x: 0, y: 8, dist: 700, az: 214, el: 21, sx: 0, sy: 0 }, [f.from, f.to].flatMap((u) => [-34, 34].map((l) => { const q = pose(u, l, {}); return [q.x, bankY(u), q.z] })), 320, 1250, open)
/** Where the opening picture may put its bridge: beside the words on a wide screen, between the card and the button on a phone. Read once a second at most, never while drawing. */
function heroRoom() {
  if (!solo && narrow()) { const c = $('.now'), top = $('.bar').offsetHeight + 16, foot = c.offsetTop + c.offsetHeight; return [[14, top, SW - 14, Math.max(top + 120, Math.min(c.offsetTop, foot - 238) - 16)]] }
  const o = stage.getBoundingClientRect(), box = (sel) => { const e = $(sel), r = e && e.offsetWidth ? e.getBoundingClientRect() : null; return r && { l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top } }
  if (narrow()) { const a = box('#answer'), m = box('.more .line'), top = (a?.b ?? SH * 0.45) + 44; return [[14, top, SW - 14, Math.max(top + 120, (m?.t ?? SH - 70) - 12)]] }
  const h = box('.say h1'), a = box('#answer'), right = SW - Math.max(44, SW * 0.05), floor = SH * 0.84, left = Math.min(SW * 0.58, Math.max(h?.r ?? 0, a?.r ?? 0, solo ? 0 : Math.min(SW * 0.43, 787) - 52) + 52), out = [[left, 92, right, floor]]
  if (a && h && a.r + 40 < left && h.b + 28 < floor - 160) out.push([a.r + 40, h.b + 28, right, floor]) // a low bridge may also use the space beside the card, below the headline
  return out
}
/** How much room each kind of bridge takes, measured from the models: along the canal, across it from the middle, and up from the bank with the deck down and fully up. */
const EXTENT = { lift: { along: [-9, 9], across: (b) => b.span / 2 + 15, down: 63, up: 63 }, bascule: { along: [-19, 10], across: () => 41, down: 17, up: 46 }, double: { along: [-12, 8], across: (b) => b.span / 2 + 9, down: 10, up: 39 } }
/** What a bridge takes up in the picture, in the state it is in or heading for. */
function bridgePoints(b) {
  const st = live(b.id)?.status, f = bridges?.list.find((x) => x.id === b.id)?.f ?? 0, up = ['closed', 'closing', 'closingSoon', 'opening'].includes(st) || f > 0.05, e = EXTENT[b.kind], half = e.across(b), low = waterY(b.u) - 1, high = bankY(b.u) + (up ? e.up : e.down), pts = []
  for (const a of e.along) for (const l of [-half, half]) { const q = pose(b.u + a, l, {}); pts.push([q.x, low, q.z], [q.x, high, q.z]) }
  return pts
}
/** The heading a camera at this distance orbits by: the canal's own close up, its smooth course from far off. */
const headOf = (u, dist) => headAt(u, clamp(dist * 0.15, 0, 450))
const aimProbe = (shot) => { const c = pose(shot.u, shot.x, {}); c.h = headOf(shot.u, shot.dist); const y = (waterY(shot.u) + bankY(shot.u)) / 2 + shot.y, az = shot.az * D, el = shot.el * D; probe.position.set(c.x + Math.sin(c.h + az) * Math.cos(el) * shot.dist, y + Math.sin(el) * shot.dist, c.z + Math.cos(c.h + az) * Math.cos(el) * shot.dist); probe.lookAt(c.x, y, c.z); probe.updateMatrixWorld() }
const PV = new THREE.Vector3(), onProbe = (pts) => { const b = [1e9, 1e9, -1e9, -1e9]; for (const q of pts) { PV.set(...q).project(probe); const x = (PV.x * 0.5 + 0.5) * SW, y = (0.5 - PV.y * 0.5) * SH; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y) } return b }
/** Fit points into a box on the screen, standing on its floor rather than floating in its middle. */
function fitIn(shot, pts, [l, t, r, d], least, most) {
  probe.aspect = SW / SH; probe.fov = ANGLE; probe.updateProjectionMatrix()
  for (let k = 0; k < 7; k++) { aimProbe(shot); const b = onProbe(pts); shot.dist = clamp(shot.dist * Math.max((b[2] - b[0]) / (r - l), (b[3] - b[1]) / (d - t)), least, most) }
  aimProbe(shot); const b = onProbe(pts); shot.sx = ((l + r) / 2 - (b[0] + b[2]) / 2) / SW; shot.sy = (narrow() ? (t + d) / 2 - (b[1] + b[3]) / 2 + (solo ? 0 : (r - l) * 0.16 * Math.max(0, 1 - (b[3] - b[1]) / ((r - l) * 0.6))) : d - b[3]) / SH
  return shot
}
/** How much of the bridge a ship hides from this camera: the share of its outline behind hulls that are nearer than it is. */
function hiddenBy(shot, pts, ships) {
  aimProbe(shot); const b = onProbe(pts), area = Math.max(1, (b[2] - b[0]) * (b[3] - b[1])), far = probe.position.distanceTo(PV.set((pts[0][0] + pts.at(-1)[0]) / 2, pts[0][1], (pts[0][2] + pts.at(-1)[2]) / 2))
  let hid = 0
  for (const s of ships) {
    if (probe.position.distanceTo(s.group.position) > far) continue
    const h = onProbe(hullPoints(s)); hid += Math.max(0, Math.min(b[2], h[2]) - Math.max(b[0], h[0])) * Math.max(0, Math.min(b[3], h[3]) - Math.max(b[1], h[1])) / area
  }
  return Math.min(1, hid)
}
/** The opening picture: low over the water, the whole bridge in the room the words leave. `far` stands on the other side of it. If a ship is in the way the camera rises, but not so far that the sky behind the headline is lost. */
/** A raised bascule seen with its leaf at the outer end of the picture, away from the words: worth avoiding when there is a choice of side. */
function outward(b, shot) {
  const st = live(b.id)?.status, up = ['closed', 'closing', 'closingSoon', 'opening'].includes(st) || (bridges?.list.find((x) => x.id === b.id)?.f ?? 0) > 0.05
  if (b.kind !== 'bascule' || !up || narrow()) return 0
  const low = waterY(b.u) - 1, high = bankY(b.u) + EXTENT.bascule.up, leaf = [16, 29].flatMap((lat) => { const q = pose(b.u, lat, {}); return [[q.x, low, q.z], [q.x, high, q.z]] })
  aimProbe(shot); const all = onProbe(bridgePoints(b)), tall = onProbe(leaf)
  return (tall[0] + tall[2]) / 2 > (all[0] + all[2]) / 2 ? 0.3 : 0
}
/** A raised bascule's leaf stands at one end. Centring the whole bridge pushes it to the edge, so it is drawn a little smaller and slid until the leaf is nearer the middle. */
function leafToMiddle(shot, b, room) {
  const st = live(b.id)?.status, up = ['closed', 'closing', 'closingSoon', 'opening'].includes(st) || (bridges?.list.find((x) => x.id === b.id)?.f ?? 0) > 0.05
  if (b.kind !== 'bascule' || !up || narrow()) return shot // a phone has nothing beside the bridge to keep clear of
  const [l, , r] = room, low = waterY(b.u) - 1, high = bankY(b.u) + EXTENT.bascule.up, leaf = [16, 29].flatMap((lat) => { const q = pose(b.u, lat, {}); return [[q.x, low, q.z], [q.x, high, q.z]] })
  shot.dist *= 1.3; aimProbe(shot); const all = onProbe(bridgePoints(b)), tall = onProbe(leaf), want = (l + r) / 2 - (tall[0] + tall[2]) / 2, slack = [l - all[0], r - all[2]]
  shot.sx = clamp(want, Math.min(...slack), Math.max(...slack)) / SW
  return shot
}
const heroTurn = (b) => { const look = b.look?.[0] ?? 0; return !solo && narrow() ? (look < -90 ? -184 : -4) : look }
function heroShot(b, far) {
  const turn = heroTurn(b), tilt = b.look?.[1] ?? 0, pts = bridgePoints(b), box = heroRoom(), ships = fleet ? trulyBy(b).filter((s) => s.L > 60 && s.group.visible) : []
  let best = null
  for (const el of [2.4 + tilt, 6, 9, 12]) {
    const shot = box.map((room) => leafToMiddle(fitIn({ u: b.u, x: 0, y: 2, dist: 300, az: 190 + turn + (far ? 180 : 0), el, sx: 0, sy: 0 }, pts, room, 120, 900), b, room)).sort((x, y) => x.dist - y.dist)[0], hidden = hiddenBy(shot, pts, ships) // whichever room lets it be drawn largest
    if (!best || hidden < best.hidden - 0.04) best = { shot, hidden }
    if (hidden < 0.12) break
  }
  return best
}
const heroCam = { id: null, now: null, goal: null, v: {}, snap: true, far: false, since: -1e9, want: 0, above: [] }
/** Which side to stand: the one each bridge was composed from, unless a ship is in the way there and not on the other side. */
function heroSide(b, settled_) {
  const here = heroShot(b, heroCam.far), there = heroShot(b, !heroCam.far)
  if (!settled_) { // on arrival only: never swung round while someone is watching
    const cost = (x) => x.hidden + outward(b, x.shot), a = cost(here), c = cost(there)
    if (c < a - 0.1 || (heroCam.far && c <= a + 0.02)) { heroCam.far = !heroCam.far; return there }
    return here
  }
  if (here.hidden > 0.25 && there.hidden < 0.1 && performance.now() - heroCam.since > 60000) { if (++heroCam.want >= 3) { heroCam.want = 0; heroCam.since = performance.now(); heroCam.far = !heroCam.far; return { ...there, turned: true } } } else heroCam.want = 0
  return here
}
/** The first frame of the storyboard. It is one object that eases towards a fresh fit, so a ship coming in or a leaf going up moves the camera the way an operator would, never with a jump. */
function heroFrame(b) {
  const fresh = heroCam.id !== b.id
  if (fresh) { heroCam.far = false; heroCam.since = -1e9; heroCam.want = 0; heroCam.pin = null }
  const goal = (fresh || heroCam.snap ? heroSide(b, false) : heroShot(b, heroCam.far)).shot; heroCam.goal = goal; heroCam.base = 190 + heroTurn(b)
  if (heroCam.id !== b.id || !heroCam.now || heroCam.snap) { heroCam.now = { ...goal }; heroCam.id = b.id; heroCam.v = {} }
  return heroCam.now
}
function heroTick(dt) {
  const n = heroCam.now, g = heroCam.goal; if (!n || !g) return
  if (heroCam.pin) Object.assign(n, heroCam.pin)
  else if (still || heroCam.snap) Object.assign(n, g)
  else {
    for (const k of ['el', 'sx', 'sy', 'y']) [n[k], heroCam.v[k]] = drift(n[k], heroCam.v[k] ?? 0, g[k], 0.75, dt)
    const [ld, vd] = drift(Math.log(n.dist), heroCam.v.dist ?? 0, Math.log(g.dist), 0.75, dt); n.dist = Math.exp(ld); heroCam.v.dist = vd
  }
  for (const [k, by] of heroCam.above) k.wp = Math.min(k.base, pitchOf(n) - by)
}
setInterval(() => {
  if (!ok || document.hidden || heroCam.id !== hero || !byId[hero] || demo.id) return // nothing moves the camera while a sample lift has it
  if (heroCam.snap && lifted && performance.now() - lifted > 1500) heroCam.snap = false
  if (pp > 0.004 || p > 0.0005 || flight) { heroCam.want = 0; if (!flight) heroCam.goal = { ...heroCam.now }; return }
  const wasFar = heroCam.far, pick_ = heroSide(byId[hero], !heroCam.snap); heroCam.goal = pick_.shot
  if (heroCam.snap && wasFar !== heroCam.far) { track = story(byId[hero]); return }
  if (pick_.turned || Math.abs(((((heroCam.now.az - pick_.shot.az + 180) % 360) + 360) % 360) - 180) > 1) { const was = { ...cam }; Object.assign(heroCam.now, pick_.shot, { ox: 0, oy: 0, oz: 0 }); heroCam.v = {}; track = story(byId[hero]); if (!still) { Object.assign(cam, was); fly(heroCam.now, 6); flight.side = true } } // round to the other side, over the top of the bridge
}, 1000)
/** The storyboard: where the camera is at each point of the scroll. */
function story(b) {
  const hero = heroFrame(b), map = whole(), s = narrow() ? 1.5 : 1
  const from = yawOf(hero); let last = yawOf(map); while (last - from > 180) last -= 360; while (last - from < -180) last += 360
  const key = (dist, turn, wp, near) => ({ u: b.u, x: 0, y: hero.y, dist, near, sx: 0, sy: 0, turn, wp }) // `turn`: how much of the one slow turn out to the map is done, the short way round from either side
  const first = key(0, 0.04, -5, 0.92), close = key(0, 0.1, -10.5, 0.84), over = key(Math.max(hero.dist * 1.3, 320 * s), 0.18, -19.5), end = key(1150 * s, 0.34, -24.5), ladder = [first, close, over]
  end.sx = hero.sx; end.sy = hero.sy; end.az = lerp(from, last, end.turn) + 180 - headOf(end.u, end.dist) / D - lensX(end.sx); end.el = lensY(end.sy) - end.wp
  ladder.forEach((k, i) => { k.wp = clamp(k.wp, end.wp + (ladder.length - i) * 0.6, (i ? ladder[i - 1].wp : pitchOf(hero)) - 0.6) })
  for (const [k, by] of (heroCam.above = [[first, 3], [close, 6]])) { k.base = k.wp; k.wp = Math.min(k.wp, pitchOf(hero) - by) }
  return Object.assign([[0, hero], [0.22, first], [0.46, close], [0.68, over], [1, end]], { bridge: b, end: standing(b, end), last })
}
const CUT = [2, 3], MAP_AT = 1
const lensX = (sx) => Math.atan(2 * sx * Math.tan((ANGLE / 2) * D) * (SW / SH)) / D, lensY = (sy) => Math.atan(2 * sy * Math.tan((ANGLE / 2) * D)) / D
const yawOf = (k) => headOf(k.u, k.dist) / D + k.az - 180 + lensX(k.sx), pitchOf = (k) => lensY(k.sy) - k.el
const grow = (dist = cam.dist) => { const t = clamp((Math.log(dist) - Math.log(1400)) / (Math.log(9000) - Math.log(1400)), 0, 1), e = t * t * (3 - 2 * t); return { k: 1 + e * 3.9, rise: 1 + e * 2.5 } }
/** What a shot looks at, before any offset, and how far the land is stretched upwards at that distance. */
function middle(shot, out) {
  const rise = grow(shot.dist).rise, near = ((waterY(shot.u) + bankY(shot.u)) / 2) * rise + shot.y, wide = clamp((shot.dist - 1500) / 3000, 0, 1)
  pose(shot.u, shot.x, out); out.y = lerp(near, (TOP / 2) * rise, wide); out.rise = rise
  return out
}
const M_ = {}, B_ = {}
/** Where a bridge stands in a shot: how far in front of the lens, and how far across and up from its axis for each metre of that. */
function standing(b, shot) {
  const a = headOf(shot.u, shot.dist) + shot.az * D, e = shot.el * D, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e), m = middle(shot, M_), q = pose(b.u, 0, B_)
  const x = q.x - m.x - (shot.ox ?? 0) - sa * ce * shot.dist, y = bankY(b.u) * m.rise - m.y - (shot.oy ?? 0) - se * shot.dist, z = q.z - m.z - (shot.oz ?? 0) - ca * ce * shot.dist
  const deep = -(x * sa * ce + y * se + z * ca * ce)
  return { deep, part: deep / shot.dist, across: (x * ca - z * sa) / deep, up: (y * ce - (x * sa + z * ca) * se) / deep }
}
/** How far the scroll has carried the picture from the opening view to the map: one ease, shared by everything that moves across the screen, so nothing can go one way and then back. */
const carried = (p) => { const t = clamp(p / MAP_AT, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10) }
/** Holds the bridge to its line across the screen, from its place in the opening view to its place on the map, whatever the rest of the camera is doing. */
function hold(p, out) {
  const b = track.bridge, hero = track[0][1], map = track.at(-1)[1], e = carried(p), from = standing(b, hero), to = track.end
  out.sx = lerp(hero.sx, map.sx, e); out.sy = lerp(hero.sy, map.sy, e)
  out.az = out.wy + 180 - headOf(out.u, out.dist) / D - lensX(out.sx); out.el = lensY(out.sy) - out.wp
  const a = headOf(out.u, out.dist) + out.az * D, t = out.el * D, sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(t), ce = Math.cos(t), m = middle(out, M_), q = pose(b.u, 0, B_)
  const deep = out.dist * lerp(from.part, to.part, e), across = lerp(from.across, to.across, e) * deep, up = lerp(from.up, to.up, e) * deep
  out.ox = q.x + sa * ce * deep - ca * across + sa * se * up - sa * ce * out.dist - m.x
  out.oy = bankY(b.u) * m.rise + se * deep - ce * up - se * out.dist - m.y
  out.oz = q.z + ca * ce * deep + sa * across + ca * se * up - ca * ce * out.dist - m.z
  return out
}
let track = story(byId[hero])
const TRACK = ['u', 'x', 'y', 'wy', 'wp', 'sx', 'sy', 'dist']
const keyAt = (j, k) => { const o = track[j][1]; return k === 'dist' ? Math.log(o.near ? track[0][1].dist * o.near : o.dist) : k === 'wy' ? lerp(yawOf(track[0][1]), track.last, o.turn ?? 0) : /* from the opening view as it is now, not as it was when the story was told */ k === 'wp' ? o.wp ?? pitchOf(o) : o[k] }
function slope(j, k) {
  const last = track.length - 1, h = (i) => track[i + 1][0] - track[i][0], d = (i) => (keyAt(i + 1, k) - keyAt(i, k)) / h(i)
  if (j === 0 || j === last) {
    const [i, o] = j === 0 ? [0, 1] : [last - 1, last - 2], e = d(i), f = d(o), m = ((2 * h(i) + h(o)) * e - h(i) * f) / (h(i) + h(o))
    return Math.sign(m) !== Math.sign(e) ? 0 : Math.sign(e) !== Math.sign(f) && Math.abs(m) > 3 * Math.abs(e) ? 3 * e : m
  }
  const a = d(j - 1), c = d(j)
  if (a * c <= 0) return 0
  const w1 = 2 * h(j) + h(j - 1), w2 = h(j) + 2 * h(j - 1)
  return (w1 + w2) / (w1 / a + w2 / c)
}
function along(p, out) {
  let i = 0
  while (i < track.length - 2 && p > track[i + 1][0]) i++
  const h = track[i + 1][0] - track[i][0], t = clamp((p - track[i][0]) / h, 0, 1), t2 = t * t, t3 = t2 * t
  for (const k of TRACK) {
    const v = (2 * t3 - 3 * t2 + 1) * keyAt(i, k) + (t3 - 2 * t2 + t) * h * slope(i, k) + (-2 * t3 + 3 * t2) * keyAt(i + 1, k) + (t3 - t2) * h * slope(i + 1, k)
    out[k] = k === 'dist' ? Math.exp(v) : v
  }
  return hold(p, out)
}
const progress = () => held || !roll.long() ? 0 : clamp(sy / Math.max(1, filmH - innerHeight), 0, 1)
let p = 0, pp = 0
function fly(shot, seconds = 2.6) { // longer for a longer way, whether that is along the canal or down to it
  const from = { ...cam, az: cam.az + free.az, el: clamp(cam.el + free.el, 0.4, 82) }; free.az = free.el = 0
  from.az = shot.az + ((((from.az - shot.az + 180) % 360) + 360) % 360) - 180
  const along_ = Math.abs(shot.u - from.u), down = Math.abs(Math.log(shot.dist / from.dist))
  const round = Math.abs(shot.az - from.az) > 70 ? 1 : 0 // half way round a bridge goes over the top of it, not through the houses beside it
  flight = { from, to: { ...shot }, t: 0, round, len: still ? 0.001 : Math.max(seconds + round * 1.6, 1.5 + down * 0.52) + Math.min(1.5, along_ / 2400) * 0.8, hop: from.dist > 4000 || shot.dist > 4000 ? 0 : Math.min(1.4, along_ / 2400) }
}
const ease = (t) => { const x = clamp(t, 0, 1); return x * x * x * (x * (x * 6 - 15) + 10) }
const block = (own) => { // how far the land has become a block: by distance when someone is steering, by the story when they are scrolling
  const t = own ? clamp((Math.log(cam.dist) - Math.log(1500)) / (Math.log(6400) - Math.log(1500)), 0, 1) : clamp((pp - CUT[0]) / (CUT[1] - CUT[0]), 0, 1)
  return t * t * (3 - 2 * t)
}
let clear = 1, lifted = 0, veiled = false, bearing = 0, settledIn = false, size = { k: 1, rise: 1 }, ratio = 1
/** How finely to draw: every dot a Retina screen has. Only a very large external screen gets fewer, because its whole picture has to stay within what a laptop can do sixty times a second. */
const finest = () => +q.get('dpr') || clamp(Math.sqrt(7.4e6 / (SW * SH)), 1, Math.min(devicePixelRatio < 1.5 && !phone ? 1.5 : devicePixelRatio, 2)) // ordinary screens get extra samples too: thin steel against a bright sky needs them
ratio = finest()
const pace = { gaps: new Float32Array(60), ticks: new Float32Array(60) }
function resetPace() {
  Object.assign(pace, { n: 0, count: 0, previous: 0, stride: 1, beat: 0, screen: 1000 / 60, busy: 0, crawl: 0, slow: 0, smooth: 0, wait: 12000, tried: false, probe: 0, retry: 8000 })
  last = 0; stats.fps = stats.late = 0; stats.reset?.(); body.classList.remove('slow')
}
const PURE = new THREE.Color('#f4f8ff'), spot = {}, want = {}, shade = { due: true, tick: 0 }, EVERY_SHADOW = q.has('fine')
let ppV = 0
function moveCamera(dt, t, at_) {
  if (still || at_) pp = p
  else { // the camera has weight: it gathers speed, trails the scroll, and never lurches however hard the wheel is spun
    const was = pp; [pp, ppV] = drift(pp, ppV, p, 5.2, dt)
    const most = 0.8 * dt; if (Math.abs(pp - was) > most) { pp = was + Math.sign(pp - was) * most; ppV = Math.sign(ppV) * 0.8 }
  }
  if (flight?.side && p > 0.0005) { flight = null; heroCam.now = Object.fromEntries(KEYS.map((k) => [k, cam[k]])); heroCam.v = {}; track = story(byId[hero]); heroCam.goal = { ...heroCam.now } } // scrolled away half way round: the scroll takes over from right here
  const own = demo.twin || focus || follow || place_ || exploring, goal = demo.twin || target
  if (flight) {
    flight.t = Math.min(1, flight.t + (dt * tour.rate) / flight.len)
    const e = ease(flight.t), to = own ? goal : along(still ? (pp > 0.5 ? 1 : 0) : pp, want), into = to.dist < flight.from.dist, side = flight.hop ? e : into ? ease(flight.t / 0.74) : ease((flight.t - 0.26) / 0.74)
    for (const k of KEYS) if (k !== 'dist') cam[k] = lerp(flight.from[k] ?? 0, to[k] ?? 0, k === 'az' || k === 'el' ? e : side)
    cam.wide = lerp(flight.from.wide ?? ANGLE, (own && goal.wide) || ANGLE, e)
    cam.dist = Math.exp(lerp(Math.log(flight.from.dist), Math.log(to.dist), e) + Math.sin(Math.PI * e) * (flight.hop * 0.7 + flight.round * 0.3))
    cam.el += Math.sin(Math.PI * e) * flight.round * 24
    if (flight.t >= 1) flight = null
  } else if (own) { const s = 1 - Math.exp(-dt * 5); for (const k of KEYS) cam[k] += ((goal[k] ?? 0) - cam[k]) * s; cam.wide = goal.wide ?? ANGLE } else { Object.assign(cam, along(still ? (pp > 0.5 ? 1 : 0) : pp, want)); cam.wide = ANGLE }
  if (!KEYS.every((k) => Number.isFinite(cam[k]))) { Object.assign(cam, along(pp, {})); flight = null } // never let one bad number blank the picture
  const c = middle(cam, spot); c.x += cam.ox; c.z += cam.oz
  size = grow(); const now_ = block(own || flight); cut.value = still || !lifted ? now_ : cut.value + (now_ - cut.value) * (1 - Math.exp(-dt * 9)); swell.value = size.k - 1
  if (rise.value !== size.rise || !lifted) { rise.value = size.rise; resend(); for (const g of [land.group, water.group]) { g.scale.y = size.rise; g.updateMatrix() } }
  // how far right of the opening view the sun stands, and how high. It turns with the canal, slowly, so every bridge gets the same good light.
  const ch = headOf(cam.u, cam.dist), way = ch + ((heroCam.base ?? track[0][1].az) - 180) * D; // the sun stays put when the camera goes round to the far side
  bearing += (way - bearing) * (settledIn ? 1 - Math.exp(-dt * 0.9) : 1); settledIn = true
  key.color.copy(lit.key).lerp(PURE, winter ? cut.value * (1 - lit.gold) * (1 - lit.night) * 0.75 : 0) // on the table, by day, snow is white
  key.intensity = lit.power * (1 + cut.value * lit.night * 0.9); hemi.intensity = lit.fill * (1 + cut.value * lit.night * 0.8) // a model on a dark table still needs a lamp over it
  const { right, high } = lit, sa = bearing - right * D; keyNear.set(Math.sin(sa) * Math.cos(high * D), Math.sin(high * D), Math.cos(sa) * Math.cos(high * D))
  keyDir.lerpVectors(keyNear, keyWide, cut.value).normalize(); sunDir.value.copy(keyDir) // the sun swings round to model the block as it appears
  leaning.free += ((exploring ? 0.6 : 0) - leaning.free) * (1 - Math.exp(-dt * 2))
  const sway = (demo.twin ? 0.06 : 1) * (still || !lifted ? 0 : Math.max(1 - carried(pp), leaning.free) * Math.min(1, (performance.now() - lifted) / 4000))
  if (exploring || p < 0.0005) { leaning.t += dt; const follow_ = 1 - Math.exp(-dt * 2.6); leaning.x += (pointer.x - leaning.x) * follow_; leaning.y += (pointer.y - leaning.y) * follow_ } // while the page is scrolling, the scroll alone moves the camera
  const az = (cam.az + free.az + sway * (Math.sin(leaning.t * 0.083) * 1.6 + leaning.x * 1.8)) * D, el = clamp(cam.el + free.el + sway * (Math.sin(leaning.t * 0.067) * 0.45 - leaning.y * 0.9), 0.4, 82) * D, y = c.y + cam.oy
  camera.position.set(c.x + Math.sin(ch + az) * Math.cos(el) * cam.dist, y + Math.sin(el) * cam.dist, c.z + Math.cos(ch + az) * Math.cos(el) * cam.dist) // orbiting by the smoothed heading: steady however far off
  camera.lookAt(c.x, y, c.z)
  const W = SW, H = SH
  camera.setViewOffset(W, H, -cam.sx * W, -cam.sy * H, W, H)
  camera.fov = cam.fov || cam.wide
  camera.near = demo.twin ? 5 : Math.max(2.5, cam.dist * 0.05); /* down at the water, its nearest edge is close */ camera.far = cam.dist * 3 + 9000; camera.updateProjectionMatrix(); camera.updateMatrixWorld()
  sight.value = lerp(2500, 9500, smooth(650, 2600, cam.dist))
  sky(camera); near_.value = narrow() ? Math.max(230, cam.dist * 0.86) : 230; murk.value = clear * (1 - clamp((cam.dist - 500) / 1900, 0, 1) ** 0.7) * (1 - 0.72 * clamp((cam.el + free.el - 7) / 20, 0, 1)) // looking down through it, there is far less of it
  const tight = clamp((165 - cam.dist) / 70, 0, 1) // only right up close does the lens open wide: blur at a distance makes a 225 m ship look like a toy
  lens.focus.value = cam.dist; lens.dead.value = lerp(lerp(0.5, 0.26, tight), 0.13, cut.value); lens.gain.value = lerp(lerp(0.7, 1.3, tight), 2.1, cut.value); lens.most.value = lerp(lerp(2, 6, tight), 4, cut.value) * ratio
  lens.pixel.value.set(1 / (W * ratio), 1 / (H * ratio))
  if (!shade.due) return
  const r = clamp(cam.dist * 0.62, 210, 3600), texel = (2 * r) / key.shadow.mapSize.x
  sunY.value.set(0, 1, 0); sunX.value.crossVectors(sunY.value, keyDir).normalize(); sunY.value.crossVectors(keyDir, sunX.value); for (const v of [sunX, sunY]) v.value.divideScalar(r)
  key.target.position.set(Math.round(c.x / texel) * texel, y, Math.round(c.z / texel) * texel); sunMid.value.copy(key.target.position); key.position.copy(key.target.position).addScaledVector(keyDir, r * 1.9)
  const sc = key.shadow.camera
  if (Math.abs(sc.right - r) > r * 0.02) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 1; sc.far = r * 4.2; sc.updateProjectionMatrix() }
}

// ---------------------------------------------------------------- labels that follow the model
const labels = $('#labels'), tags = new Map(), v3 = new THREE.Vector3(), P_ = {}, Q_ = {}
let hot = null // what is being pointed at, on the map or in a list: a bridge, a ship (s + its number) or a lock
function tag(id, html, cls, click) {
  let t = tags.get(id)
  if (!t) { t = { el: document.createElement('div') }; t.el.className = `tag ${cls}`; t.el.onclick = click; labels.append(t.el); tags.set(id, t); t.el.style.setProperty('--i', byId[id] ? BRIDGES.indexOf(byId[id]) : 0); t.el.onpointerenter = (e) => e.pointerType === 'mouse' && point(id); t.el.onpointerleave = () => hot === id && point(null) }
  if (t.html !== html || t.cls !== cls) { if (t.html !== html) t.el.innerHTML = html; t.el.className = `tag ${cls}${t.on ? ' on' : ''}${t.lead ? ' leader' : ''}${t.bare ? ' bare' : ''}`; t.html = html; t.cls = cls; t.w = null }
  t.live = true
  return t
}
function forgetSizes() { for (const t of tags.values()) t.w = null; boxAt = -Infinity }
document.fonts?.ready.then(forgetSizes)
document.fonts?.addEventListener('loadingdone', forgetSizes)
const onScreen = (x, y, z) => { v3.set(x, y, z).project(camera); return v3.z < 1 ? [(v3.x * 0.5 + 0.5) * SW, (-v3.y * 0.5 + 0.5) * SH] : null }
/** What a ship is doing, in two words. */
const doing = (s) => { const l = inLock(s); return l ? tr('inLockLower', { number: l.no }) : s.v.knots > 0.4 ? tr('knots', { count: tenth(s.v.knots) }) : tr('stoppedLower') }
const mid_ = {}, part_ = {}, DOWN = new Set(['open', 'closingSoon', 'closing', 'opening'])
/** Is she behind the words? Being close is not enough, for she may be at our back or off to the right. So look along her, stern to bow, at the rail, the deck and the wheelhouse. */
const behindWords = (s) => {
  if (s.L <= 60 || s.here < 0.6 || s.eyeAt > 100 + s.L * 0.5) return false
  pose(s.u, 0, mid_); const { x, y, z } = s.group.position, dx = x - mid_.x, dz = z - mid_.z
  for (let i = -6; i <= 6; i++) { pose(s.u + (i / 12) * s.L, 0, part_); for (const h of [3, 12, 24]) { const at = onScreen(part_.x + dx, y + h, part_.z + dz); if (at && at[0] > 0 && at[0] < SW * 0.5 && at[1] > 0 && at[1] < SH) return true } }
  return false
}
/** `hang` is where the label sits from its point: over it, off the end of the road, or to one side. */
/** A marker's name, just outside it: on its outer side if there is room, else on the other, else none. */
function nameOf(t, taken) {
  if (!t.nameAt) return
  const { px, y0, hang } = t.nameAt, nu = y0 + t.h / 2 - 9, at = (side, dx = 0) => { if (side === 'over') { const nl = px + t.w / 2 - t.nw / 2 + dx; return [nl - 2, y0 - 21, nl + t.nw + 2, y0 - 3] } if (side === 'below' || side === 'beneath') { const nl = side === 'below' ? px + t.w / 2 + 5 : px + t.w / 2 - 5 - t.nw; return [nl - 2, y0 + t.h + 3, nl + t.nw + 2, y0 + t.h + 21] } const nl = side === 'right' ? px + t.w + 6 : px - t.nw - 6; return [nl - 2, nu, nl + t.nw + 2, nu + 18] }, free = (box) => box[0] > 4 && box[2] < SW - 4 && box[1] > 66 && !taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])
  const first = hang === 'right' ? 'right' : 'left', order = [first, first === 'left' ? 'right' : 'left', 'over', 'below', 'beneath'] // beside it, above it or below it, but never across or under another marker's line
  let side = null, dx = 0
  for (const k of order) { dx = (k === 'over' ? [0, -10, -20] : [0]).find((d) => free(at(k, d))); if (dx !== undefined) { side = k; break } }
  if (side) taken.push(at(side, dx))
  if (t.bare !== !side) { t.bare = !side; t.el.classList.toggle('bare', t.bare) }
  if (side && t.el.dataset.hang !== side) t.el.dataset.hang = side
  if (side === 'over' && t.nx !== dx) t.el.style.setProperty('--nx', `${(t.nx = dx)}px`)
}
function position(t, x, y, z, taken, show, lift = 0, hang = 'over', slide = [0], to = null) {
  const at = show && onScreen(x, y, z)
  let on = false
  if (at) {
    const [ax, ay] = at, stem = hang === 'over' || hang === 'pin' || hang === 'under' ? t.w / 2 : hang === 'end' ? t.w - 15 : hang === 'start' ? 15 : 0
    let px = hang === 'left' ? ax - t.w - 7 : hang === 'right' ? ax + 7 : ax - stem
    const px0 = px, py = hang === 'under' ? ay + 5 : hang === 'left' || hang === 'right' ? ay - t.h / 2 : ay - t.h - (hang === 'pin' ? 46 : 8)
    let y0 = py
    for (const by of slide) if (!on) { px = px0 + by; if (px > 4 && px + t.w < SW - 4 && py < SH - 24) for (let k = 0; k <= lift && !on; k++) {
      y0 = py - k * 12
      const l = px - 3, u = y0 - 2, r = px + t.w + 3, d = y0 + t.h + 2
      on = y0 > 66 && !taken.some((b) => l < b[2] && r > b[0] && u < b[3] && d > b[1])
      if (on) { taken.push([l, u, r, d]); if (stem && hang !== 'under' && ay > y0 + t.h) taken.push([px + stem - 3, y0 + t.h, px + stem + 3, ay, 'line'], [px + stem - 28, ay, px + stem + 28, ay + 34, 'line']) } // the line down to its crossing is in the way too
    } }
    t.nameAt = on && t.nw && ['left', 'right', 'end'].includes(hang) ? { px, y0, hang } : null // its name is fitted once every marker and line is down
    if (on || t.on) { // only what changed is written: every write costs the browser a little
      const st = t.el.style, long = stem ? Math.round(Math.max(0, py - y0 + (hang === 'pin' ? 45 : 7))) : 0
      if (t.long !== long) st.setProperty('--stem', `${(t.long = long)}px`)
      if (t.stem !== stem) st.setProperty('--at', `${(t.stem = stem)}px`)
      if (Math.abs(t.px - px) > 0.04 || Math.abs(t.py - y0) > 0.04 || t.px === undefined) st.transform = `translate(${(t.px = px).toFixed(1)}px,${(t.py = y0).toFixed(1)}px)`
      const c = to && onScreen(...to), len = c ? Math.round(Math.hypot(c[0] - px - t.w / 2, c[1] - y0 - t.h / 2) - t.h / 2) : 0
      if (t.lead !== (len > 6)) { t.lead = len > 6; t.el.classList.toggle('leader', t.lead) }
      if (t.lead && (t.len !== len || Math.abs(t.ang - Math.atan2(c[1] - y0 - t.h / 2, c[0] - px - t.w / 2)) > 0.01)) { t.len = len; t.ang = Math.atan2(c[1] - y0 - t.h / 2, c[0] - px - t.w / 2); const edge = Math.min(t.w / 2 / Math.max(1e-3, Math.abs(Math.cos(t.ang))), t.h / 2 / Math.max(1e-3, Math.abs(Math.sin(t.ang)))); st.setProperty('--len', `${len}px`); st.setProperty('--ang', `${t.ang.toFixed(3)}rad`); st.setProperty('--edge', `${Math.max(0, edge - 1).toFixed(1)}px`) }
    }
  }
  if (t.on !== on) { t.on = on; t.el.classList.toggle('on', on) }
}
/** What each bridge's label says is worked out when something changes, not sixty times a second. */
const notes = new Map()
let boxes = [], boxAt = 0, noteAt = 0, hotWas
const note = (b) => { const l = live(b.id), w = l && words(l); return { st: l?.status ?? 'unknown', est: w?.note ?? null, short: l ? words(l).short : '' } }
function drawLabels(now) {
  for (const t of tags.values()) t.live = false
  const atMap = body.classList.contains('at-map'), far = cam.dist > 2600, n = narrow()
  if (!notes.size || now - noteAt > 1000) { noteAt = now; for (const b of BRIDGES) notes.set(b.id, note(b)) }
  if (hot !== hotWas) { hotWas = hot; for (const el of $('#river').children) el.classList.toggle('hot', el.dataset.id === hot); for (const el of $('#card').querySelectorAll('[data-ship]')) el.classList.toggle('hot', `s${el.dataset.ship}` === hot) } // point at a name on either side and both light up
  const placements = [], place = (...args) => placements.push(args), taken = [], edge = FULL + EDGE + OUT * swell.value
  if (!far && !atMap && byId[hero]?.kind === 'lift') { // names keep off the towers
    const b = bridges.list.find((x) => x.id === hero), X = (b.span / 2 + 4.7) * b.size
    for (const s of [-1, 1]) { const q = pose(b.u, s * X, P_), low = onScreen(q.x, b.g.position.y, q.z), top = onScreen(q.x, b.g.position.y + 62 * b.size, q.z); if (low && top) { const w = (low[1] - top[1]) * 0.1; taken.push([low[0] - w, top[1], low[0] + w, low[1]]) } }
  }
  // whatever is being pointed at speaks first, so nothing else can push it off
  const order = hot && byId[hot] ? [bridges.list.find((b) => b.id === hot), ...bridges.list.filter((b) => b.id !== hot)] : bridges.list
  order.forEach((b) => {
    const i = BRIDGES.indexOf(byId[b.id]), { st, est, short } = notes.get(b.id), lit = hot === b.id, loud = st !== 'open' || lit // from afar only what needs attention, or is being pointed at, has its name out
    const t = tag(b.id, `<img src="${icon(st)}" alt="">${far && !loud ? (atMap ? `<span class="nm">${b.brief ?? b.name}</span>` : '') : b.name}${lit && far && !n ? `<em>${short}</em><i class="lens"></i>` : est && far && !n ? `<em>${est}</em>` : ''}`, `bridge${far && !loud ? ' dot' : ''}${lit ? ' hot' : ''}`, () => choose(b.id)), g = b.g.position
    if (!far) return place(t, g.x, g.y + (b.kind === 'lift' ? 66 : 20) * b.size, g.z, taken, atMap && exploring && b.id !== focus, 8) // the one you are at has its name on the card already
    // the road itself leads the eye from the name to the bridge. On a phone the names sit on whichever side has room.
    const s = n && i % 2 ? 1 : -1, e = pose(b.u, s * (edge + 8), P_)
    if (!n) { const out = loud && i === BRIDGES.length - 1; place(t, e.x, g.y, e.z, taken, atMap, 9, out ? 'start' : 'end'); if (lit) placements.at(-1).other = [t, e.x, g.y, e.z, taken, atMap, 9, 'over', [0, 80, -80, 160, -160, 240]]; else if (out) placements.at(-1).other = [t, e.x, g.y, e.z, taken, atMap, 9, 'end']; if (loud && !lit) placements.at(-1).late = true; return } // a pointed-at name, grown wide with its status, goes above its marker when it will not fit beside it
    place(t, e.x, g.y, e.z, taken, atMap, 2, s < 0 ? 'left' : 'right', [0], [g.x, g.y, g.z]) // a thin line from the marker to the crossing it is about
    if (atMap) { const o = pose(b.u, -s * (edge + 8), P_); placements.at(-1).other = [t, o.x, g.y, o.z, taken, true, 3, s < 0 ? 'right' : 'left', [0], [g.x, g.y, g.z]] }
  })
  if (demo.id && !demo.twin) { const b = bridges.list.find((x) => x.id === demo.id), g = b.g.position; place(tag('sample', tr('sampleTag'), 'sample', endDemo), g.x, g.y + (b.kind === 'lift' ? b.f * 34 + 12 : b.kind === 'double' ? 14 + b.f * 24 : 8 + b.f * 34) * b.size, g.z, taken, true, 8, 'pin') }
  const l_ = live(hero), named = new Set([...causes(l_).map((v) => v.mmsi), coming(byId[hero].s)?.v.mmsi].filter((m) => m && Math.abs((feed.boats.get(m)?.s ?? 1e9) - byId[hero].s) < 1200)) // the ships the card is talking about, if they are close enough to be seen
  for (const s of fleet.ships.values()) {
    if (s.id === DEMO_SHIP) continue
    const g = s.group.position, id = `s${s.id}`, lit = hot === id, show = far ? lit : s.id !== follow && s.here > 0.6 && (atMap || (pp < 0.16 && named.has(s.id)))
    if (show || tags.has(id)) place(tag(id, `${title(s.v.name)}<em>${doing(s)}</em>${lit && far ? '<i class="lens"></i>' : ''}`, `ship${lit ? ' hot' : ''}`, () => chooseShip(s.id)), g.x, g.y + (s.top + 3) * s.group.scale.x, g.z, taken, show, far ? 4 : 1, 'over', far ? [0] : [0, -26, 26, -52, 52])
  }
  if (atMap) for (const f of FLIGHTS) { const lit = hot === f.id; if (!lit && !tags.has(f.id)) continue; const q = pose(f.u, 0, P_); place(tag(f.id, `${f.name}<em>${f.rise}</em><i class="lens"></i>`, `ship${lit ? ' hot' : ''}`, () => choosePlace(f.id)), q.x, bankY(f.u) * size.rise + 6, q.z, taken, lit && far, 4) }
  if (far && atMap && !n) { const r = land.rise, q = pose(r.u, r.lat + r.out * swell.value, P_); place(tag('rise', tr('rise'), 'rise'), q.x, TOP * 0.5 * size.rise, q.z, taken, cut.value > 0.97, 0, 'left'); { const lo = onScreen(q.x, 0, q.z), hi = onScreen(q.x, TOP * size.rise, q.z), t_ = tags.get('rise'); if (t_ && lo && hi) { t_.el.style.setProperty('--span', `${Math.round(lo[1] - hi[1])}px`); t_.el.style.setProperty('--mid', `${Math.round((lo[1] + hi[1]) / 2 - hi[1])}px`) } } /* a measuring line from Lake Ontario's level to the top */ const q2 = pose(U_END * 0.7, r.lat + r.out * swell.value, Q_); place(tag('level', tr('ontarioLevel'), 'level'), q2.x, 0, q2.z, taken, cut.value > 0.97, 0, 'under') }
  if (far && atMap && n) { // a phone: each lake's name just off the corner of the model that stands out furthest, so it never lies on the model
    const corners = (u0, u1, y0, y1) => [u0, u1].flatMap((u) => [-1, 1].flatMap((k) => [y0, y1].map((y) => { const q = pose(u, k * edge, {}); return [q.x, y, q.z] }))).map((p) => [p, onScreen(...p)]).filter(([, at]) => at)
    const low = corners(-LAKE, 0, -60 * size.rise, 0).sort((a, b) => b[1][1] - a[1][1])[0], high = corners(U_END, U_END + LAKE, -60 * size.rise, TOP * size.rise)
    const right = [...high].sort((a, b) => b[1][0] - a[1][0])[0], top = [...high].sort((a, b) => a[1][1] - b[1][1])[0]
    if (low) place(tag(tr('lakeOntario'), tr('lakeOntario'), 'water end'), ...low[0], taken, cut.value > 0.97, 0, 'under')
    const erie = tag(tr('lakeErie'), tr('lakeErie'), 'water end'), roomy = right && right[1][0] + 8 + (erie.w ?? 70) < SW - 4
    if (right && roomy) place(erie, ...right[0], taken, cut.value > 0.97, 0, 'right'); else if (top) place(erie, ...top[0], taken, cut.value > 0.97, 0, 'over')
  }
  if (far && atMap && !n) for (const [name, u, side, y, hang] of [[tr('lakeOntario'), -LAKE, 1, -60 * size.rise, 'under'], [tr('lakeErie'), U_END + LAKE, -1, TOP * size.rise, 'over']]) { const c = pose(u, side * (edge + 4), P_); place(tag(name, name, 'water end'), c.x, y, c.z, taken, cut.value > 0.97, 0, hang) } // at either end, each lake's name stands just off the model
  for (const [k, t] of tags) if (!t.live) { t.el.remove(); tags.delete(k) }
  // All text and class changes are in. Read layout once before moving any label.
  if (now - boxAt > 250) { const o = stage.getBoundingClientRect(); boxAt = now; boxes = (atMap ? ['.list', '.card', '.guide', '#roam'] : ['.say', '.now', '.more']).map((s) => $(s).getBoundingClientRect()).filter((r) => r.width && r.bottom > 0).map((r) => [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]) }
  for (const t of tags.values()) if (t.w == null) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; t.nw = t.el.querySelector('.nm')?.offsetWidth ?? 0 }
  taken.push(...boxes)
  const lay = (list) => { for (const args of list) { position(...args); if (args.other && !args[0].on) position(...args.other) } }, early = placements.filter((a) => !a.late), late = placements.filter((a) => a.late)
  lay(early)
  const keep = late.map(([, x, y, z, , show, lift]) => { const p = show && onScreen(x, y, z); return p && [p[0] - 3, p[1] - 8 - 12 * lift, p[0] + 3, p[1], 'line'] }).filter(Boolean)
  taken.push(...keep)
  for (const t of new Set(early.map((args) => args[0]))) nameOf(t, taken)
  for (const k of keep) taken.splice(taken.indexOf(k), 1)
  lay(late)
}

// ---------------------------------------------------------------- pointing at the model
const able = () => ok && body.classList.contains('at-map') && cam.dist > 2600 && !flight
function point(id) { if (hot === id) return; hot = id; canvas.style.cursor = id ? 'zoom-in' : '' }
/** The ship, bridge or lock under the pointer. A bridge can be caught anywhere along its road, because the bridge itself is tiny from up here. */
function under(x, y) {
  const edge = FULL + EDGE + OUT * swell.value, found = []
  for (const s of fleet.ships.values()) { if (s.id === DEMO_SHIP) continue; const g = s.group.position, r = s.L * s.group.scale.x * 0.5, a = onScreen(g.x - Math.sin(s.h) * r, g.y, g.z - Math.cos(s.h) * r), b = onScreen(g.x + Math.sin(s.h) * r, g.y, g.z + Math.cos(s.h) * r); if (a && b) { const d = offLine(x, y, a, b); if (d < 15) found.push([d - 12, `s${s.id}`]) } }
  for (const b of bridges.list) { const y_ = b.g.position.y, p = pose(b.u, -edge, P_), q = pose(b.u, edge, Q_), a = onScreen(p.x, y_, p.z), c = onScreen(q.x, y_, q.z); if (a && c) { const d = offLine(x, y, a, c); if (d < 24) found.push([d, b.id]) } }
  for (const f of FLIGHTS) { const y_ = bankY(f.u) * size.rise, p = pose(f.from, 0, P_), q = pose(f.to, 0, Q_), a = onScreen(p.x, y_, p.z), c = onScreen(q.x, y_, q.z); if (a && c) { const d = offLine(x, y, a, c); if (d < 22) found.push([d + 6, f.id]) } }
  return found.sort((a, b) => a[0] - b[0])[0]?.[1] ?? null
}
/** The point along the canal nearest the pointer, if it is anywhere near the model. */
function beneath(x, y) {
  let best = null, near = 190
  for (let u = -LAKE; u <= U_END + LAKE; u += 90) { const q = pose(u, 0, P_), a = onScreen(q.x, bankY(clamp(u, 0, U_END)) * size.rise, q.z); if (!a) continue; const d = Math.hypot(a[0] - x, a[1] - y); if (d < near) { near = d; best = u } }
  return best
}
let looked = 0
canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || touches.size) return; const now = performance.now(); if (now - looked < 30) return; looked = now; point(able() ? under(e.offsetX, e.offsetY) : null) })
canvas.addEventListener('pointerleave', () => { if (hot && !byId[hot]) point(null); else if (hot) point(null) })
let pressed = null
canvas.addEventListener('pointerdown', (e) => (pressed = { x: e.clientX, y: e.clientY }))
canvas.addEventListener('click', (e) => {
  if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 6) return
  if (body.classList.contains('at-map') && tour.on) return rest_() // a tap on the moving picture hands it over
  const id = able() ? under(e.offsetX, e.offsetY) : null
  if (id) byId[id] ? choose(id) : id.startsWith('lock') ? choosePlace(id) : chooseShip(+id.slice(1))
})

// ---------------------------------------------------------------- the answer, the list and the card
const demo = { id: null, twin: null }, DEMO_SHIP = 999
const shown = (id) => (demo.id === id && !demo.twin ? demo.bridge : live(id)) // what the model is acting out
const causes = (l) => feed.boatsLive ? (l?.boats ?? []).map((m) => feed.boats.get(m)).filter(Boolean) : []
let saved
try { saved = localStorage.getItem('bridge') } catch {}
if (!Object.hasOwn(byId, saved)) saved = null
function remember(id) {
  saved = id; setHero(id, true)
  try { localStorage.setItem('bridge', id) } catch {}
}
function feature() { // the bridge most worth showing: one that is closed, with its ship
  if (saved) return saved
  const rank = { closed: 5, closing: 5, opening: 4, closingSoon: 3, open: 1, construction: 0, unknown: 0 }
  let best = 'SCT_GlendaleAve', score = -1
  for (const b of BRIDGES) {
    const l = live(b.id)
    if (!l) continue
    const near = Math.min(9e9, ...[...feed.boats.values()].filter((v) => v.len > 85).map((v) => Math.abs(v.s - b.s))), s = rank[l.status] * 10 + (feed.boatsLive && near < 900 ? 9 - near / 100 : 0) + (b.kind === 'lift' ? 4 : 0)
    if (s > score) { score = s; best = b.id }
  }
  return best
}
const town = (b) => (b.s < 18000 ? tr('stCatharines') : b.s < 25000 ? tr('thorold') : tr('portColborne'))
const HOW = { lift: tr('howLift'), bascule: tr('howBascule'), double: tr('howDouble') }
const pick = $('#pick')
pick.innerHTML = BRIDGES.map((b) => `<option value="${b.id}">${matchMedia('(max-width: 520px)').matches ? b.name : tr('bridgeOption', { name: b.name, town: town(b) })}</option>`).join('')
pick.onchange = () => remember(pick.value)
const nearest = $('#nearest')
nearest.onclick = () => {
  const say = (t) => { nearest.textContent = t; setTimeout(() => (nearest.textContent = tr('nearMe')), 5000) }
  if (!navigator.geolocation) return say(tr('noLocation'))
  nearest.textContent = tr('finding')
  navigator.geolocation.getCurrentPosition(({ coords: c }) => { // never sent anywhere
    const far_ = (b) => { const l = live(b.id)?.at; return l ? Math.hypot((l.lng - c.longitude) * 81.2, (l.lat - c.latitude) * 111.2) : 1e9 }, b = BRIDGES.reduce((p, q) => (far_(q) < far_(p) ? q : p)), km = far_(b)
    if (km === 1e9) return say(tr('locationUnavailable'))
    if (km > 80) return say(tr('far'))
    remember(b.id); say(km < 1 ? tr('near') : tr('distanceAway', { distance: Math.round(km) }))
  }, () => say(tr('locationOff')), { timeout: 9000, maximumAge: 120000 })
}
function setHero(id, glide) {
  if (!Object.hasOwn(byId, id)) return
  if (id !== hero) endDemo()
  hero = id; pick.value = id; track = story(byId[id])
  if (ok && land && !covers(id)) { relocate(id).catch(fallback); drawAnswer(); return }
  if (glide && !focus && !exploring) fly(along(pp, {}), 2.2)
  drawAnswer()
  if (!lifted || failed) showPoster()
  if (ok) bridges.ready(id).catch(fallback)
}
async function relocate(id) {
  const job = (moving = { id }), still_ = new Image()
  still_.src = `/posters/${byId[id].slug}-${body.dataset.light}-${narrow() ? (solo ? 'tall' : 'phone') : 'wide'}.webp`
  await still_.decode().catch(() => {})
  if (moving !== job || !ok) return
  poster.src = still_.src; await poster.decode().catch(() => {})
  if (moving !== job || !ok) return
  body.classList.add('moving'); body.classList.remove('unveiled')
  await faded()
  if (moving !== job || !ok) return
  await quietly(async () => {
    const win = reachOf(id), next = await buildLand(scene, { light: phone, breathe, window: win })
    if (moving !== job || !ok) return next.dispose()
    land.dispose(); land = next; landFor = win; stats.land = land; aimEdge(id); bridges.limit(win); resend()
    heroCam.snap = true; track = story(byId[id]); flight = null; Object.assign(cam, along(pp, {}))
    await soon(Promise.allSettled([bridges.ready(id), land.dress(BRIDGES.indexOf(byId[id])), land.ready()]), 8000)
    if (moving !== job || !ok || !lifted) return
    await arrive()
  }).catch(() => {})
  if (moving !== job) return
  heroCam.snap = false; moving = null; body.classList.remove('moving'); redraw(); coverStill()
}
const set = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html } }
const shipLine = (c, bold = false) => {
  const names = c.map((v) => v.len ? tr('shipLength', { name: title(v.name), length: v.len }) : title(v.name)).reduce((first, next) => tr('shipPair', { first, next }))
  return tr(c.length > 1 ? 'shipsLine' : 'shipLine', { names: bold ? `<b>${names}</b>` : names })
}
const PITCH = $('.pitch').textContent
const thereTo = (x) => { const at = live(x.id)?.at; return at ? `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}` : null }
const clearing = { at: -1e9 }
/** Real lifts from the backend's logs, one for each bridge and direction where a clean one was found, to replay in the water. */
const RECORDED = {}
fetch('/recorded-lifts.json').then((r) => (r.ok ? r.json() : {})).then((d) => { Object.assign(RECORDED, d); clearing.at = -1e9; redraw() }).catch(() => {})
const STAMP = new Intl.DateTimeFormat(intlLocale, { timeZone: 'America/Toronto', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), DAY = new Intl.DateTimeFormat(intlLocale, { timeZone: 'America/Toronto', month: 'short', day: 'numeric' })
/** Where to film a lift in the water from, and which: a real one if there is clear water on the side its ship was heading for, the sample otherwise. */
function liftAt(id) {
  const b = byId[id], ships = trulyBy(b)
  for (const rec of RECORDED[id] ?? []) {
    const t = rec.ship.type ?? 0, kind = identify({ name: rec.ship.name, mmsi: rec.ship.mmsi, len: rec.ship.len, cat: t >= 80 && t < 90 ? 'tanker' : t >= 70 && t < 80 ? 'cargo' : '', type: '' }).kind
    if (!fleet.available(kind)) continue
    const place = sample.spot(b, SW / SH, narrow(), ships, [rec.dir]); if (place) return { place, rec }
  }
  const place = fleet.available('classic_laker') && sample.spot(b, SW / SH, narrow(), ships)
  return place ? { place, rec: null } : null
}
/** The ships that would really be seen from a bridge. */
const trulyBy = (b) => [...fleet.ships.values()].filter((s) => stray(s, b) < 940)
/** Is there clear water to show a sample lift from? Asked often, so the answer keeps for a few seconds. */
const canDemo = (id) => {
  if (!ok || !lifted) return false
  if (clearing.id !== id || performance.now() - clearing.at > 4000) { Object.assign(clearing, { id, at: performance.now(), pick: liftAt(id) }); if (clearing.pick?.rec) sample.cast(clearing.pick.rec) } // her model starts coming now, not on the click
  return !!clearing.pick
}
function drawAnswer() {
  if (!solo) return drawOpening()
  $('.pitch').textContent = feed.state === 'down' ? tr('bridgeDown') : feed.boatsLive || feed.boatsLoading ? PITCH : tr('shipsDown')
  const b = byId[hero], l = live(hero), w = words(l, b.name), c = causes(l), next = !c.length && coming(b.s); pointWay(b, l)
  const facts = [c.length ? shipLine(c, true) : w.more ?? (feed.state === 'down' ? tr('checkSeaway') : ''), solo && works(l), next && tr(next.km < 1 ? 'nextShipNear' : 'nextShipAway', { name: title(next.v.name), distance: tenth(next.km) })].filter(Boolean)
  paint($('#answer'), answer(l, b.name, { facts, detour: detour(b, l, true), top: demo.id && l && l.status !== 'unknown' ? `<p class="real">${tr('realBridge')}</p>` : '', play: demo.id ? `<button class="watch play stop-it" type="button"><i aria-hidden="true" class="stop"></i><span>${tr('stopSample')}</span></button>` : '', foot: solo && way.x ? `<a class="watch" href="${way.was[0]}" target="_blank" rel="noopener">${tr('directionsTo', { name: b.name })}</a>` : '' }))
}
function drawOpening() {
  $('.pitch').textContent = feed.state === 'down' ? tr('bridgeDown') : feed.boatsLive || feed.boatsLoading ? PITCH : tr('shipsDown')
  const l = live(hero)
  paint($('#answer'), opening(byId[hero], { top: demo.id && l && l.status !== 'unknown' ? `<p class="real">${tr('realBridge')}</p>` : '', play: demo.id ? `<button class="watch play stop-it" type="button"><i aria-hidden="true" class="stop"></i><span>${tr('stopSample')}</span></button>` : '' }))
}
/** The main button on a bridge's own page: the way there, or, while it is closed, the way to the nearest one that is open. */
const way = { x: null, was: null }
function pointWay(b, l) {
  const els = solo ? [...document.querySelectorAll('.more .solid, .way .solid')] : []; if (!els.length) return
  way.was ??= [els[0].href, els[0].textContent]; way.x = instead(b, l); const at = way.x && live(way.x.id)?.at; if (!at) way.x = null
  const go = at ? `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}` : way.was[0], say = at ? tr('directionsTo', { name: way.x.name }) : way.was[1]
  for (const el of els) { el.href = go; if (el.textContent !== say) el.textContent = say }
}
const CLOSE = `<button class="close" type="button" aria-label="${esc(tr('backWhole'))}"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`
function shipActivity(s, vessel) {
  const v = vessel ?? s.v, activity = vessel && v.knots > 0.4 && v.dir && !inLock(s) ? tr(v.dir > 0 ? 'southbound' : 'northbound', { speed: doing(s) }) : doing(s)
  return v.len ? tr('lengthActivity', { length: v.len, activity }) : activity
}
function drawCard() {
  if (!MAP) return
  const el = $('#card'), s = follow && fleet.ships.get(follow)
  el.hidden = tour.on; if (tour.on) return // on the tour, the caption does the talking
  if (s) {
    const v = s.v, next = BRIDGES.filter((b) => (b.s - v.s) * v.dir > 60).sort((a, b) => Math.abs(a.s - v.s) - Math.abs(b.s - v.s))[0]
    const l = inLock(s), to = tr(!v.dir ? 'directionUnknown' : v.dir > 0 ? 'southToErie' : 'northToOntario')
    const rows = [l && v.dir ? [tr('heading'), to] : v.knots > 0.4 && [tr('speed'), tr('knots', { count: tenth(v.knots) })], [tr('size'), v.len && v.wid ? tr('dimensions', { length: v.len, width: v.wid }) : tr('unknown')], next && [tr('nextBridge'), tr('bridgeDistance', { name: next.name, distance: tenth(Math.abs(next.s - v.s) / 1000) })], [tr('positionFrom'), clock.format(inRecording(v.seen))]].filter(Boolean)
    return set(el, `<div class="top"><div><h3>${title(v.name)}</h3><p class="sub">${kindly(v.type)}</p></div>${CLOSE}</div><p class="state">${l ? tr(v.dir && l.lift > 1 ? v.dir > 0 ? 'lockUp' : 'lockDown' : 'inLock', { number: l.no }) : v.knots > 0.4 ? v.dir ? tr('headingTo', { to }) : to : tr('stopped')}</p><dl>${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`)
  }
  if (place_) {
    const f = FLIGHTS.find((x) => x.id === place_)
    return set(el, `<div class="top"><div><h3>${f.name}</h3><p class="sub">${tr(f.many > 1 ? 'threeLocks' : 'oneLock')}</p></div>${CLOSE}</div><p class="state">${f.up < 1 ? tr('levelsErie') : tr('liftsShip', { count: Math.round(f.up) })}</p><dl><dt>${tr('wholeCanal')}</dt><dd>${tr('canalStats')}</dd></dl>`)
  }
  if (!focus) {
    const list = [...feed.boats.values()].filter((v) => fleet?.ships.has(v.mmsi)).sort((a, b) => b.len - a.len).slice(0, 5)
    el.hidden = !exploring || !feed.boatsLive || !list.length || narrow()
    return set(el, `<h3>${tr('onCanal')}</h3><ul>${list.map((v) => `<li><button type="button" data-ship="${v.mmsi}"><span>${title(v.name)}</span><small>${shipActivity(fleet.ships.get(v.mmsi), v)}</small></button></li>`).join('')}</ul>`)
  }
  const b = byId[focus], l = live(focus), ty = l?.typical, c = causes(l)
  const note = c.length ? `<p class="sub">${shipLine(c)}</p>` : '', open_ = instead(b, l), road = open_ && thereTo(open_), other = open_ ? `<div class="other">${detour(b, l)}${road ? `<a class="demo" href="${road}" target="_blank" rel="noopener" aria-label="${esc(tr('directionsTo', { name: open_.name }))}">${tr('directionsLink', { name: open_.name })}</a>` : ''}</div>` : ''
  const rows = [ty && [tr('typicalClosure'), tr('minuteRange', { lo: Math.round(ty.lo), hi: Math.round(ty.hi) })], ty && [tr('basedOn'), tr('records', { count: ty.n })], [tr('howOpens'), HOW[b.kind]]].filter(Boolean)
  set(el, `<div class="top"><img src="${icon(l?.status ?? 'unknown')}" alt=""><div><h3>${b.name}</h3><p class="sub">${tr('bridgeNumber', { number: b.no, town: town(b) })}</p></div>${CLOSE}</div><p class="state">${feed.state === 'loading' ? `<span class="sk">${words(l).long}</span>` : words(l).long}</p>${note}${other}<dl>${rows.map(([a, d]) => `<dt>${a}</dt><dd>${d}</dd>`).join('')}</dl>`)
}
$('#card').onclick = (e) => { const s = e.target.closest('[data-ship]'); if (s) chooseShip(+s.dataset.ship); const d = e.target.closest('[data-go]'); if (d) go(d.dataset.go); else if (e.target.closest('.close')) goWhole(); else if (e.target.closest('button.demo')) runTwin(focus) }
$('#card').onpointerover = (e) => { const s = e.target.closest('[data-ship]'); if (s) point(`s${s.dataset.ship}`) }; $('#card').onpointerleave = () => point(null)
function drawList() {
  if (held || !MAP) return
  const river = $('#river')
  if (!river.childElementCount) river.innerHTML = BRIDGES.map((b) => `<button type="button" data-id="${b.id}"><img alt=""><div><span>${b.name}</span><small></small></div></button>`).join('')
  const rows = BRIDGES.map((b) => 5 + (b.u / U_END) * 90), gap = Math.min(12.6, 4800 / Math.max(300, river.clientHeight)) // true order and rough spacing, never closer than a row
  for (let k = 0; k < 60; k++) { for (let i = 1; i < rows.length; i++) { const d = gap - (rows[i] - rows[i - 1]); if (d > 0) { rows[i - 1] -= d / 2; rows[i] += d / 2 } } rows[0] = Math.max(5, rows[0]); rows[rows.length - 1] = Math.min(95, rows.at(-1)) }
  river.querySelectorAll('button').forEach((el, i) => { const l = live(el.dataset.id), src = icon(l?.status ?? 'unknown'), im = el.querySelector('img'); el.style.top = `${rows[i]}%`; if (im.getAttribute('src') !== src) im.src = src; el.querySelector('small').textContent = words(l).short; el.querySelector('small').classList.toggle('sk', feed.state === 'loading'); im.classList.toggle('sk', feed.state === 'loading'); el.setAttribute('aria-current', String(el.dataset.id === focus)); el.dataset.s = l?.status ?? 'unknown' })
  // where the list leaves a long gap between two crossings, it says what fills it: the locks, and how far they lift a ship
  const H = river.clientHeight, gaps = rows.slice(1).map((y, i) => ({ at: (rows[i] + y) / 2, room: ((y - rows[i]) * H) / 100, locks: LOCKS.filter((l) => l.c > BRIDGES[i].u && l.c < BRIDGES[i + 1].u) })).filter((g) => g.locks.length && g.room >= 64)
  const ticks = river.querySelector('.locks') ?? river.appendChild(Object.assign(document.createElement('div'), { className: 'locks' }))
  set(ticks, gaps.map((g) => `<span style="top:${g.at.toFixed(2)}%">${g.locks.length > 1 ? tr('locks', { from: g.locks[0].no, to: g.locks.at(-1).no }) : tr('lock', { number: g.locks[0].no })}<small>${tr('upMetresLower', { height: Math.round(g.locks.reduce((a, l) => a + l.lift, 0)) })}</small></span>`).join(''))
  set($('#alerts'), BRIDGES.filter((b) => b.id !== focus && !['open', 'unknown'].includes(live(b.id)?.status ?? 'unknown')).slice(0, 2).map((b) => `<button type="button" data-id="${b.id}"><img src="${icon(live(b.id)?.status ?? 'unknown')}" alt=""><b>${b.name}</b><em>${words(live(b.id)).short}</em></button>`).join(''))
  const f = $('#feedline'); f.className = feed.state
  if (feed.state === 'loading') { if (!f.querySelector('.sk')) f.innerHTML = `<span class="sk">${tr('connecting')}</span>` } else f.textContent = feed.state === 'live' ? fresh() : tr('statusUnavailable')
  f.classList.toggle('recorded', !!feed.recordedAt)
  fitSheet()
}
let sheetFor = ''
function fitSheet() {
  const root = document.documentElement.style, run = $('.run'), row = $('#river button'), key = `${narrow()}|${innerHeight}|${$('#alerts').childElementCount}`
  if (key === sheetFor || !run || !row) return
  sheetFor = key; root.removeProperty('--sheet')
  if (!narrow()) return
  const cs = getComputedStyle(run), inner = run.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), spare = inner % row.offsetHeight
  if (spare > 1) root.setProperty('--sheet', `calc(43vh - ${spare.toFixed(1)}px)`)
}
const redraw = () => { noteAt = -Infinity; drawList(); drawCard(); drawAnswer(); drawGuide(); drawTwin(); body.classList.toggle('touring', tour.on); body.classList.toggle('chosen', !!(focus || follow || place_)) }

// ---------------------------------------------------------------- moving around the map
const mapTop = () => film.offsetHeight - innerHeight
function toMap() { if (!exploring && progress() < 0.9) scrollTo({ top: mapTop(), behavior: still ? 'auto' : 'smooth' }) }
const aim = (shot, to, len) => { endDemo(); target = shot; focus = to.bridge ?? null; follow = to.ship ?? null; place_ = to.place ?? null; point(null); fly(target, len) }
function go(id) { toMap(); aim(bridgeShot(byId[id], tour.on), { bridge: id }); bridges.ready(id).catch(fallback); redraw() }
function goShip(id) { const s = fleet.ships.get(id); if (!s) return; toMap(); aim(shipShot(s, tour.on), { ship: id }); redraw() }
function goPlace(id) { toMap(); aim(lockShot(FLIGHTS.find((f) => f.id === id), tour.on), { place: id }); redraw() }
function goWhole() { tour.on = false; aim(whole(), {}); redraw() }
// the same, when a person asked for it: the tour is over, and they no longer need telling that they can
const asked_ = () => { tour.on = false; tour.done = true; if (!knows) { knows = true; body.classList.add('knows'); try { sessionStorage.setItem('zoomed', '1') } catch {} } }
const choose = (id) => { asked_(); go(id) }, chooseShip = (id) => { asked_(); goShip(id) }, choosePlace = (id) => { asked_(); goPlace(id) }
let knows = false; try { knows = !!sessionStorage.getItem('zoomed') } catch {}
body.classList.toggle('knows', knows)
function step(d) { const i = focus ? BRIDGES.findIndex((b) => b.id === focus) : d > 0 ? -1 : BRIDGES.length; choose(BRIDGES[clamp(i + d, 0, BRIDGES.length - 1)].id) }

// ---------------------------------------------------------------- the tour: once, if nobody has touched anything, the map shows what it can do
const tour = { on: false, held: false, rate: 1, done: true, beats: [], i: 0, t: 0, idle: 0, over: false }
const HOLD = 5
function startTour() { tour.beats = itinerary((id) => live(id)?.status, [...fleet.ships.values()].filter((s) => s.id !== DEMO_SHIP), hero); tour.on = true; tour.held = tour.over = false; tour.i = -1; nextBeat() }
function nextBeat() {
  const b = tour.beats[++tour.i]; tour.t = 0
  if (b?.ship && !fleet.ships.has(b.ship)) return nextBeat()
  if (!b) { tour.on = false; tour.done = true; aim(whole(), {}, 3.4); return redraw() }
  b.bridge ? go(b.bridge) : b.ship ? goShip(b.ship) : goPlace(b.place)
}
/** Hand the camera over where it is. If it is at a bridge or a ship, its card opens. */
function rest_() { if (!tour.on) return; tour.on = false; tour.done = true; tour.held = false; redraw() }
function tourTick(dt) {
  const want = tour.on && (tour.held || tour.over) ? 0 : 1; tour.rate += (want - tour.rate) * (1 - Math.exp(-dt * 8)); if (Math.abs(want - tour.rate) < 0.01) tour.rate = want
  if (tour.on) {
    if (!flight) { tour.t += dt * tour.rate; target.az += dt * 1.1 * tour.rate; target.dist *= 1 - dt * 0.006 * tour.rate; if (tour.t > HOLD) nextBeat() } // it never quite stands still, like a camera on a crane
  } else if (!tour.done && feed.state === 'live' && !exploring && !focus && !follow && !place_ && !flight && cut.value > 0.97 && p > 0.97 && Math.abs(pp - p) < 0.004 && !demo.id) { tour.idle += dt; if (tour.idle > 2) startTour() } else tour.idle = 0
}
const stir = () => (tour.idle = 0) // someone is busy with something: wait
for (const n of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(n, stir, { passive: true })
addEventListener('scroll', () => { tour.idle = 0; if (tour.on && Math.abs(scrollY - (filmH - innerHeight)) > 40) goWhole(), (tour.done = true) }, { passive: true })
for (const el of [$('.list'), labels, $('#guide')]) { el.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') tour.over = true }); el.addEventListener('pointerleave', () => (tour.over = false)) }

/** One bar under the map: what you can do, or, on the tour, what you are looking at. */
const LENS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M10.5 8v5M8 10.5h5"/></svg>'
function drawGuide() {
  if (held || !MAP) return // a bridge's own page has no map
  const tell = $('#tell'), hand = matchMedia('(pointer: coarse)').matches, at = focus || follow || place_
  let html = ''
  if (tour.on) {
    const all = BRIDGES.every((b) => live(b.id)?.status === 'open'), l = focus && live(focus), s = follow && fleet.ships.get(follow), f = place_ && FLIGHTS.find((x) => x.id === place_)
    if (focus) html = `<img src="${icon(l?.status ?? 'unknown')}" alt=""><span>${tr('tourBridge', { name: byId[focus].name, status: all ? tr('allOpen') : words(l).short })}</span>`
    else if (s) { const next = BRIDGES.filter((b) => (b.s - s.v.s) * s.v.dir > 60).sort((a, b) => Math.abs(a.s - s.v.s) - Math.abs(b.s - s.v.s))[0]; html = `<span>${tr(next && s.v.knots > 0.4 ? 'tourShipNext' : 'tourShip', { name: title(s.v.name), activity: shipActivity(s), next: next?.name })}</span>` }
    else if (f) html = `<span>${tr('tourLocks', { name: f.name, rise: f.rise })}</span>`
  } else if (!at && exploring) html = `${LENS}<span>${tr(hand ? 'zoomTouch' : 'zoomMouse')}</span>`
  else if (!at && !knows) html = `${LENS}<span>${tr(hand ? 'tapZoom' : 'clickZoom')}</span>`
  set(tell, html); tell.hidden = !html; tell.classList.toggle('hint', !tour.on)
  const play = $('#play'); play.hidden = still || !ok || exploring || (!tour.on && (at || !tour.done)); play.setAttribute('aria-label', tr(tour.on ? (tour.held ? 'resumeTour' : 'pauseTour') : 'playTour')); play.dataset.on = tour.on ? (tour.held ? 'held' : 'going') : ''; play.querySelector('span').textContent = tr(tour.on ? (tour.held ? 'resume' : 'pause') : narrow() ? 'tour' : 'playTour')
  $('#whole').hidden = !at; boxAt = 0
}
$('#play').onclick = () => { if (!tour.on) { tour.done = true; startTour() } else { tour.held = !tour.held; drawGuide() } }

const NAME = document.title
let wanted = false, navigation = 0
const canalPage = () => location.pathname.replace(/\/$/, '') === href('/canal')
function explore(on, push = true) {
  if (failed || (on === wanted && push)) return
  endDemo()
  wanted = on
  const id = ++navigation
  if (push && on !== canalPage()) history.pushState({}, '', href(on ? '/canal' : '/') + location.search)
  document.title = on ? tr('canalTitle') : NAME
  if (on) { roll.extend(); scrollTo({ top: mapTop(), behavior: 'instant' }); tour.on = false; tour.done = true; if (!focus && !follow && !place_) target = whole() }
  const swap = () => {
    if (id !== navigation) return
    exploring = on; body.classList.toggle('exploring', on)
    if (!on) { focus = follow = place_ = null; fly(along(1, {}), 1.8) }
    redraw(); resize(); (on ? $('#done') : $('#explore')).focus({ preventScroll: true })
  }
  if (document.startViewTransition && !still && push) document.startViewTransition(swap)
  else swap()
}
$('#explore').onclick = $('#roam').onclick = () => explore(true); $('#done').onclick = () => explore(false); $('#whole').onclick = () => { asked_(); goWhole() }
$('#nearer').onclick = () => { settle(); zoom(0.62) }; $('#further').onclick = () => { settle(); zoom(1.6) }
$('#river').onpointerover = (e) => { point(e.target.closest('button')?.dataset.id ?? null) }; $('#river').onpointerleave = () => point(null); $('#river').addEventListener('focusin', (e) => { point(e.target.closest('button')?.dataset.id ?? null) }); $('#river').addEventListener('focusout', () => point(null))
$('#alerts').onclick = $('#river').onclick = (e) => { const b = e.target.closest('button'); if (b) choose(b.dataset.id) }
$('#answer').onclick = (e) => { const d = e.target.closest('[data-go]'); if (d) return setHero(d.dataset.go, true); if (e.target.closest('.stop-it')) endDemo(); else if (e.target.closest('button.watch')) runTwin(hero) }
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (demo.twin) leaveTwin(); else if (focus || follow || place_) { asked_(); goWhole() } else if (wanted) explore(false) }
  if (exploring && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.tagName !== 'SELECT') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
})
const travel = (by) => {
  const had = follow || place_; follow = place_ = null; target.u = clamp(target.u + by, -250, U_END + 250)
  const n = BRIDGES.reduce((a, b) => (Math.abs(b.u - target.u) < Math.abs(a.u - target.u) ? b : a)), f = Math.abs(n.u - target.u) < 170 ? n.id : null
  if (f !== focus) { endDemo(); focus = f; redraw() } else if (had) redraw()
}
const settle = () => { if (flight) { target = { ...cam }; flight = null } }, zoom = (by) => (target.dist = clamp(target.dist * by, 110, whole().dist * 1.1))
const touches = new Map()
let pinch = 0
canvas.addEventListener('pointerdown', (e) => { if (!exploring) return; touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); pinch = 0; canvas.setPointerCapture(e.pointerId) })
addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse') { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1 }
  const was = touches.get(e.pointerId)
  if (!was) return
  const dx = e.clientX - was.x, dy = e.clientY - was.y
  was.x = e.clientX; was.y = e.clientY
  if (touches.size === 2) { const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) { settle(); zoom(pinch / d) } pinch = d } else {
    free.az = clamp(free.az - dx * 0.16, -80, 80)
    if (e.pointerType === 'touch' && cam.dist < 2600) { settle(); travel(-dy * cam.dist * 0.0016) } else free.el = clamp(free.el + dy * 0.12, -20, 46)
  }
})
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { touches.delete(e.pointerId); pinch = 0 })
canvas.addEventListener('wheel', (e) => { // the page keeps its scroll until someone asks to explore
  if (!exploring) return
  e.preventDefault(); settle()
  const by = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0016))
  if (e.ctrlKey || cam.dist > 1300 || (by > 1 && cam.dist > 900)) { // in, towards whatever the pointer is on
    if (by < 1 && cam.dist > 1300) { const u = beneath(e.offsetX, e.offsetY); if (u !== null) { target.u += (u - target.u) * Math.min(1, (1 - by) * 1.7); if (focus || follow || place_) { endDemo(); focus = follow = place_ = null; redraw() } } }
    zoom(by)
  } else travel((e.deltaY + e.deltaX) * cam.dist * 0.0011)
}, { passive: false })

// ---------------------------------------------------------------- a whole lift acted out by the real model, at a ship's real pace. Only for taking photographs: no button leads here.
function runDemo(id, ship = {}, skip = 0) {
  if (!ok || document.hidden || !Object.hasOwn(byId, id) || !fleet.available(ship.model?.kind ?? 'self_unloader')) return
  endDemo()
  const b = byId[id], pace = 3.2
  demo.id = id; demo.t = skip; demo.map = focus === id
  demo.bridge = { demo: true, since: new Date(), boats: [], typical: live(id)?.typical }
  demo.boat = { mmsi: DEMO_SHIP, name: tr('exampleShip'), type: tr('bulkCarrier'), cat: 'cargo', len: 225, wid: 23.8, knots: pace / 0.5144, dir: 1, off: 0, seen: new Date(), model: { kind: 'self_unloader', fleet: 'example' }, ...ship, sample: true }
  demo.tick = (dt) => {
    const t = (demo.t += dt), status = t > 146 ? 'open' : t >= 118 ? 'opening' : t >= 9 ? 'closed' : t >= 4 ? 'closing' : 'closingSoon'
    if (t > 152) return endDemo()
    demo.boat.s = b.s + demo.boat.dir * (-240 + t * pace); demo.boat.at = performance.now()
    if (demo.bridge.status !== status) { demo.bridge.status = status; demo.bridge.since = new Date(); push() }
  }
  demo.tick(0)
}
function endDemo() {
  if (!demo.id) return
  if (demo.twin) { // the bridge itself never moved: only the water has to be put back
    const { from } = demo, had = demo.had || twin.contains(document.activeElement); sample.stop(); demo.had = false; demo.id = demo.tick = demo.twin = null; untwin(); twin.inert = true; fly(focus || follow || place_ || exploring ? target : along(pp, {}), 2.8); redraw()
    if (had) (from?.isConnected ? from : focus ? $('#card button.demo') : $('#answer button.watch'))?.focus({ preventScroll: true })
    return
  }
  const b = bridges.list.find((x) => x.id === demo.id)
  // Reset the moving deck and traffic too, even when the real reading is unknown.
  b.first = true; b.f = b.gate = b.vel = 0
  demo.id = demo.boat = demo.tick = null
  if (follow === DEMO_SHIP) follow = null
  tags.get('sample')?.el.remove(); tags.delete('sample')
  push()
}
// ---------------------------------------------------------------- the same, in the water: above the waterline what is true, below it what happens when a ship comes
const twin = document.createElement('section'); twin.className = 'twin'; twin.inert = true; twin.setAttribute('aria-label', tr('sampleLift'))
twin.innerHTML = `<div class="above" role="status"></div><div class="below"><h3>${tr('sampleReflection')}</h3><p>${tr('spedUp')}</p><button type="button">${tr('stop')}</button></div>`; stage.append(twin)
const untwin = () => { if (!body.classList.contains('twinned')) return; body.classList.remove('twinned'); body.classList.add('untwinned'); setTimeout(() => body.classList.remove('untwinned'), 1300) }
const leaveTwin = () => { if (!demo.twin) return; if (still || !sample.on) return endDemo(); demo.hurry = true; demo.had ||= twin.contains(document.activeElement); sample.finish(); untwin() }
twin.querySelector('button').onclick = leaveTwin
function runTwin(id) {
  if (!ok || document.hidden || !Object.hasOwn(byId, id)) return
  const b = bridges.list.find((x) => x.id === id), pick = liftAt(id), place = pick?.place, rec = pick?.rec ?? null
  if (!place) return // a ship has just come into the way
  endDemo()
  const far = place.shot.dist; place.shot.az += 360 * Math.round((cam.az - place.shot.az) / 360) // turn the short way
  Object.assign(demo, { id, twin: place.shot, map: focus === id, from: document.activeElement, hurry: false, rec })
  demo.tick = (dt) => { if (!sample.on) return; place.shot.dist = far * (1 - 0.06 * ease(sample.t / 21)); if (!sample.tick(dt) || (demo.hurry && sample.parted)) endDemo() }
  body.classList.remove('untwinned'); body.classList.add('twinned'); twin.inert = false; fly(place.shot, 3.2); redraw(); twin.querySelector('button').focus({ preventScroll: true })
  drawTwin(); const mine = demo.twin; practised(rec).then((all) => { if (ok && demo.twin === mine && all?.[0]) sample.start(b, place, still, rec).then((go) => go && drawTwin()); else if (demo.twin === mine) endDemo() }) // the camera is on its way while the last of it is made ready
}
function drawTwin() {
  if (!demo.twin) return
  const b = byId[demo.id], l = live(b.id)
  set(twin.querySelector('.above'), `<h3><i${feed.recordedAt ? ' class="recorded"' : ''}></i>${tr(feed.recordedAt ? 'recordedStatus' : ON_BRIDGE ? 'nowStatus' : 'liveStatus', { status: words(l, b.name.replaceAll(' ', '&nbsp;')).say.replace(/\.$/, '') })}</h3>`)
  const rec = demo.rec
  if (ON_BRIDGE) { // the real bridge plays the lift again, plainly marked as a replay, with the clock of that morning running
    set(twin.querySelector('.below h3'), rec ? tr('replayTitle', { name: title(rec.ship.name) }) : tr('sampleTitle'))
    set(twin.querySelector('.below p'), !sample.on ? tr('oneMoment') : rec ? tr(still ? 'replayStamp' : 'replayFast', { stamp: tr('replayClock', { time: clock.format(sample.clock ?? Date.parse(rec.start)), date: DAY.format(new Date(rec.start)) }) }) : tr(still ? 'stillMoment' : 'spedUp'))
    twin.setAttribute('aria-label', rec ? tr('replayLabel') : tr('sampleLift'))
  } else {
  set(twin.querySelector('.below h3'), rec ? tr('replayReflection', { name: title(rec.ship.name) }) : tr('sampleReflection')) // what it is, then the real ship
  set(twin.querySelector('.below p'), !sample.on ? tr('oneMoment') : rec ? tr(still ? 'replayStamp' : 'replayFast', { stamp: STAMP.format(new Date(rec.start)) }) : tr(still ? 'stillMoment' : 'spedUp'))
  twin.setAttribute('aria-label', rec ? tr('reflectionLabel') : tr('sampleLift'))
  }
}
addEventListener('pagehide', endDemo)
document.addEventListener('visibilitychange', () => { if (document.hidden) endDemo() })
function push() {
  if (!ok) return redraw()
  if (demo.twin && live(demo.id)?.status !== 'open') leaveTwin() // something real is happening here: that comes first
  for (const b of bridges.list) bridges.setStatus(b, shown(b.id)?.status ?? 'unknown')
  const boats = feed.boatsLive ? new Map(feed.boats) : new Map()
  if (demo.boat) { for (const [k, v] of boats) if (Math.abs(v.s - byId[demo.id].s) < 1700) boats.delete(k); boats.set(DEMO_SHIP, demo.boat) }
  fleet.sync(boats)
  if (follow && !boats.has(follow)) goWhole(); else redraw() // the ship being followed has left: step back to the whole canal
}

// ---------------------------------------------------------------- run
let drawn = ''
const shape = () => `${stage.clientWidth} ${stage.clientHeight} ${devicePixelRatio}`
function resize() {
  measure(); forgetSizes(); resetPace()
  if (!ok) return showPoster()
  pace.best = ratio = finest(); pace.floor = ratio * (phone && matchMedia('(pointer: coarse)').matches ? 0.7 : 0.85)
  const w = SW, h = SH
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); drawn = shape(); camera.aspect = w / h; heroCam.snap = true; track = story(byId[hero]); setTimeout(() => (heroCam.snap = false), 1200)
  if (demo.twin) endDemo()
  if (focus || follow || place_ || exploring) { const s = follow && fleet.ships.get(follow); target = focus ? bridgeShot(byId[focus], tour.on) : s ? shipShot(s, tour.on) : place_ ? lockShot(FLIGHTS.find((f) => f.id === place_), tour.on) : cam.dist > 2600 ? whole() : target }
}
function displayChanged() {
  try { resize() } catch (error) { fallback(error) }
}
function watchDensity() {
  const screen = matchMedia(`(resolution: ${devicePixelRatio}dppx)`)
  screen.addEventListener('change', () => { watchDensity(); displayChanged() }, { once: true })
}
watchDensity()
addEventListener('resize', () => { if (ok && shape() === drawn) measure(); else displayChanged() })
document.addEventListener('visibilitychange', () => { if (!document.hidden) displayChanged() })
addEventListener('pageshow', (e) => { if (e.persisted) displayChanged() })
let settled = false, started = false, seen = true, last = performance.now()
const eye = camera.position
const soon = (job, ms) => Promise.race([job, new Promise((r) => setTimeout(r, ms))])
/** The still that stands in until the live scene is ready. */
const poster = $('#poster')
let melting = null
function showPoster() {
  if (!failed && (q.has('noposter') || (scrollY > 40 && !held && roll.long()) || canalPage())) return
  const src = `/posters/${byId[hero].slug}-${body.dataset.light}-${narrow() ? (solo ? 'tall' : 'phone') : 'wide'}.webp`
  if (melting?.getAttribute('src') === src && !failed) return
  melting?.remove(); melting = null
  if (poster.getAttribute('src') === src) return
  if (failed) { poster.src = src; return }
  if (!poster.classList.contains('up')) { poster.onload = () => poster.classList.add('up'); poster.src = src; return }
  // the live feed has just said that another bridge is the one to show: one picture melts into the other
  const next = melting = new Image(); next.className = 'melt'; next.alt = ''; next.src = src
  next.decode().then(() => { if (melting !== next) return; poster.after(next); return next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 1 : 450, easing: 'ease-in-out' }).finished }).then(() => { if (melting === next) { poster.src = src; return poster.decode() } }).catch(() => { if (melting === next) poster.src = src }).finally(() => { if (melting === next) melting = null; next.remove() })
}
// Keep the answer usable even if the renderer never makes it through its first frame.
let was = null, gone = false // where the visitor was when the picture went, and whether the graphics chip has been reported lost
function fallback(error) {
  if (failed) return
  was = { hero, focus, ship: follow, place: place_, exploring, pose: exploring && !focus && !follow && !place_ ? Object.fromEntries(KEYS.map((k) => [k, k === 'az' ? cam.az + free.az : k === 'el' ? clamp(cam.el + free.el, 0.4, 82) : cam[k]])) : null, y: scrollY, light: dusk ? lightNow() : body.dataset.light, when: performance.now() }
  if (error) console.warn('Canal scene', error)
  stats.failed?.(error?.message || String(error ?? 'no 3D'))
  roll.hold(); eager(false)
  failed = true; ok = false; navigation++; wanted = exploring = tour.on = false
  const id = focus ?? (!lifted && Object.hasOwn(byId, restore?.focus) ? restore.focus : hero)
  focus = follow = place_ = null; endDemo()
  moving = null; body.classList.remove('loading', 'moving', 'unveiled', 'at-map', 'past', 'focused', 'exploring', 'touring', 'chosen', 'ship-near')
  body.classList.add('nogl'); labels.hidden = true
  if (dusk) { body.dataset.light = lightNow(); dusk = null }
  for (const el of tellers) el.style.removeProperty('--pp')
  const link = document.querySelector(`.hero a[href="#bridges"], .hero .actions a[href="${href('/bridges/')}"]`) ?? document.createElement('a')
  link.href = href('/bridges/'); link.textContent = tr('openMap'); link.classList.remove('cue'); link.classList.add('line')
  if (!link.isConnected) $('.hero .more').append(link)
  setHero(id, false); redraw()
  if (started) renderer.setAnimationLoop(null)?.catch(() => {})
}
const restore = history.state?.seaway
if (restore) try { history.replaceState({ ...history.state, seaway: null }, '') } catch {}
/** The graphics chip has let go. The drawing often trips over that a moment before it is announced, so a picture given up in the last few seconds counts too. */
function lost(info) {
  if (gone || (failed && performance.now() - was.when > 8000)) return
  gone = true; fallback()
  stats.failed?.(`graphics lost: ${info?.reason ?? ''} ${info?.message ?? info?.type ?? ''}`)
  if (q.has('fps') || (phone && !roll.atTop())) return
  const at = Date.now(), { when, ...place } = was, seaway = { ...place, at, gl: !!renderer?.backend?.isWebGPUBackend && !lifted }
  // Only reload if the next document can tell that we already tried.
  let previous = restore?.at ?? 0
  try { previous = Math.max(previous, Number(sessionStorage.getItem('lostAt')) || 0) } catch {}
  if ((restore && !lifted) || at - previous < 60000) return
  try {
    history.replaceState({ ...history.state, seaway }, '')
    if (history.state?.seaway?.at !== at) return
  } catch { return }
  try { sessionStorage.setItem('lostAt', String(at)) } catch {}
  setTimeout(() => {
    if (history.state?.seaway?.at !== at) return
    if (phone && !roll.atTop()) return history.replaceState({ ...history.state, seaway: null }, '')
    location.reload()
  }, 600)
}
function deadline(job, ms) {
  let timer
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Scene timed out')), ms) })
  return Promise.race([job, timeout]).finally(() => clearTimeout(timer))
}
const FIRST = ['gate_2', 'reeds_0', 'dogwood_0', 'row_0', 'house_a_0', 'house_b_0', 'house_d_0', 'barn_2', 'mill_2', 'bollard_9', 'ladder_2', 'lamp_2', 'lockhouse_2', 'sedan_0', 'suv_0', 'van_0', 'pickup_0', 'truck_0']
async function initScene() {
  if (!q.has('full') && (navigator.connection?.saveData || (navigator.deviceMemory ?? 8) <= 2)) return fallback()
  canvas.addEventListener('webglcontextlost', lost)
  if (lean) { fetchSpan(byId[hero].model); model('spans/skyway-static_0'); for (const name of FIRST) model(`props/${name}`); if (!q.has('fine')) fetchForest(true, !winter) }
  avoidTransient()
  renderer = stats.renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true, depth: false, stencil: false, forceWebGL: q.get('gl') === '2' || !!restore?.gl, trackTimestamp: q.has('prof') })
  renderer.onDeviceLost = lost
  const metadata = prepareFleet()
  await deadline(renderer.init(), 15000);
  if (failed) return
  attend(renderer)
  renderer.backend.device?.lost?.then(lost)
  const shrunk = shrinkers(), sketched = sketchSky()
  await build(shrunk)
  if (failed) return
  Object.assign(stats, { rays, fleet, bridges, land, water, sample })
  await metadata
  await sketched
  await shrunk
  if (failed) return
  ok = true; applyLight(); resize(); push()
  p = pp = progress(); update(0.016, performance.now(), pp); askFor(everything())
  if (restore) {
    scrollTo({ top: restore.y, behavior: 'instant' }); measure()
    if (restore.exploring) explore(true, false)
    if (Object.hasOwn(byId, restore.focus)) { asked_(); aim(bridgeShot(byId[restore.focus], false), { bridge: restore.focus }); redraw() }
    else if (FLIGHTS.some((f) => f.id === restore.place)) { asked_(); goPlace(restore.place) }
    else if (restore.ship != null) { const t0 = performance.now(), wait = setInterval(() => { if (fleet.ships.has(restore.ship)) { clearInterval(wait); asked_(); goShip(restore.ship) } else if (performance.now() - t0 > 20000) clearInterval(wait) }, 400) }
    else if (restore.pose) { target = { ...restore.pose }; Object.assign(cam, restore.pose) }
  }
  if (settled) await begin()
}
/** Fetch what the first picture needs, prepare its shaders, and only then bring it up. */
async function begin() {
  if (!ok || started) return
  started = true; showPoster();
  p = pp = progress(); update(0.016, performance.now())
  const arriving = setInterval(() => { if (!ok) return clearInterval(arriving); if (!lifted) update(0.016, performance.now(), pp); askFor(everything(), [null], false, phone && !lifted) }, 80)
  let mine
  try { [mine] = (await soon(Promise.allSettled([bridges.ready(hero), land.dress(BRIDGES.findIndex((b) => b.id === hero)), fleet.ready(), land.ready()]), 8000)) ?? [] } catch (error) { clearInterval(arriving); throw error }
  if (mine?.status === 'rejected') { clearInterval(arriving); return fallback(mine.reason) }
  if (!ok) return
  update(0.016, performance.now())
  await soon(Promise.allSettled([fleet.ready(), land.ready()]), 4000)
  if (!ok) return
  const quick = !still && !q.has('whole'), back = quick ? setAside() : null
  try { await deadline(quick ? warmCore() : warm(), 20000) } catch (error) { clearInterval(arriving); throw error }
  if (!ok) return
  veiled = quick
  keepAhead(); last = performance.now(); await renderer.setAnimationLoop(frame)
  if (!quick) for (let i = 0; i < 3 && ok; i++) await new Promise(requestAnimationFrame)
  if (!ok) return
  await soon(renderer.backend.device?.queue.onSubmittedWorkDone() ?? 0, 9000)
  if (!ok) return
  lifted = performance.now(); manners.live = true; redraw()
  const rest = (quick ? soon(finish(back).catch(() => {}), 30000) : Promise.resolve()).finally(() => clearInterval(arriving))
  if (quick) { addEventListener('scroll', unveilEarly, { passive: true }); rest.then(() => unveil()); unveilEarly() } else unveil()
  roll.ready(); if (phone && !held && !exploring && location.hash === '#map' && roll.long() && roll.atTop()) scrollTo({ top: mapTop(), behavior: 'instant' })
  rest.then(() => {
    if ((!phone || q.has('fine')) && finest() > 1.15 && !navigator.connection?.saveData) setTimeout(() => (window.requestIdleCallback ?? setTimeout)(() => ok && finerForest(renderer, resend).catch(() => {}), { timeout: 4000 }), 3500) // twigs four times as fine, for a sharp screen
    if (ok) setTimeout(() => stock().catch(fallback), 1500)
  })
}
const faded = () => Promise.allSettled($('#view').getAnimations().map((a) => a.finished))
async function coverStill() { await faded(); if (ok && !body.matches('.loading, .moving')) body.classList.add('unveiled') }
function unveil(early = false) {
  if (!ok) return
  veiled = false; eager(false); goLive(); removeEventListener('scroll', unveilEarly)
  if (early) body.classList.add('swift')
  body.classList.remove('loading'); redraw(); coverStill()
}
const unveilEarly = () => { if (veiled && scrollY > 4) unveil(true) }
function mainParts() {
  const core = new Set(), keep = (o) => o?.traverse?.((x) => core.add(x))
  keep(water.group); keep(land.gates)
  for (const b of bridges.list) for (const v of Object.values(b)) if (v?.isObject3D) keep(v)
  land.group.traverse((x) => { if (/^(land|forest|tree shadows)$/.test(x.name)) keep(x) })
  return core
}
function askFor(look, poses = [null], later = false, first = false) {
  const at = { p, pp }, core = mainParts(), order = [[], [], []]
  for (const [i, x] of poses.entries()) {
    if (x !== null) { p = pp = x; settledIn = false; update(0.016, performance.now(), x) }
    const walk = (o, up) => {
      const shown = up && o.visible
      if (!shown && !(later && o.userData.soon?.())) return
      if (drawable(o) && o.layers.test(look.layers) && o.material.userData?.ready?.() !== false) order[i || !shown ? 2 : core.has(o) ? 0 : 1].push(o)
      for (const c of o.children) walk(c, shown)
    }
    walk(scene, true)
  }
  if (poses.some((x) => x !== null)) { p = at.p; pp = at.pp; settledIn = false; update(0.016, performance.now(), at.pp) }
  return Promise.all((first ? order.slice(0, 1) : order).map((list) => ask(scene, look, scenePass.renderTarget, scenePass.getMRT(), list)))
}
let seer = null
const everything = () => { seer ??= camera.clone(); seer.copy(camera, false); seer.layers.enable(31); return seer }
/** On a first visit the houses, props, ships and the mirror in the water wait their turn, so the opening picture can move within a few seconds. They join it as their shaders are ready. */
function setAside() {
  const core = mainParts(), moved = []
  scene.traverse((x) => {
    if (!(x.isMesh || x.isSprite || x.isPoints || x.isLine) || core.has(x) || x.parent === scene || x.renderOrder === -100) return
    const seen = x.layers.test(camera.layers)
    if (!seen && !x.layers.test(key.shadow.camera.layers)) return
    moved.push([x, x.layers.mask]); x.layers.set(seen ? 31 : 29)
  })
  water.mirror(false)
  return () => { for (const [x, mask] of moved) x.layers.mask = mask }
}
/** One whole picture, with the renderer aimed where a picture expects it, whatever a preparation left behind. */
function drawOnce() { renderer.setRenderTarget(null); renderer.setMRT(null); key.shadow.needsUpdate = true; paintAir(renderer, camera); pipeline.render() }
const casts = (mask) => draft(() => { const sees = key.shadow.camera.layers.mask; key.shadow.camera.layers.mask = mask; try { sunShadow.updateShadow({ renderer, scene, camera }) } finally { key.shadow.camera.layers.mask = sees } })
const fullPicture = () => { freshSky(); drawOnce() }
async function warmCore() {
  const at = { p, pp }
  p = pp = at.pp; settledIn = false; shade.due = true; update(0.016, performance.now(), at.pp)
  eager(true)
  askFor(camera); await soon(Promise.allSettled([inked, noise, allWritten()]), 6000)
  if (!ok) return
  rest()
  await complete(fullPicture, performance.now() + 12000)
  if (!ok) return
  p = at.p; pp = at.pp; settledIn = false; shade.due = true; update(0.016, performance.now())
}
let hush = 0
async function quietly(job) {
  if (hush++ === 0 && ok && lifted) await renderer.setAnimationLoop(null)
  try { return await job() } finally { if (--hush === 0 && ok && lifted) { resetPace(); await renderer.setAnimationLoop(frame) } }
}
const mirrored = () => queue(() => {
  const was = []
  scene.traverse((o) => { if (drawable(o) && (o.frustumCulled || (!o.visible && o.userData.soon?.()))) { was.push([o, o.visible, o.frustumCulled]); o.frustumCulled = false; if (o.userData.soon?.()) o.visible = true } })
  try { return water.prime(renderer, scene, camera) } finally { for (const [o, visible, frustumCulled] of was) { o.visible = visible; o.frustumCulled = frustumCulled } }
})
async function arrive() {
  const at = { p, pp }, poses = [...new Set(held || still ? [at.pp] : [0, 1, at.pp])]
  await renderer.setAnimationLoop(null)
  water.mirror(false); eager(true); goLive(false)
  try {
    const jobs = [askFor(camera, poses, true)]
    for (const x of poses) {
      if (!ok) return
      p = pp = x; settledIn = false; shade.due = true; update(0.016, performance.now(), x)
      if (sunShadow?.shadowMap) try { jobs.push(casts(key.shadow.camera.layers.mask)) } catch {}
    }
    p = at.p; pp = at.pp; settledIn = false; shade.due = true; update(0.016, performance.now())
    await Promise.allSettled(jobs); if (ok) await mirrored().catch(() => {})
  } finally { eager(false); goLive(); water.mirror(true) }
  if (ok) await complete(fullPicture)
}
/** Then everything set aside, seen from the opening view and from the end of the fly-out by a camera nothing else uses, so nothing is drawn before it is ready. */
function rest() {
  const poses = [...new Set(held ? [pp] : [pp, 0, 1])]
  askFor(everything(), poses, true)
  if (sunShadow?.shadowMap) try { casts(key.shadow.camera.layers.mask | (1 << 31) | (1 << 29)) } catch {}
}
async function finish(back) {
  try {
    await askFor(everything(), [...new Set(held ? [pp] : [pp, 0, 1])], true)
    if (!ok) return
    back()
    await mirrored().catch(() => {})
    if (!ok) return
    water.mirror(true)
    if (veiled) await complete(() => { update(0.016, performance.now(), pp); fullPicture() })
  } finally { eager(false) }
}
const frames = window.requestAnimationFrame
const eager = (on) => { const once = new WeakSet(); window.requestAnimationFrame = on ? (job) => { if (once.has(job)) return frames.call(window, job); once.add(job); breathe().then(() => job(performance.now())); return 0 } : frames }
/** Draw the scene from every point the fly-out passes through, so that no shader, model or picture is met for the first time on the way. */
async function warm() {
  const at = { p, pp }, stops = held || still ? [0] : [0, 1], until = performance.now() + 14000
  water.mirror(true); eager(true)
  try {
    await soon(Promise.allSettled([askFor(everything(), [...new Set([at.pp, ...stops])], true), inked, noise]), 12000)
    for (const x of [...new Set([...stops, at.pp])]) { if (!ok) return; p = pp = x; settledIn = false; shade.due = true; update(0.016, performance.now(), x); await complete(fullPicture, until) }
  } finally { eager(false) }
  p = at.p; pp = at.pp; settledIn = false; shade.due = true; update(0.016, performance.now())
}
/** Everything the sample lift needs, ready before it is asked for. */
const practised = (rec) => soon(Promise.all([sample.cast(rec), water.rehearse(renderer, scene)]), 7000)
/** Then, while someone is reading, quietly paint the other lights' skies and fetch the close-up models they might fly to next. */
async function stock() {
  for (const name in skies) { await new Promise((r) => setTimeout(r, 300)); if (!ok) return; picture(name) }
  const order = [...BRIDGES].sort((a, b) => Math.abs(a.u - byId[hero].u) - Math.abs(b.u - byId[hero].u))
  for (const b of order.slice(0, 1)) { if (!ok) return; await Promise.allSettled([bridges.ready(b.id), land.dress(BRIDGES.indexOf(b))]); await new Promise((r) => setTimeout(r, 250)) }
  if (!held) for (const s of [...fleet.ships.values()].filter((s) => landFor && s.u > landFor[0] && s.u < landFor[1]).sort((a, b) => b.L - a.L).slice(0, 5)) { if (!ok) return; await fleet.detail(s, phone ? 1 : 2); await new Promise((r) => setTimeout(r, 250)) }
}
const stats = (window.__seaway = { fps: 0, rays, heroSides: (id) => { const b = byId[id], a = heroShot(b, false), c = heroShot(b, true); return { near: [a.hidden, outward(b, a.shot)], far: [c.hidden, outward(b, c.shot)], now: heroCam.far, status: live(id)?.status } }, shot: (o) => { heroCam.pin = { ...heroCam.pin, ...o }; track.slice(0, 1).forEach((k) => Object.assign(k[1], o)) } /* a staged photograph pins the camera, so the fit cannot ease it away */, look: (n, o) => { Object.assign(LOOK[n], o); body.dataset.light = n; if (ok) applyLight() }, haze: (v) => (clear = v), grain: (v) => (dust.value = v), square: () => (settledIn = false), calm: () => { feed.bridges.forEach((b) => Object.assign(b, { status: 'open', boats: [] })); feed.boats.clear(); push() }, say: (id, status) => { const b = feed.bridges.get(id); if (b) { Object.assign(b, { status }); const m = bridges.list.find((x) => x.id === id); m.first = true; push() } }, cam, feed, go, goShip, goWhole, renderer, scene, camera, runDemo, runTwin, sample, fleet, bridges, free, setHero, explore, land, water, pass: (v) => (p = pp = v), target: () => target, track: () => track, otherSide: () => { const b = byId[hero], s = heroShot(b, (heroCam.far = !heroCam.far)).shot; heroCam.since = performance.now(); heroCam.goal = s; Object.assign(heroCam.now, s); heroCam.v = {}; track = story(b); return heroCam.far }, path: (x) => {
  p = pp = x; flight = null; moveCamera(0, lifted / 1000, true)
  const b = byId[hero], half = b.span / 2 + 6, ground = bankY(b.u), climb = FLIGHTS.find((f) => f.up > 5 && f.from > b.u + 40 && f.from < b.u + 700), at = (u, lat, y) => { const q = pose(u, lat, {}); return new THREE.Vector3(q.x, y * size.rise, q.z).project(camera).toArray() }
  return { pos: camera.position.toArray(), dir: new THREE.Vector3(0, 0, 0.5).unproject(camera).sub(camera.position).normalize().toArray(), cam: { ...cam }, water: waterY(cam.u) * size.rise, a: at(b.u, -half, ground + tall[b.kind]), b: at(b.u, half, ground + tall[b.kind]), deck: at(b.u, 0, ground), gate: climb && at(climb.from, 0, waterY(climb.from)), mid: climb && at(climb.u, 0, waterY(climb.u)), top: climb && at(climb.to, 0, waterY(climb.to)), ships: [...fleet.ships.values()].filter((s) => s.here > 0.5 && Math.abs(s.u - b.u) < 3000).map((s) => [s.id, ...s.group.position.clone().project(camera).toArray()]) }
} })
const tellers = [...document.querySelectorAll('.hero, .caption')]
let told = -1
/** Everything that moves, worked out for this moment. */
function update(dt, now, at) {
  p = at ?? progress()
  if (at === undefined) {
    if (Math.abs(pp - told) > 0.0002) { told = pp; for (const el of tellers) el.style.setProperty('--pp', pp.toFixed(4)) }
    const atMap = exploring || (p > MAP_AT - 0.06 && pp > MAP_AT) // the panels arrive with the camera, not ahead of it
    if (demo.id && (demo.map ? !atMap || focus !== demo.id : atMap || p > 0.075)) endDemo()
    body.classList.toggle('past', pp > 0.15 || exploring)
    body.classList.toggle('focused', (pp > 0.18 || exploring) && cam.dist < 5200) // the land runs up under the menu, which then needs something behind it
    if (atMap !== body.classList.contains('at-map')) { body.classList.toggle('at-map', atMap); boxAt = 0; if (!atMap && (focus || follow || place_)) { focus = follow = place_ = null; tour.on = false; fly(along(p, {}), 1.6); redraw() } }
  }
  const s = follow && fleet.ships.get(follow)
  if (s && Number.isFinite(s.u)) target.u = s.u
  if (at === undefined) duskTick(dt)
  tourTick(at === undefined ? dt : 0); heroTick(dt); moveCamera(dt, now / 1000, at !== undefined)
  const ships = [...fleet.ships.values()]
  for (const b of bridges.list) b.under = ships.some((s) => s.L > 60 && Math.abs(s.u - b.u) < s.L / 2 + 5)
  bridges.update(dt, now / 1000, cam.u, cam.dist, size.k, size.rise)
  fleet.update.rise = size.rise; fleet.update(dt, size.k, eye, { s: uToS(cam.u), u: cam.u, close: 1 - smooth(700, 1500, cam.dist), keep: follow, low: bridges.list.filter((b) => DOWN.has(b.status)) })
  land.focus(cam.u, cam.dist < 1300); land.work(dt, ships, size.k > 1.3, camera, cam.dist); water.update(cam.u, cam.dist, size.rise, ships, eye); sea.value = water.level()
  const way_ = bridges.list.skyway; if (way_) skywayAt.value.w = (way_.visible = size.k < 1.6 && Math.abs(cam.u - way_.userData.u) < sight.value + cam.dist + 900 && !!landFor && way_.userData.u > landFor[0] && way_.userData.u < landFor[1]) ? 1 : 0
  if (at === undefined) body.classList.toggle('ship-near', cam.dist < 700 && ships.some(behindWords))
  const seen = ships.filter((s) => s.here > 0.5); gulls(dt, seen, cam.dist, body.dataset.light === 'night')
  const home_ = BRIDGES.reduce((a, b, i) => (Math.abs(b.u - cam.u) < Math.abs(BRIDGES[a].u - cam.u) ? i : a), 0); smoke.update(seen, cam.dist, Math.abs(BRIDGES[home_].u - cam.u) < 520 ? home_ : -1, land.homesAt)
  scene.updateMatrixWorld()
}
/**
 * Keeps the picture smooth on any machine. It watches how evenly frames reach the screen: if too many are late it draws a little
 * less finely, and if the machine then proves it has time to spare it goes back up. On a very fast screen that the machine cannot
 * quite keep up with, an even 60 looks better than an uneven 80.
 */
function keepPace(gap, now) {
  if (q.has('dpr')) return
  pace.gaps[pace.n++] = gap
  if (pace.n < 60) return
  pace.n = 0
  const g = pace.gaps.slice().sort(), want = pace.screen * pace.stride
  const mean = g.reduce((a, x) => a + x, 0) / g.length
  stats.late = g.filter((x) => x > want * 1.5).length / g.length
  pace.crawl = ratio <= pace.floor + 0.01 && g[30] > 45 ? pace.crawl + 1 : 0
  if (pace.crawl === 3) body.classList.add('slow')
  const below60 = mean > 18 && g[50] > 18
  if (pace.stride === 2) {
    if (below60 || now >= pace.probe) {
      pace.stride = 1; pace.beat = 0; pace.slow = pace.smooth = 0
      pace.retry = Math.min(120000, pace.retry * 2)
    }
    return
  }
  // Only skip ticks on a display that can still deliver at least sixty pictures.
  if (!below60 && pace.screen <= 8.6 && stats.late > 0.1) {
    pace.stride = 2; pace.probe = now + pace.retry; pace.slow = pace.smooth = 0
    return
  }
  if (below60 && pace.busy < 12.5) {
    pace.smooth = 0; pace.slow ||= now
    if (now - pace.slow < 4000 || ratio <= pace.floor) return
    ratio = Math.max(pace.floor, +(ratio - 0.15).toFixed(4))
    if (pace.tried) { pace.wait = Math.min(120000, pace.wait * 2); pace.tried = false }
  } else {
    pace.slow = 0
    if (mean > 17.2 || g[58] > 20 || flight) pace.smooth = 0
    else pace.smooth ||= now
    if (!pace.smooth || now - pace.smooth < pace.wait || ratio >= pace.best) return
    ratio = Math.min(pace.best, +(ratio + 0.15).toFixed(4)); pace.tried = true
  }
  pace.slow = pace.smooth = 0; renderer.setPixelRatio(ratio)
}
function frame(stamp) {
  if (!ok) return
  try {
    if (!seen || document.hidden || veiled || (held && sy > SH)) { if (last) resetPace(); return }
    const now = stamp ?? performance.now(), tick = now - pace.previous
    if (tick > 400 && pace.previous) resetPace()
    // Observe every animation callback, including ones we skip. Otherwise 60 Hz can look like 120 forever.
    if (pace.previous && tick > 0) {
      pace.ticks[pace.count++] = tick
      if (pace.count === 60) {
        pace.count = 0; pace.screen = clamp(pace.ticks.slice().sort()[6], 1000 / 240, 1000 / 60)
        if (pace.stride === 2 && pace.screen > 8.6) { pace.stride = 1; pace.n = pace.beat = 0 }
      }
    }
    pace.previous = now
    if (pace.stride === 2 && (pace.beat ^= 1)) return
    const gap = now - last, began = performance.now()
    if (last && gap > 0 && gap <= 400) {
      stats.fps += (1000 / gap - stats.fps) * 0.05; stats.tally?.(gap); keepPace(gap, now)
    }
    const dt = last && gap <= 400 ? clamp(gap / 1000, 0, 0.1) : 0
    last = now; drawFrame(dt, now)
    pace.busy += (performance.now() - began - pace.busy) * 0.06
  } catch (error) { fallback(error) }
}
function drawFrame(dt, now) {
  if (!ok) throw Error('Scene unavailable')
  shade.due = !(shade.tick++ & 1)
  demo.tick?.(dt)
  replayLook.value += ((ON_BRIDGE && demo.twin && sample.on ? 1 : 0) - replayLook.value) * (1 - Math.exp(-dt * 2.4)) // cooler and quieter while a replay plays
  if (ON_BRIDGE && demo.twin && sample.rec) { const ck = twin.querySelector('.clock'), at = sample.clock; if (ck && at) { const now_ = clock.format(at); if (ck.textContent !== now_) ck.textContent = now_ } }
  update(dt, now)
  sample.hold() // a replay on the real bridge wins over the live state it was just given
  key.shadow.needsUpdate = shade.due || EVERY_SHADOW
  const target = renderer.getRenderTarget(), mrt = renderer.getMRT(), held_ = target !== null || mrt !== null
  if (held_) { renderer.setRenderTarget(null); renderer.setMRT(null) }
  try { paintAir(renderer, camera); pipeline.render() } finally { if (held_) { renderer.setRenderTarget(target); renderer.setMRT(mrt) } }
  drawLabels(now)
  if (stats.shutter) { const done = stats.shutter; stats.shutter = null; canvas.toBlob(done, 'image/png') }
}
/** Open the page with ?fps to watch how smoothly it is drawing. */
if (q.has('fps')) {
  const el = document.createElement('output'), seen_ = [], all = { n: 0, late: 0 }; el.className = 'meter'; body.append(el)
  const notes = []
  const note = (text) => { notes.push(text); el.textContent = notes.join(' / ') }
  stats.failed = note
  try {
    const before = sessionStorage.getItem('open')
    if (before) note(`page was closed by the browser at ${before}`)
    setInterval(() => sessionStorage.setItem('open', `${Math.round(scrollY)} px, ${Math.round(performance.now() / 1000)} s, ${lifted ? '3D on' : '3D loading'}`), 500)
    addEventListener('pagehide', () => sessionStorage.removeItem('open'))
  } catch {}
  stats.reset = () => { seen_.length = all.n = all.late = 0; if (!notes.length) el.textContent = '' }
  stats.tally = (gap) => { if (gap > 400) return; seen_.push(gap); all.n++; if (gap > pace.screen * pace.stride * 1.5) all.late++ }
  setInterval(() => { if (!seen_.length) return; const g = seen_.splice(0), ms = g.reduce((a, b) => a + b, 0) / g.length; el.textContent = [...notes, tr('frameStats', { count: Math.round(1000 / ms), slowest: Math.round(Math.max(...g)), late: all.late, total: all.n, detail: ratio.toFixed(2) }), renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL'].join(' / ') }, 1000)
}
/** Take a clean picture of the scene, without grain, and send it to the receiver. Used to make posters and page photographs. */
stats.snap = async (name) => { dust.value = 0; const blob = await new Promise((r) => (stats.shutter = r)); dust.value = 0.022; await fetch(`http://127.0.0.1:4174/?name=${name}`, { method: 'POST', body: blob }); return blob.size }
async function timed(job) {
  if (!ok || !lifted) throw Error('Scene unavailable')
  await renderer.setAnimationLoop(null)
  try { return await job() }
  finally { resetPace(); if (ok) await renderer.setAnimationLoop(frame) }
}
/** Design check: milliseconds of script and of graphics per frame. Open with ?prof. */
stats.bench = (n = 40) => timed(async () => {
  let cpu = 0, gpu = 0
  for (let i = 0; i < n + 5; i++) {
    const t = performance.now(); drawFrame(0.016, t); const c = performance.now() - t
    const g = (await renderer.resolveTimestampsAsync('render')) ?? 0
    if (i >= 5) { cpu += c; gpu += g }
    await new Promise((r) => setTimeout(r, 4))
  }
  return { cpu: +(cpu / n).toFixed(1), gpu: +(gpu / n).toFixed(1), px: ratio }
})
stats.flat = (n = 40) => timed(async () => { // back to back, with nothing waiting for the screen
  const done = () => renderer.backend.device?.queue.onSubmittedWorkDone() ?? Promise.resolve()
  for (let i = 0; i < 4; i++) { drawFrame(0.016, performance.now()); await done() }
  const t = performance.now()
  for (let i = 0; i < n; i++) { drawFrame(0.016, performance.now()); await done() }
  return +((performance.now() - t) / n).toFixed(1)
})
// Last of all, when everything above is in place: the live feed can answer at once.
startLight(restore?.light)
onLight((name, turning) => {
  if (!turning && ok) try { applyLight() } catch (error) { fallback(error) }
  if (!lifted || failed) showPoster()
  redraw()
})
whenLive((name) => { if (!(lifted && ok && seen && !document.hidden && stage.getBoundingClientRect().bottom > innerHeight * 0.4)) return false; relight(name); return true })
const asked = solo ?? q.get('bridge')
body.classList.add('hero-live')
setHero(Object.hasOwn(byId, restore?.hero) ? restore.hero : BRIDGES.find((b) => b.slug === asked)?.id ?? feature(), false)
if (asked || restore || saved) knowHero()
onFeed(() => {
  if (!settled && feed.state !== 'loading') {
    settled = true
    if (!asked && !restore && !saved) setHero(feature(), false)
    knowHero()
  }
  try { push() } catch (error) { fallback(error) }
  if (ok && settled && !started) begin().catch(fallback)
})
setInterval(redraw, 15000)
new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) endDemo() }).observe(stage)
startFeed()
setTimeout(() => { settled = true; knowHero(); begin().catch(fallback) }, 2500)
initScene().catch(fallback)
