// Canal water. It is turbid and grey-green, as Lake Erie's is, with small wind ripples and a true mirror of the bridge and ship.
// A ship this heavy and this slow makes almost no waves: it leaves a long, smooth, paler slick, and a little churn at the stern.
import * as THREE from 'three/webgpu'
import { Fn, If, Loop, abs, dFdx, dFdy, fwidth, int, lights, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, cos, dot, exp, float, length, log2, mat3, max, min, mix, normalize, positionView, positionWorld, pow, reflect, reflector, screenCoordinate, sin, smoothstep, sqrt, transformNormalToView, vec2, vec3, vec4, uniform } from 'three/tsl'
import { LOCK_LEN, POOLS, TOP, U_END, halfWidth, pose, pushWidth } from './canal.js'
import { EDGE, FULL, LAKE, OUT } from './ground.js'
import { cut, night, pushed, shared, sharedList, soft, themed } from './kit.js'
import { cold, flipped, golden, skyMirrored, sunDir } from './sky.js'
import { bubbles, waves } from './waves.js'
import { queue } from './shaders.js'

const SHIPS = 4
const alike = (rf, outputs) => {
  const draw = rf.updateBefore.bind(rf)
  rf.updateBefore = (frame) => {
    const { renderer: r } = frame, at = rf.getRenderTarget(rf.getVirtualCamera(frame.camera)), render = r.render
    if (at.textures.length < 2) { const notes = at.texture.clone(); at.texture.name = 'output'; Object.assign(notes, { name: 'emissive', type: THREE.UnsignedByteType, generateMipmaps: false, minFilter: THREE.LinearFilter }); at.textures.push(notes) }
    r.render = (...a) => { const was = r.getMRT(); r.setMRT(outputs); try { return render.apply(r, a) } finally { r.setMRT(was) } }
    try { return draw(frame) } finally { r.render = render }
  }
}
export const wakeAt = sharedList(Array.from({ length: SHIPS }, () => new THREE.Vector4(1e6, 0, 0, 0)), 'vec4') // x, z, then which way it points: sine and cosine
export const wakeOf = sharedList(Array.from({ length: SHIPS }, () => new THREE.Vector4(1, 1, 0, 0)), 'vec4') // length, beam, how far its wake reaches, metres a second
const lampAt = sharedList([new THREE.Vector4(), new THREE.Vector4()], 'vec4') // the two status floods, down at the water's edge
export const breeze = shared(0.07) // how steep the ripples are, on average, out in the open
/** How far each train of ripples has run, as a share of its own pattern. Counted out here, where a number can be as long as it likes: on the
 *  graphics chip, seconds lose their fine detail once a page has been open for hours, and the water would begin to stutter. */
const TRAINS = [[37, 2.1], [23.3, 1.7], [9.1, 1.1], [5.7, 0.88], ...[0, 1, 2, 3, 4, 5, 6].map((n) => [2 ** n * 2.3, Math.sqrt(2 ** n * 2.3) * 0.4]), [1, 0.0016], [1, 0.0011], [1, 0.0034], [1, 0.0041], [1, 0.0011], [1, 0.0009]], beat = sharedList(TRAINS.map(() => 0), 'float')
const tick = () => { const t = performance.now() / 1000; TRAINS.forEach(([size, speed], i) => { beat.array[i] = ((t * speed) / size) % 1 }) }
/** For the sample lift: how still the canal is, from 0, as the wind has it, to 1, a looking glass; and how hard something is stirring it up. */
export const hush = shared(0), stir = shared(0)
const high = shared(0), mirror = shared(1), reachK = shared(1), pixels = shared(new THREE.Vector2(1440, 900))

/** `near` water has a mirror of its own. `glass` is the same water for when it lies still: a mirror as fine as the picture, in which everything stands about `across_` metres off. */
const across_ = shared(300), glassPixels = shared(new THREE.Vector2(1440, 900))
/** The ship in a lift played in the still water, which stands much nearer than `across_`: where she is and which way she points (x, z, sine, cosine), then half her length, half her beam, her height and the water's. */
export const twinAt = shared(new THREE.Vector4(1e6, 0, 0, 1)), twinOf = shared(new THREE.Vector4(1, 1, 1, 0))
function surface(near, outer = false, glass = false) {
  const m = new THREE.MeshPhysicalNodeMaterial({ transparent: true, metalness: 0 })
  const at = positionWorld.xz, calm = attribute('calm', 'float')
  m.positionNode = pushed()

  // ---- wind. Gusts roughen the small ripples first, and leave smooth patches between them.
  const g1 = soft(at.div(920).add(vec2(beat.element(11), beat.element(12).negate()))), g2 = soft(vec2(at.x.mul(0.5), at.y).div(310).add(vec2(beat.element(13), beat.element(14))))
  const gust = smoothstep(0.3, 0.72, g1.r.mul(0.45).add(g2.g.mul(0.4)).add(g2.a.mul(0.15))).mul(0.92).add(0.08).mul(calm).mul(smoothstep(-2, 9, attribute('edge', 'float')).mul(0.55).add(0.45))

  // ---- what passing ships do to the surface. x, y: slope. then: smooth slick, churned and paler, foam, shelter beside the hull
  const wash = near ? Fn(() => {
    const bend = vec2(0).toVar(), slick = float(0).toVar(), milk = float(0).toVar(), froth = float(0).toVar(), lee = float(0).toVar(), hid = float(0).toVar(), gaze = normalize(at.sub(cameraPosition.xz)).toVar()
    const gx = dFdx(at).toVar(), gy = dFdy(at).toVar(), drifted = (size, by) => soft(by ? at.div(size).add(by) : at.div(size)).grad(gx.div(size), gy.div(size)) // how fine a picture to read is settled out here, before the ground it covers is divided up
    Loop(SHIPS, ({ i }) => {
      const s = wakeAt.element(i), d = wakeOf.element(i), rel = at.sub(s.xy).toVar(), V = d.w.max(0.02), half = d.x.mul(0.5), beam = d.y.mul(0.5)
      If(length(rel).lessThan(d.z), () => { // only as far as this ship's wake reaches: none, if it is tied up
        const sh = s.z, ch = s.w, along = rel.x.mul(sh).add(rel.y.mul(ch)).toVar(), across = rel.x.mul(ch).sub(rel.y.mul(sh)).toVar(), side = abs(across).toVar()
        const aft = half.sub(along).toVar(), astern = aft.sub(d.x).toVar(), v = V.div(3.2).min(1.5).toVar(), still = smoothstep(0.05, 0.6, V)
        const blunt = beam.mul(smoothstep(-1, 16, aft).mul(0.75).add(0.25)), hull = length(vec2(side.sub(blunt).max(0), abs(along).sub(half).max(0))).toVar()
        lee.assign(max(lee, exp(hull.negate().div(beam.mul(0.55)))))
        If(night.greaterThan(0.002), () => { // a lamp behind the ship leaves no glint on the water in front of it: how many metres of hull lie between the two?
        const [p, q] = [0, 1].map((j) => {
          const l = lampAt.element(j).xy, o = l.sub(s.xy), da = o.x.mul(sh).add(o.y.mul(ch)).sub(along).add(1e-4).toVar(), dc = o.x.mul(ch).sub(o.y.mul(sh)).sub(across).add(1e-4).toVar()
          const a1 = half.negate().sub(along).div(da), a2 = half.sub(along).div(da), c1 = beam.negate().sub(across).div(dc), c2 = beam.sub(across).div(dc)
          const inside = min(min(max(a1, a2), max(c1, c2)), 1).sub(max(max(min(a1, a2), min(c1, c2)), 0)).mul(length(vec2(da, dc)))
          return { aim: dot(gaze, normalize(l.sub(at))), shut: smoothstep(0.5, 7, inside) }
        })
        hid.assign(max(hid, p.aim.greaterThan(q.aim).select(p.shut, q.shut)))
        })
        // the propeller's race: broad, smooth, and slow to close over again
        const back = astern.max(0).toVar(), curl = drifted(64).r.sub(0.5).mul(beam.mul(0.7)).mul(smoothstep(10, 90, back)), wide = beam.mul(0.86).add(back.mul(0.045)).min(beam.mul(1.55))
        const race = smoothstep(wide, wide.mul(0.5), side.add(curl)).mul(smoothstep(-1.5, 9, astern)).mul(still).toVar()
        slick.assign(max(slick, race.mul(exp(back.div(V.mul(95).add(45)).negate()))))
        milk.assign(max(milk, race.mul(exp(back.div(V.mul(24).add(18)).negate()).mul(0.9).add(exp(back.div(V.mul(85).add(40)).negate()).mul(0.42))).mul(v.mul(1.5).min(1))))
        const jet = smoothstep(beam.mul(0.78), beam.mul(0.12), side.add(curl.mul(0.5))).mul(smoothstep(-1, 5, astern)).mul(exp(back.div(V.mul(13).add(6)).negate()))
        const lip = smoothstep(2.5, 0.2, hull).mul(smoothstep(30, 1, aft)).mul(smoothstep(-3.2, 0.5, aft)) // white water where the stem cuts in
        froth.assign(max(froth, jet.mul(0.9).add(lip.mul(0.95)).mul(v.mul(1.6).min(1)).mul(still)))
        const scum = drifted(38).toVar(), seam = smoothstep(0.75, 0.1, hull).mul(smoothstep(0.42, 0.66, scum.b.mul(0.6).add(scum.a.mul(0.4)))).mul(smoothstep(-1, 6, aft)).mul(smoothstep(-4, 2, astern).oneMinus()) // bubbles and scum that cling to the plating
        froth.assign(max(froth, seam.mul(0.5).mul(still)))
        // its boils: slow, round swellings
        const boil = drifted(150, vec2(beat.element(15), beat.element(16).negate()))
        bend.addAssign(vec2(boil.b, boil.a).sub(0.5).mul(race).mul(exp(back.div(V.mul(48).add(30)).negate())).mul(0.34).mul(v.mul(1.4).min(1)))
        // bow and stern waves. Their length is set by speed alone (a ship at canal speed makes waves about 4 m long).
        const k = float(14.7).div(V.mul(V).max(0.8)), w = float(6.28).div(k)
        for (const [a, off, size] of [[aft, 0.8, 1], [astern, 0.55, 0.7]]) {
          const b = a.max(0.01), c = side.sub(b.mul(0.3536)).sub(beam.mul(off)), spread = pow(w, 0.667).mul(pow(b, 0.333)).mul(0.8).add(1.2)
          const ridge = exp(c.div(spread).mul(c.div(spread)).negate()).toVar(), crest = cos(k.mul(b.mul(0.8165).add(side.mul(0.577)))).toVar(), e = ridge.mul(smoothstep(1, 14, a)).mul(pow(b.div(w).add(1), -0.34)).mul(exp(b.div(-300))).mul(crest).mul(v.mul(v).mul(1.7).min(1.5)).mul(0.15 * size)
          if (size === 1) froth.assign(max(froth, ridge.mul(smoothstep(0.1, 0.85, crest)).mul(smoothstep(2, 9, a)).mul(exp(b.div(-34))).mul(smoothstep(0.36, 0.64, scum.r.mul(0.6).add(scum.g.mul(0.4)))).mul(v.mul(1.5).min(1)).mul(0.72))) // the bow wave breaks as it peels away
          const sa = e.mul(-0.8165), sc = e.mul(0.577).mul(across.sign())
          bend.addAssign(vec2(sa.mul(sh).add(sc.mul(ch)), sa.mul(ch).sub(sc.mul(sh))))
        }
      })
    })
    return mat3(vec3(bend, slick), vec3(milk, froth, lee), vec3(hid, 0, 0))
  })().toVar() : null
  const slick = near ? wash.element(0).z : float(0), milk = near ? wash.element(1).x : float(0), froth0 = near ? wash.element(1).y : float(0), lee = near ? wash.element(1).z : float(0)

  // ---- ripples, in five sizes, each travelling at the speed waves of that length really do
  const puffy = gust.mul(slick.mul(0.82).oneMinus()).mul(lee.mul(0.5).oneMinus()).toVar()
  const layer = (train, deg, amp) => {
    const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), tile = TRAINS[train][0]
    const w = waves(vec2(at.x.mul(c).add(at.y.mul(s)).div(tile).sub(beat.element(train)), at.y.mul(c).sub(at.x.mul(s)).div(tile))).toVar()
    return { slope: vec2(w.x.mul(c).sub(w.y.mul(s)), w.x.mul(s).add(w.y.mul(c))).mul(amp), rough: w.z.sub(w.x.mul(w.x).add(w.y.mul(w.y)).mul(0.5)).max(0).mul(amp).mul(amp), h: w.w }
  }
  const big = [layer(0, 62, 0.34), layer(1, 118, 0.3)], small = [layer(2, 84, 0.46), layer(3, 131, 0.42)]
  if (near) { // the smallest ripples a pixel can still show, whatever the distance: this is what breaks a reflection into facets instead of smearing it
    const foot = fwidth(at.x).add(fwidth(at.y)).mul(0.5).max(0.004), step_ = log2(foot.mul(15)).max(0).min(5), lo = step_.floor(), k = step_.fract()
    const at_ = (n) => { const size = pow(2, n).mul(2.3), c = 0.342, s = 0.94, w = waves(vec2(at.x.mul(c).add(at.y.mul(s)).div(size).sub(beat.element(int(n.add(4.5)))), at.y.mul(c).sub(at.x.mul(s)).div(size))).level(0.6); return vec2(w.x.mul(c).sub(w.y.mul(s)), w.x.mul(s).add(w.y.mul(c))) }
    small.push({ slope: mix(at_(lo), at_(lo.add(1)), k).mul(0.62), rough: float(0.05) })
  }
  const wind = near ? hush.mul(-0.955).add(1).add(stir.mul(5.5)) : float(1)
  const add = (l, k) => l.map((x) => x[k]).reduce((a, b) => a.add(b)), soften = sqrt(puffy)
  const ripples = add(big, 'slope').mul(soften).add(add(small, 'slope').mul(puffy)).mul(breeze).mul(wind), slope = (near ? ripples.add(wash.element(0).xy) : ripples).toVar()
  const rough = add(big, 'rough').mul(puffy).add(add(small, 'rough').mul(puffy).mul(puffy)).mul(near ? 0.5 : 1).add(near ? 0 : 0.25).mul(breeze).mul(breeze).mul(wind.mul(wind)).add(near ? hush.mul(-0.0002).add(0.00022) : 0.00022).toVar() // the slope of everything too small to see

  const n = normalize(vec3(slope.x.negate(), 1, slope.y.negate())).toVar(), view = normalize(cameraPosition.sub(positionWorld)).toVar(), sigma = sqrt(rough).toVar()
  m.normalNode = transformNormalToView(n)
  m.receivedShadowPositionNode = positionWorld.add(vec3(slope.x, 0, slope.y).mul(near ? 34 : 0)) // each facet throws its own glint, so ripples fray the edges of a shadow
  m.roughnessNode = sqrt(sigma.mul(1.4142)).clamp(0.21, 0.6) // so the sun's glint spreads exactly as far as the ripples throw it
  // how much it mirrors: 2% looking straight down, nearly everything at a glance, a little less when it is rough (Bruneton 2010)
  const face = dot(n, view).clamp(0.001, 1), fresnel0 = pow(float(1).sub(face), float(5).mul(exp(sigma.mul(-2.69)))).div(pow(sigma, 1.5).mul(22.7).add(1)).mul(0.945).add(mix(float(0.036), float(0.075), golden)).toVar()
  const fresnel = near ? mix(fresnel0, max(fresnel0, 0.7), hush).toVar() : fresnel0 // a still canal in a story mirrors a little more than a real one would
  const r = reflect(view.negate(), n).toVar()
  let sky = skyMirrored(vec3(r.x, abs(r.y), r.z).normalize().toVar())

  if (near) {
    const image = glass ? reflector({ resolutionScale: 1, bounces: false, generateMipmaps: true, samples: 4 }) : reflector({ resolutionScale: 0.5, bounces: false, depth: true, generateMipmaps: true }), depth = glass ? null : image.getDepthNode()
    image.target.rotateX(-Math.PI / 2); m.userData.mirror = image.target; m.userData.image = image
    const here = positionView.z.negate(), ray = length(positionView).div(here), FAR = 260
    /** Where in the mirror to look for whatever lies `d` metres along a bounced ray. */
    const seek = (dir, d) => { const q = cameraProjectionMatrix.mul(vec4(positionView.add(cameraViewMatrix.mul(vec4(dir.x, abs(dir.y).negate(), dir.z, 0)).xyz.mul(d)), 1)).toVar(); return vec2(q.x.div(q.w).mul(-0.5).add(0.5), q.y.div(q.w).mul(-0.5).add(0.5)) }
    /** How far the bounced ray really goes before it meets something. */
    const reach = (spot) => { const z = float(depth.sample(spot)).toVar(); return z.greaterThan(0.99995).select(float(FAR), float(1).div(float(1).div(here).sub(z.div(reachK)).max(1e-5)).sub(here).mul(ray).clamp(0.2, FAR)) }
    /** How far a bounced ray goes before it meets that ship's hull, or `or` if it passes her by. Near her waterline that is only a few metres, not as far as the bridge. */
    const hullOr = (dir, or, grow = 0) => {
      const sh = twinAt.z, ch = twinAt.w, o = positionWorld.sub(vec3(twinAt.x, twinOf.w, twinAt.y)).toVar(), safe = (v) => v.greaterThanEqual(0).select(v.max(1e-5), v.min(-1e-5))
      const da = safe(dir.x.mul(sh).add(dir.z.mul(ch))).toVar(), dc = safe(dir.x.mul(ch).sub(dir.z.mul(sh))).toVar(), dy = abs(dir.y).max(1e-5), oa = o.x.mul(sh).add(o.z.mul(ch)).toVar(), oc = o.x.mul(ch).sub(o.z.mul(sh)).toVar()
      const hl = twinOf.x.add(grow), hb = twinOf.y.add(grow), a1 = hl.negate().sub(oa).div(da), a2 = hl.sub(oa).div(da), c1 = hb.negate().sub(oc).div(dc), c2 = hb.sub(oc).div(dc)
      const enter = max(max(min(a1, a2), min(c1, c2)), max(o.y.negate().div(dy), 0)).toVar(), leave = min(min(max(a1, a2), max(c1, c2)), twinOf.z.add(grow).sub(o.y).div(dy))
      return leave.greaterThan(enter).select(enter.max(0.5), or)
    }
    const seen = Fn(() => {
      const d0 = glass ? null : reach(image.uvNode).toVar(), d1 = glass ? null : reach(seek(r, d0)).toVar(), d = glass ? hullOr(r, across_.sub(here).max(12)).toVar() : d0.min(d1.mul(1.25)).toVar()
      const lean = normalize(view.xz).toVar(), tip = (k) => reflect(view.negate(), normalize(n.add(vec3(lean.x, 0, lean.y).mul(k))))
      const fuzz = sigma.mul(1.7).mul(hush.mul(-0.98).add(1)).toVar(), hi = seek(tip(fuzz), d).toVar(), lo = seek(tip(fuzz.negate()), d).toVar()
      if (glass) { // the ship whose lift is playing is what everyone is looking at: her reflection holds together better than the water round it
        const flat = reflect(view.negate(), vec3(0, 1, 0)).toVar(), hold = hullOr(flat, float(-1), 4).greaterThan(0).select(float(0.6), float(0)), still_ = seek(flat, d)
        hi.assign(mix(hi, still_, hold)); lo.assign(mix(lo, still_, hold))
      }
      const span = length(hi.sub(lo).mul(glass ? glassPixels : pixels)), lod = log2(span.div(5).max(1)).min(5).toVar()
      const jitter = float(52.9829189).mul(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)).fract()).fract().sub(0.5).mul(0.9).toVar(), sum = vec4(0).toVar()
      const W = [0.11, 0.235, 0.31, 0.235, 0.11]
      W.forEach((w, i) => sum.addAssign(image.sample(mix(lo, hi, float(i).add(jitter).add(0.5).div(W.length))).level(lod).mul(w)))
      return sum
    })().toVar()
    sky = mix(sky, seen.rgb.add(sky.mul(seen.a.clamp(0, 1).oneMinus())), mirror)
  }

  // ---- the water itself: cloudy, so light gets a little way in and comes back grey-green
  const bank = attribute('edge', 'float'), silt = g1.g.mul(0.6).add(g1.b.mul(0.4)), model = max(cut, high) // seen whole, it is cast resin, and it gets there gradually on the way up
  let body = mix(themed('#213438', '#0a1318'), themed('#304545', '#101c21'), smoothstep(0.3, 0.7, silt))
  body = mix(body, mix(themed('#1b434e', '#0d222c'), themed('#2b5a62', '#14303a'), silt), high) // from the air
  const depth_ = exp(attribute('edge', 'float').max(0).div(-24)).oneMinus().toVar()
  body = mix(body, mix(mix(themed('#69a1aa', '#2f6077'), themed('#25637a', '#17455a'), smoothstep(0.05, 0.62, depth_)), themed('#113c53', '#0d2c3f'), smoothstep(0.55, 1, depth_)).mul(silt.mul(0.16).add(0.92)), cut)
  body = mix(body, body.mul(vec3(0.6, 0.9, 1.24)), golden) // low sun is orange; the water's own colour should not turn to mud in it
  body = mix(body, themed('#12211f', '#070e12'), exp(bank.max(0).div(-2.2)).mul(0.6).mul(model.oneMinus())) // weed and shadow under the walls
  const rim = calm.greaterThan(0.9).select(float(1), float(0)).mul(cold).mul(model.oneMinus()), jag = soft(at.div(46)), ice = smoothstep(0.1, -0.12, bank.sub(jag.g.mul(1.5).add(jag.a.mul(1.1)).sub(0.45))).mul(rim).toVar() // a ragged shelf of thin ice along the walls
  let froth = ice.mul(0.82)
  body = mix(body, themed('#cfdde4', '#3c4d5a'), ice.mul(0.85))
  if (near) {
    body = mix(body, themed('#6f928c', '#33474c'), milk.mul(0.62)).mul(lee.mul(0.6).oneMinus())
    // churned water is mostly fine bubbles held just under the surface: soft, streaked along the track, with only a little true white on top
    const under_ = body, had = froth, foamed = Fn(() => {
      const out = vec4(under_, had).toVar()
      If(froth0.greaterThan(0.004), () => {
        const size = fwidth(at.x).add(fwidth(at.y)).mul(0.5), far_ = (tile) => log2(size.mul(256 / tile).max(1)) // inside a branch the size of a dot has to be given
        const stir = soft(at.div(21)).level(far_(10)).rg.sub(0.5).mul(0.34), torn = soft(at.div(13).add(stir)).level(far_(6.5)).toVar(), fizz = bubbles(at.div(5.2).add(stir.mul(1.7)).add(torn.gb.mul(0.2))).level(far_(5.2)).toVar()
        const tear = torn.r.mul(0.34).add(torn.b.mul(0.3)).add(torn.a.mul(0.16)).add(fizz.g.mul(0.2)).toVar()
        const cream = smoothstep(0.3, 0.72, tear.mul(0.8).add(froth0.mul(0.34))).mul(froth0)
        const white = smoothstep(float(0.86).sub(froth0.mul(0.42)), float(1.02).sub(froth0.mul(0.3)), tear.add(fizz.r.mul(0.2))).mul(froth0.mul(1.3).min(0.8)).toVar()
        out.assign(vec4(mix(mix(out.rgb, themed('#a9c1bd', '#4d646c'), cream.mul(0.72)), themed('#e3eae8', '#8a9ba4'), white), max(out.a, white)))
      })
      return out
    })().toVar()
    body = foamed.rgb; froth = foamed.a
  }
  m.colorNode = body
  const plain = golden.add(night).min(1).oneMinus().mul(model.oneMinus()) // by day the canal is steel and slate, never swimming-pool blue
  sky = mix(sky, vec3(dot(sky, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.9, 1, 1.07)), plain.mul(0.42)).mul(plain.mul(0.14).oneMinus())
  m.emissiveNode = sky.mul(fresnel.mul(1.35).clamp(0, 1)).mul(high.mul(golden).mul(0.55).oneMinus()).mul(froth.oneMinus()).mul(lee.pow(1.7).mul(0.8).oneMinus()).add(body.mul(themed('#4f6068', '#0a1118')).mul(0.55))
  m.emissiveNode = m.emissiveNode.add(mix(vec3(0.86, 0.95, 1), vec3(1, 0.8, 0.58), golden).mul(pow(dot(reflect(view.negate(), vec3(0, 1, 0)), normalize(vec3(sunDir.x, sunDir.y.mul(0.55), sunDir.z))).max(0), 9)).mul(cut).mul(night.mul(-0.6).add(1)).mul(0.2)).add(body.mul(cut).mul(night).mul(0.26)) // the window of a studio, in polished resin. After dark the canal itself is the line that leads the eye.
  const settled = high.mul(1.1).min(0.94).oneMinus() // from high up, a low sun's sheen would turn the whole canal brown
  m.specularIntensityNode = near ? wash.element(2).x.mul(night).oneMinus().mul(settled).mul(hush.oneMinus()) : settled // lying still, it has the sun itself in it, and no glitter
  m.setupEnvironment = () => null // it works out its own sky
  const haze = attribute('fade', 'float')
  m.opacityNode = near ? mix(haze, float(1), cut) : mix(mix(haze, float(1), cut), haze.mul(cut.mul(2.6).oneMinus().clamp(0, 1)), uniform(outer ? 1 : 0))
  return m
}

export function buildWater(scene, { reflections = true } = {}) {
  const far = surface(false), near = reflections ? surface(true) : null, still = surface(true, false, true) /* only for the sample lift */, outer = surface(false, true), sheets = [], outers = []
  for (const m of [near, still]) if (m) scene.add(m.userData.mirror)
  const group = new THREE.Group(); group.matrixAutoUpdate = false; scene.add(group)
  const grid = (rows, cols, at, keep = () => true) => {
    const a = { position: [], normal: [], push: [], fade: [], edge: [], calm: [] }, idx = []
    rows.forEach((u, i) => cols.forEach((c, j) => {
      const { lat, y, out, fade, edge = 400, calm = 1 } = at(u, c), q = pose(u, lat)
      a.position.push(q.x, y, q.z); a.normal.push(0, 1, 0); a.push.push(-Math.cos(q.h) * out, Math.sin(q.h) * out); a.fade.push(fade); a.edge.push(edge); a.calm.push(calm)
      if (i && j && keep(i, j)) { const k = i * cols.length + j, b = k - 1, d = k - cols.length, e = d - 1; idx.push(k, b, e, k, e, d) }
    }))
    const g = new THREE.BufferGeometry()
    for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], k === 'push' ? 2 : k === 'fade' || k === 'edge' || k === 'calm' ? 1 : 3))
    g.setIndex(idx)
    const m = new THREE.Mesh(g, far); m.receiveShadow = true; m.layers.set(1); group.add(m)
    return m
  }
  const steps = (a, b, d) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / d)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n) }
  for (const p of POOLS) {
    const from = Math.max(26, p.from), to = Math.min(U_END - 26, p.to)
    sheets.push({ m: grid(steps(from, to, 10), [-1, -0.9, -0.5, 0, 0.5, 0.9, 1], (u, c) => ({ lat: c * (halfWidth(u) + 0.4), y: p.y, out: c * pushWidth(u), fade: 1, edge: (1 - Math.abs(c)) * halfWidth(u), calm: p.lock ? 0.4 : 1 })), from, to, y: p.y, rest: p.y, lock: p.lock })
  }
  // the two lakes: the part that belongs to the block, and the haze beyond it
  for (const [s, shore, y] of [[-1, 0, 0], [1, U_END, TOP]]) {
    const w = FULL + EDGE, pw = OUT, off = (u) => (u - shore) * s, fade = (u, lat) => Math.max(0, 1 - Math.hypot((lat / 1500) * 1.04, Math.max(0, off(u)) / 1300)) ** 0.8
    const rows = steps(s < 0 ? -LAKE : U_END - 26, s < 0 ? 26 : U_END + LAKE, 60)
    const core = grid(rows, [-1, -0.8, -0.55, -0.3, 0, 0.3, 0.55, 0.8, 1], (u, c) => ({ lat: c * w, y, out: c * pw, fade: fade(u, c * w), edge: 8 + Math.max(0, off(u)) * 0.12 }))
    sheets.push({ m: core, from: s < 0 ? -Infinity : U_END - 26, to: s < 0 ? 26 : Infinity, y })
    const wide = [...steps(1350, LAKE, 118), ...rows.map(off).sort((a, b) => b - a).slice(1)].map((o) => shore + o * s), order = s < 0 ? wide : wide.reverse(), cols = [-1500, -1150, -820, -w, -w / 2, 0, w / 2, w, 820, 1150, 1500]
    const haze = grid(order, cols, (u, c) => ({ lat: c, y, out: Math.abs(c) >= w - 1 ? Math.sign(c) * pw : (c / w) * pw, fade: fade(u, c) }), (i, j) => !(Math.max(off(order[i]), off(order[i - 1])) <= LAKE + 1 && j > 3 && j < 8))
    haze.material = outer; outers.push(haze)
  }
  let lamps = []
  const order = []
  /** Mirror only the stretch the camera is looking at; everything else uses the sky alone. */
  function update(u, dist, rise, ships, eye) {
    tick()
    for (const s of sheets) if (s.lock) { // the chamber fills and empties with the ship that is in it
      const ship = ships.find((v) => Math.abs(v.u - s.lock.c) < (LOCK_LEN + v.L) / 2 - 8), want = ship ? Math.min(s.lock.high, Math.max(s.lock.low, ship.level)) : s.rest
      s.y = ship ? want : s.y + (want - s.y) * 0.004; s.m.position.y = s.y - s.rest
    }
    const on = dist < 1500 && (near || glassy), here = sheets.find((s) => u >= s.from && u < s.to) ?? sheets[0]
    if (on) for (const m of [near, still]) m?.userData.mirror.position.set(0, here.y * rise, 0)
    across_.value = dist
    mirror.value = Math.min(1, Math.max(0, (1500 - dist) / 400)); const h_ = Math.min(1, Math.max(0, (dist - 300) / 620)); high.value = h_ * h_ * (3 - 2 * h_) * 0.85
    for (const s of sheets) s.m.material = on && Math.abs(s.y - here.y) < 0.2 ? (glassy ? still : near) : far
    for (const m of outers) m.visible = cut.value < 0.385
    lamps.forEach((l, i) => lampAt.array[i].set(l.position.x, l.position.z, 0, 0))
    order.length = 0
    for (const s of ships) if (s.group.visible) order.push([eye.distanceToSquared(s.group.position), s])
    order.sort((a, b) => a[0] - b[0])
    for (let i = 0; i < SHIPS; i++) {
      const s = order[i]?.[1]
      if (s) { wakeAt.array[i].set(s.group.position.x, s.group.position.z, Math.sin(s.h), Math.cos(s.h)); wakeOf.array[i].set(s.L * s.group.scale.x, s.B * s.group.scale.x, (s.L / 2 + Math.max(40 + Math.min(520, Math.abs(s.way) * 260), night.value > 0.02 ? 210 : 0)) * s.group.scale.x, Math.abs(s.way)) } else wakeAt.array[i].set(1e6, 0, 0, 1)
    }
  }
  let glassy = null, eye = null, deep = null
  const { reflector: mirror_ } = still.userData.image, PLAIN = 0b101, WHOLE = 0b10101 /* and the walls, trees and houses, which are also on layer 4 */, draw = mirror_.updateBefore.bind(mirror_)
  mirror_.updateBefore = (frame) => { const now = glassy; try { now?.before(); return draw(frame) } finally { now?.after() } }
  /** A canal as still as a looking glass, that mirrors the whole country as finely as the picture itself. What is in the mirror is up to `stage`. */
  const glass = (stage) => { glassy = stage; if (!stage) put() }
  /** It is as big as the whole picture, so it is only kept while it is in use. */
  const put = () => mirror_.getRenderTarget(deep).dispose()
  /** Get everything it will mirror ready beforehand, a little at a time, so that the moment itself never stutters. */
  let learnt = null
  const rehearse = (...a) => (learnt ??= practise(...a).catch((error) => { console.warn('Rehearsal', error) }))
  async function practise(renderer, scene) {
    scene.traverse((o) => { if (o.userData.walls) o.layers.enable(4) })
    const seen = new Set(), todo = [], at = mirror_.getRenderTarget(deep), size = renderer.getDrawingBufferSize(new THREE.Vector2()); at.setSize(Math.round(size.x * mirror_.resolutionScale), Math.round(size.y * mirror_.resolutionScale)); renderer.initRenderTarget(at)
    scene.traverse((o) => { if (o.isMesh && o.layers.mask & WHOLE && !seen.has(o.material) && ![near, still].includes(o.material)) { seen.add(o.material); todo.push(o) } })
    for (const o of todo) {
      await new Promise((r) => setTimeout(r, 25))
      await queue(() => {
        const target = renderer.getRenderTarget(), mrt = renderer.getMRT(), shown = o.visible
        o.visible = true; renderer.setRenderTarget(at); renderer.setMRT(null)
        try { return renderer.compileAsync(o, deep, scene) } finally { renderer.setRenderTarget(target); renderer.setMRT(mrt); o.visible = shown }
      }).catch(() => {})
    }
    if (!glassy) put()
  }
  /** The mirror draws ships, bridges and the plain bank, and skips land, trees and houses. */
  const watch = (camera, renderer, outputs) => {
    deep = mirror_.getVirtualCamera(camera); deep.layers.mask = WHOLE
    glassPixels.onRenderUpdate((_, self) => renderer.getDrawingBufferSize(self.value))
    if (near) { eye = near.userData.image.reflector.getVirtualCamera(camera); eye.layers.mask = PLAIN }
    flipped.onRenderUpdate(({ camera: who }) => (who === eye || who === deep ? 1 : 0))
    if (!near) return
    reachK.onRenderUpdate(() => Math.max(1e-3, -eye.projectionMatrix.elements[14] * (renderer.coordinateSystem === THREE.WebGPUCoordinateSystem ? 1 : 0.5)))
    pixels.onRenderUpdate((_, self) => renderer.getDrawingBufferSize(self.value).multiplyScalar(near.userData.image.reflector.resolutionScale))
    if (outputs) alike(near.userData.image.reflector, outputs)
  }
  /** Which lamps the water answers to. The white floods have no lamp you can see, so the water must not show them. */
  const lit = (list, shown) => { lamps = shown; for (const m of [near, still, far, outer]) if (m) m.lightsNode = lights(list) }
  let nowAt = 0
  /** The ship whose lift is being played in the still water, or none. */
  const twin = (s) => { if (!s) { twinAt.value.set(1e6, 0, 0, 1); return } const p = s.group.position, h = s.group.rotation.y, k = s.group.scale.x; twinAt.value.set(p.x, p.z, Math.sin(h), Math.cos(h)); twinOf.value.set((s.L * k) / 2, (s.B * k) / 2, s.top * k, p.y) }
  let resting = null
  const mirror = (on) => {
    const rf = near?.userData.image.reflector
    if (!rf) return
    if (!on && !resting) { resting = rf.updateBefore; rf.updateBefore = () => {} }
    else if (on && resting) { rf.updateBefore = resting; resting = null }
  }
  const prime = (renderer, scene, camera) => {
    const rf = near?.userData.image.reflector
    if (!rf || !resting) return null
    const draw = renderer.render
    let job = null
    renderer.render = (what, from) => { const { depth } = renderer; renderer.depth = true; try { job = renderer.compileAsync(what, from) } finally { renderer.depth = depth } }
    try { resting.call(rf, { scene, camera, renderer, material: near }) } finally { renderer.render = draw }
    return job
  }
  return { twin, group, update: (...a) => { update(...a); const s = sheets.find((v) => a[0] >= v.from && a[0] < v.to) ?? sheets[0]; nowAt = s.y * a[2] }, level: () => nowAt, watch, lit, hush, stir, glass, rehearse, mirror, prime, parts: { near, still, far } }
}
