// The land. Close up it runs on into haze. As the camera pulls back it becomes a clean block cut out of Niagara, like an
// architect's model, and its sides grow down to show the rock the canal climbs over. Fields, trees, streets and houses are illustrative.
import * as THREE from 'three/webgpu'
import { abs, attribute, cameraPosition, cos, dFdx, dFdy, dot, exp, float, floor, Fn, fract, fwidth, hash, If, int, log2, max, min, mix, normalGeometry, normalize, normalLocal, positionGeometry, positionWorld, sin, smoothstep, step, transformNormalToView, uv, varying, vec2, vec3, uniform, instancedBufferAttribute } from 'three/tsl'
import { BRIDGES, LOCKS, LOCK_LEN, POOLS, TOP, U_END, bankY, halfWidth, pose, pushWidth } from './canal.js'
import { Geo, cut, fbm, mat, matt, night, noise, pushed, rand, rise, shared, sharedList, sight, smooth, soft, swell, themed } from './kit.js'
import { settled } from './quiet.js'
import { sunDir } from './sky.js'
import { EVERGREEN, SPECIES, card as treeCard, forestCoat, speciesMark, tall, unrollForest, forestShade, shadeMark, leanMark, skyTone, sunTone } from './forest.js'
import { crowd, forget, gather as inView, inSquares, recount } from './crowd.js'
import { SLOT, folk, joined, model, painted, palette, rest } from './models.js'

const q0 = new URLSearchParams(location.search).get('season'), today = new Date(), md = (today.getMonth() + 1) * 100 + today.getDate()
/** Leaves are off the trees in Niagara from about mid November to late April. */
export const winter = q0 ? q0 === 'winter' : md > 1112 || md < 425

export const EDGE = 500 // how far from the water the block is cut, on each side
export const LAKE = 570 // how much of each lake comes with it
const BASE = -56 // the foot of the block, in metres below Lake Ontario
export const FULL = 41, OUT = FULL * 0.5 + 12 // the canal's usual half width, and how far its banks move out when the camera is far away
/** Distance from the middle of the canal to a point `l` metres back from the water. Follows the bank nearby, then straightens out. */
export const across = (u, l) => { const w = halfWidth(u); return w + l + (FULL - w) * smooth(40, 440, l) }
export const outward = (u, l) => { const p = pushWidth(u); return p + (OUT - p) * smooth(40, 440, l) }
const SNOW = winter

const lockNear = (u) => { let k = 0; for (const l of LOCKS) k = Math.max(k, smooth(l.c - LOCK_LEN / 2 - 70, l.c - LOCK_LEN / 2, u) * (1 - smooth(l.c + LOCK_LEN / 2, l.c + LOCK_LEN / 2 + 70, u))); return k }
/** The bank, running down under the lake at each end so there is a real shoreline. */
const shoreY = (u) => bankY(u) - 11 * (1 - smooth(-64, 26, u)) - 11 * smooth(U_END - 26, U_END + 64, u)
/**
 * The land climbs with the canal, but the further from it the more gently, and not along a ruler. At the bank it is the bank;
 * a few hundred metres out each 14-metre rise is a long slope whose foot wanders, as the escarpment does, instead of a step that throws a band of shadow across every field.
 */
function landY(u, lat) {
  const a = Math.abs(lat), spread = 1 + smooth(24, 520, a) * 10, wob = (noise(lat * 0.0042 + 3.1, 11.7) - 0.5) * 190 * smooth(50, 450, a)
  let y = 3.4
  for (const l of LOCKS) { const end = l.c - LOCK_LEN / 2 - 4 + wob, len = 92 * spread, t = Math.min(1, Math.max(0, (u - end + len) / len)); y += l.lift * t * t * (3 - 2 * t) }
  return y - 11 * (1 - smooth(-64, 26, u)) - 11 * smooth(U_END - 26, U_END + 64, u)
}
/** How far the lake reaches into the land, or the land into the lake, away from the harbour mouth. */
const bay = (lat, south) => smooth(95, 240, Math.abs(lat)) * Math.max(-38, Math.min(34, (fbm(lat * 0.0068 + (south ? 11 : 31), south ? 5 : 8) - 0.5) * 190))
export function groundY(u, lat) {
  const a = Math.abs(lat); if (u > U_END - 260) u += bay(lat, true) * smooth(U_END - 260, U_END - 120, u); else if (u < 260) u -= bay(lat, false) * (1 - smooth(120, 260, u))
  const x = u * 0.0016 + 3, z = lat * 0.0019 + (lat > 0 ? 40 : 0), rough = 1 - smooth(230, 520, a) // far out the land is built from broad strips, which cannot follow a small bump: there it has only broad hills
  let hills = (noise(x, z) * 0.55 + (rough > 0 ? (noise(x * 2.1 + 9, z * 2.1) * 0.3 + noise(x * 4.3, z * 4.3 + 5) * 0.15) * rough : 0) + 0.225 * (1 - rough) - 0.4) * 44
  hills += smooth(250, 1300, a) * (noise(u * 0.0008, lat * 0.0009 + 7) - 0.35) * 62
  hills *= smooth(100, 460, a)
  for (const b of BRIDGES) hills *= 1 - 0.95 * (1 - smooth(30, 230, Math.abs(u - b.u)))
  return landY(u, lat) + hills * smooth(-20, 190, u) * (1 - smooth(U_END - 190, U_END + 20, u))
}

const LATS = [-5, -0.3, 0, 1.6, 4, 7.2, 10.6, 18, 30, 46, 66, 92, 125, 170, 230, 310, 400, EDGE, 620, 780, 980, 1200, 1450], INNER = LATS.indexOf(EDGE)
const line = (v, gap, w, dot_ = fwidth(v)) => { const d = abs(fract(v.div(gap).sub(0.5)).sub(0.5)).mul(gap), a = dot_.max(0.0001); return float(1).sub(smoothstep(a.mul(0.5).add(w), a.mul(1.6).add(w), d)).mul(float(1).sub(smoothstep(gap * 0.12, gap * 0.45, a))) }
/** A stripe `w` either side of d = 0 that stays clean at any distance. */
const stripe = (d, w_, dot_ = fwidth(d)) => { const a = dot_.max(0.001), w = w_.isNode ? w_ : float(w_); return float(1).sub(smoothstep(w, w.add(a.mul(1.5)), abs(d))).mul(w.mul(2).div(a.mul(1.2)).min(1)) }
/** Only the canal's own climb gets steeper when the camera pulls back. Hills, trees and houses keep their shape. */
const settle = (bank, y) => bank.add(y.sub(bank).div(rise).mul(swell.mul(0.12).add(1)))

/** The graphics chip's own way of picking at random, done here as well, so that hedges and woodlots stand exactly on the fields it paints. */
const pick = (x) => { const s = (Math.imul(x >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return (((w >>> 22) ^ w) >>> 0) / 4294967296 }
const ROW = 132, COL = 188, FIRST = 88, WOODED = [0.05, 0.2] // how deep and how wide a field is, where the first begins, and the share of them that are woods: beside the canal, and further out
const fieldEdge = (n, row, side) => (n - pick(row + (side > 0 ? 9 : 0) + 40) * 5) * COL - 700, fieldId = (n, row, side) => n + row * 53 + (side > 0 ? 811 : 0) + 977
const TONES = SNOW
  ? { a: ['#f3f5f7', '#4b5765'], b: ['#dfe6ee', '#3d4855'], straw: ['#e8e3d8', '#4d5358'], soil: ['#d8d5d0', '#41474d'], vine: ['#eaebec', '#465160'], rows: ['#9a958f', '#2c343d'], hedge: ['#9aa09c', '#2b333b'], turf: ['#e9eae6', '#4a5664'], turf2: ['#f2f4f5', '#515e6d'], street: ['#c9cdd0', '#5f6973'], yard: ['#eff1f2', '#4d5863'] }
  : { a: ['#779c43', '#47604a'], b: ['#477637', '#354e40'], straw: ['#c99e4e', '#675b40'], corn: ['#578832', '#3b543b'], vine: ['#889c4d', '#495b41'], rows: ['#365e29', '#24392c'], hedge: ['#365d2f', '#24372e'], turf: ['#80a34c', '#49644d'], turf2: ['#50833c', '#385644'], street: ['#858581', '#515b64'], yard: ['#6c9248', '#435d4b'] }
const tone = (k) => themed(...TONES[k])

const SPACING = 3.1, WINE = BRIDGES.find((b) => b.slug === 'highway-20').u - 260 // metres between rows of vines. Wine country is the mild strip below the escarpment; above it they grow corn.
function groundMaterial(outer) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.94, transparent: outer })
  const L = attribute('land', 'vec4'), V = attribute('push', 'vec4'), lat = L.x, along = L.y, side = step(1.5, L.z), yard = L.z.sub(side.mul(2)), water = L.w, street = V.w
  const p = positionGeometry, y = p.y
  m.positionNode = vec3(p.x.add(V.x.mul(swell)), settle(V.y, p.y), p.z.add(V.z.mul(swell)))
  const wide = soft(p.xz.div(1730)).toVar(), mid = soft(p.xz.div(610).add(0.37)).toVar(), fine = soft(p.xz.div(47)).toVar()
  const n1 = wide.g.mul(0.6).add(mid.r.mul(0.4)).toVar(), n2 = mid.a.mul(0.5).add(fine.r.mul(0.5)).toVar(), n3 = fine.b
  const dl = fwidth(lat).toVar(), da = fwidth(along).toVar(), dy = fwidth(y).toVar(), ds = fwidth(street).toVar() // how much country one dot covers, worked out here because it cannot be inside a branch
  const town = smoothstep(206, 168, abs(street)).mul(smoothstep(96, 126, lat)).mul(smoothstep(600, 560, lat)).toVar(), roads = float(0).toVar(), tide = float(9).toVar(), wall = step(lat, -0.02)
  /** Rows of bare vines on their wires: a fine dark line for each, and beside it the blue of its shadow, as wide as the sun is low. Here and there a vine has been lost. */
  const out_ = normalize(vec2(V.x, V.z)), down_ = vec2(out_.y, out_.x.negate()).mul(side.mul(2).sub(1))
  const vines = (run, other, swap, dr, floor_, patch) => {
    const from = run.div(SPACING).add(0.5).fract().sub(0.5).mul(SPACING).toVar(), lean = dot(sunDir.xz, mix(down_, out_, swap)), fall = from.mul(lean.lessThan(0).select(float(1), float(-1))), reach = abs(lean).div(sunDir.y.max(0.05)).mul(0.8).clamp(0.5, SPACING * 0.62)
    const own = run.div(SPACING).add(0.5).floor().mul(0.137), whole = smoothstep(0.26, 0.5, soft(vec2(other.div(61), own)).level(1).g).mul(0.75).add(0.25).toVar(), near = smoothstep(1.4, 0.5, dr), twigs = soft(vec2(other.div(6.3), own.add(0.31))).level(0).toVar(), close = smoothstep(0.12, 0.045, dr).toVar(), canes = soft(vec2(other.div(5.1), from.mul(0.21).add(own))).level(0).g.mul(0.5).add(soft(vec2(other.div(2.2).add(from.mul(0.3)), from.mul(0.45).add(own.mul(3)))).level(0).b.mul(0.5))
    const shade = smoothstep(-0.1, 0.25, fall).mul(smoothstep(reach, reach.mul(0.55), fall)).mul(near).add(near.oneMinus().mul(0.3)).mul(whole).mul(0.5), open = skyTone.div(skyTone.add(sunTone.mul(sunDir.y)).max(0.0001))
    return mix(floor_.mul(mix(vec3(1), open, shade)), SNOW ? mix(themed('#6f5d50', '#242b31'), themed('#57463b', '#1b2126'), patch) : mix(tone('corn'), tone('rows'), patch), stripe(from.add(twigs.g.sub(0.5).mul(0.5).mul(close)), mix(float(SNOW ? 0.27 : 0.5), twigs.b.mul(0.34).add(SNOW ? 0.1 : 0.38), close), dr).mul(whole).mul(0.86).mul(mix(float(1), smoothstep(SNOW ? 0.4 : 0.08, SNOW ? 0.66 : 0.48, canes), close)))
  }
  // Each dot of ground is only one kind of place, so only that kind is worked out: wall, quay, planted bank, field or town.
  const c = Fn(() => {
    const c = mix(tone('b'), tone('a'), smoothstep(0.34, 0.7, mid.b.mul(0.6).add(wide.a.mul(0.25)).add(fine.r.mul(0.15))).mul(0.75).add(0.25)).toVar(), above = y.sub(water).toVar()
    If(lat.lessThan(-0.02), () => { // the wall: pour lines, weathering and a dark wet band at the waterline
      const far_ = (u, k) => log2(u.mul(512 * k).max(1)), stain = soft(vec2(along.mul(0.034), y.mul(0.004))).level(far_(da, 0.034))
      tide.assign(above.add(soft(vec2(along.div(420), 0.37)).level(far_(da, 1 / 420)).r.sub(0.5).mul(0.7)).add(soft(vec2(along.div(96), y.mul(0.03))).level(far_(max(da.div(96), dy.mul(0.03)), 1)).g.sub(0.5).mul(0.3)))
      const pours = line(y, 2.4, 0.03, dy).mul(0.12).add(line(along, 12, 0.04, da).mul(0.2)).mul(smoothstep(0.3, 0.08, dy)), weep = smoothstep(0.52, 0.8, stain.b.mul(0.7).add(stain.a.mul(0.3))).mul(0.3)
      c.assign(mix(SNOW ? themed('#b4b3ab', '#56636b') : themed('#918779', '#54585b'), SNOW ? themed('#4b5048', '#1d2a33') : themed('#444737', '#202a28'), smoothstep(2.3, 1.05, tide).mul(0.66).add(smoothstep(1.0, 0.35, tide).mul(0.34))).mul(pours.oneMinus()).mul(weep.oneMinus()))
      if (SNOW) { // a collar of ice round the foot of the wall: uneven along its top, whole for a stretch and then gone
        const along_ = (size, row) => soft(vec2(along.div(size), row)).level(far_(da, 1 / size)), top = along_(33, 0.31).b.mul(0.5).add(along_(11, 0.67).g.mul(0.34)).sub(0.02), there = smoothstep(0.4, 0.6, along_(230, 0.13).g.mul(0.6).add(along_(96, 0.87).r.mul(0.4)))
        c.assign(mix(c, themed('#dfe9ee', '#546571'), smoothstep(0.08, -0.05, above.sub(top)).mul(there).mul(0.78)))
      }
    }).Else(() => {
      If(lat.greaterThan(84), () => { // open country: a patchwork of snowfields, stubble, ploughed earth and vineyard, with hedges between
        const rowf = lat.sub(88).div(132).toVar(), row = floor(rowf), colf = along.add(700).div(188).add(hash(row.add(side.mul(9)).add(40)).mul(5)).toVar(), col = floor(colf)
        const id = col.add(row.mul(53)).add(side.mul(811)).add(977).toVar(), r1 = hash(id).toVar(), r2 = hash(id.add(5000)), r3 = hash(id.add(9000)).toVar(), across_ = step(0.5, r2).toVar(), run = mix(along, lat, across_).toVar(), dr = mix(da, dl, across_).toVar(), field = vec3(0).toVar()
        const drift = smoothstep(0.34, 0.7, mid.b.mul(0.6).add(wide.a.mul(0.25)).add(fine.r.mul(0.15)))
        If(r1.lessThan(0.34), () => { field.assign(mix(tone('a'), tone('b'), n1.mul(0.45).add(r3.mul(0.25)).add(drift.oneMinus().mul(0.5)).clamp(0, 1))) })
          .ElseIf(r1.lessThan(SNOW ? 0.6 : 0.44), () => { field.assign(mix(tone('straw'), tone('a'), smoothstep(0.35, 0.75, n2.mul(0.6).add(r3.mul(0.3)))).mul(float(1).sub(line(run, 3.4, 0.5, dr).mul(0.1)))) })
          .ElseIf(r1.lessThan(SNOW ? 0.78 : 0.69), () => { field.assign(mix(tone(SNOW ? 'soil' : 'corn'), tone('a'), smoothstep(0.42, 0.72, n2.mul(0.8).add(n3.mul(0.3)))).mul(float(1).sub(line(run, 4.6, 0.8, dr).mul(0.15)))) })
          .ElseIf(along.lessThan(WINE), () => { field.assign(vines(run, mix(lat, along, across_), across_, dr, mix(tone('vine'), tone('a'), smoothstep(0.4, 0.75, n2)), fine.g)) })
          .Else(() => { field.assign(mix(tone(SNOW ? 'straw' : 'b'), tone(SNOW ? 'soil' : 'corn'), smoothstep(0.35, 0.7, n2)).mul(float(1).sub(line(run, 4.6, 0.7, dr).mul(0.14)))) })
        { const woods = hash(id.add(12000)).lessThan(row.lessThan(0.5).select(WOODED[0], WOODED[1])).select(1, 0).mul(town.greaterThan(0).select(0, 1)); field.assign(mix(field, SNOW ? mix(tone('b'), tone('soil'), n3.mul(0.6).add(0.2)) : themed('#395f32', '#263b30').mul(n3.mul(0.3).add(0.85)), woods)) } // fallen leaves and shade, under the trees
        const edgeR = min(fract(rowf), fract(rowf).oneMinus()).mul(132), edgeC = min(fract(colf), fract(colf).oneMinus()).mul(188), edge = min(edgeR, edgeC), open = smoothstep(84, 98, lat)
        c.assign(mix(c, field, open.mul(float(SNOW ? 0.8 : 0.9))))
        c.assign(mix(c, tone('hedge'), stripe(edge, 0.7, edgeR.lessThan(edgeC).select(dl, da)).mul(smoothstep(0.36, 0.6, mid.a)).mul(open).mul(0.62)))
        If(town.greaterThan(0), () => { // towns: packed streets between the rows of houses
          roads.assign(max(stripe(abs(street).sub(47.5), 3.1, ds), max(stripe(abs(street).sub(96), 2.8, ds), stripe(fract(lat.sub(138).div(170).add(0.5)).sub(0.5).mul(170), 3, dl).mul(smoothstep(152, 146, abs(street))))))
          c.assign(mix(c, tone('yard').mul(n2.mul(0.07).add(0.965)), town)); c.assign(mix(c, tone('street').mul(n3.mul(0.08).add(0.95)), roads.mul(town).mul(0.85)))
        })
      })
      If(lat.lessThan(97), () => { // the planted bank
        const turf = mix(tone('turf'), tone('turf2'), smoothstep(0.3, 0.7, n2.mul(0.7).add(n3.mul(0.3)))), planting = smoothstep(10.2, 10.9, lat).mul(smoothstep(74, 30, lat.add(n1.sub(0.5).mul(46))))
        c.assign(mix(c, turf, planting.mul(yard.mul(0.4).oneMinus())))
      })
      If(lat.lessThan(25), () => { // then towpath, quay and coping stone
        const path = smoothstep(7.1, 7.3, lat).mul(smoothstep(10.6, 10.4, lat)).toVar(), slab = smoothstep(7.3, 7.1, max(lat, 0).sub(yard.mul(17))).toVar()
        const joints = max(line(along, 8, 0.02, da), line(lat, 3.6, 0.02, dl).mul(0.7)).mul(smoothstep(0.16, 0.05, dl)).mul(0.12), damp = smoothstep(0.5, 0.74, mid.b.mul(0.6).add(fine.r.mul(0.4))), concrete = mix(SNOW ? themed('#d6d6d1', '#8a99a5') : themed('#a69c8d', '#747b80'), SNOW ? themed('#b4b5b1', '#6a7883') : themed('#777469', '#515a60'), damp.mul(0.55)).mul(n2.mul(0.12).add(0.94)).mul(joints.oneMinus())
        const ruts = max(stripe(lat.sub(8.05), 0.2, dl), stripe(lat.sub(9.55), 0.2, dl)).mul(smoothstep(0.24, 0.5, mid.a.mul(0.75).add(fine.g.mul(0.25)))).toVar()
        c.assign(mix(c, mix(SNOW ? themed('#c3c5c3', '#7a8995') : themed('#8c8170', '#656b70'), SNOW ? themed('#9b9c99', '#56636d') : themed('#675f54', '#43494c'), ruts.mul(0.6)).mul(n3.mul(0.1).add(0.95)), path)); c.assign(mix(c, concrete, slab))
        if (SNOW) { // snow blown across the quay and the towpath, worn through where people and wheels go
          const blown = smoothstep(0.4, 0.62, mid.r.mul(0.3).add(fine.g.mul(0.42)).add(fine.r.mul(0.28)).sub(ruts.mul(path).mul(0.3))).mul(smoothstep(1.3, 2.6, lat)).mul(max(slab, path)).mul(yard.mul(0.6).oneMinus())
          c.assign(mix(c, tone('a'), blown.mul(0.86)))
        }
        c.assign(mix(c, SNOW ? themed('#e9e9e4', '#b4c3ce') : themed('#b8af9f', '#91979b'), smoothstep(1.5, 1.3, lat).mul(step(-0.01, lat))))
      })
      const ends = smoothstep(130, 60, along).add(smoothstep(U_END - 130, U_END - 60, along)).toVar()
      If(ends.greaterThan(0), () => { c.assign(mix(c, themed('#d8ccb4', '#515a5c').mul(n3.mul(0.1).add(0.95)), ends.mul(smoothstep(3.1, 1.2, above.add(n2.sub(0.5).mul(1.4)))).mul(step(2, lat)))) }) // beach, where the land runs down into a lake
    })
    return c
  })().toVar()
  m.colorNode = c
  m.roughnessNode = mix(float(0.94), float(0.24), wall.mul(smoothstep(1.5, 0.7, tide)))
  // wind has worked the surface a little; and undo the taller scale so gentle hills do not shade like cliffs
  const n = normalGeometry, bump = Fn(() => {
    const b = vec2(0).toVar(), sx = dFdx(p.xz).toVar(), sy = dFdy(p.xz).toVar(), lean = (d) => vec2(d.x.add(d.y.mul(0.35)).div(96), d.y.sub(d.x.mul(0.35)).div(19)), gx = lean(sx).toVar(), gy = lean(sy).toVar()
    If(lat.greaterThan(10), () => {
      const rough = smoothstep(10, 14, lat).mul(SNOW ? 0.35 : 0.1).mul(roads.mul(town).oneMinus()).mul(smoothstep(0.42, 0.08, dl).mul(0.72).add(0.28))
      b.assign(vec2(fine.b, fine.a).sub(0.5).mul(0.7).add(vec2(mid.b, mid.a).sub(0.5).mul(0.6)).add(vec2(mid.r, mid.g).sub(0.5).mul(0.35)))
      if (SNOW) { const at = vec2(p.x.add(p.z.mul(0.35)).div(96), p.z.sub(p.x.mul(0.35)).div(19)), swept = soft(at).grad(gx, gy); b.addAssign(vec2(swept.b.sub(0.5).mul(0.3), swept.a.sub(0.5).mul(0.95))) }
      b.mulAssign(rough)
    })
    return b
  })()
  m.normalNode = transformNormalToView(vec3(n.x.add(bump.x), n.y.mul(rise), n.z.add(bump.y)))
  if (SNOW && !outer) m.emissiveNode = Fn(() => { // a few crystals in the snow face the sun at any moment, and they change as you move
    const spark = float(0).toVar()
    If(lat.greaterThan(11).and(dl.lessThan(0.2)), () => {
      const cell = p.xz.mul(5.5).floor(), pick_ = hash(cell.x.add(cell.y.mul(419)).add(70000)).toVar(), look = cameraPosition.sub(positionWorld).normalize(), wink = fract(pick_.mul(91.7).add(look.x.mul(13)).add(look.z.mul(17)))
      spark.assign(step(0.985, pick_).mul(smoothstep(0.86, 1, wink)).mul(smoothstep(0.2, 0.06, dl)).mul(smoothstep(11, 15, lat)).mul(night.mul(-0.8).add(1)).mul(0.8))
    })
    return vec3(1, 0.97, 0.9).mul(spark)
  })()
  matt(m)
  if (outer) m.opacityNode = smoothstep(1380, 700, lat).mul(cut.mul(2.6).oneMinus().clamp(0, 1))
  return m
}

// ---- the sides of the block: snow, soil, then the layers of the Niagara Escarpment in their real order, drawn simply
const ROCK = [[-999, '#8a7067', '#5c5253'], [38, '#c4bdb1', '#7c7f82'], [47, '#8f786d', '#605657'], [61, '#aaa9a3', '#6c7276'], [73, '#7d8589', '#525a61'], [86, '#cbc7bd', '#83888b']], PLINTH = 7
function rockMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, side: THREE.DoubleSide })
  const C = attribute('side', 'vec4'), V = attribute('push', 'vec4') // C: distance round the block, top, lake bed, foot. V: push, bank, water level
  const top = settle(V.y, C.y), early = cut.sub(0.02).div(0.5).clamp(0, 1), grown = early.mul(early.oneMinus().add(1)), p = positionGeometry
  const y = varying(mix(top, mix(top, float(BASE), grown), C.w)), lid = varying(top), run = C.x
  m.positionNode = vec3(p.x.add(V.x.mul(swell)), mix(top, mix(top, float(BASE), grown), C.w), p.z.add(V.z.mul(swell)))
  const n = soft(vec2(run.div(4200), y.div(900))), f = soft(vec2(run.div(3300), y.div(22)))
  const at = y.add(n.r.sub(0.5).mul(5)).add(f.r.sub(0.5).mul(0.9)), aa = fwidth(at).max(0.05)
  let c = themed(ROCK[0][1], ROCK[0][2])
  for (const [from, day, dark] of ROCK.slice(1)) c = mix(c, themed(day, dark), smoothstep(aa.negate(), aa, at.sub(from)))
  for (const [from] of ROCK.slice(1)) { const d = at.sub(from); c = c.mul(smoothstep(-3.4, -0.1, d).mul(smoothstep(0.25, -0.1, d)).mul(0.3).oneMinus()).mul(smoothstep(1.5, 0.2, d).mul(smoothstep(-0.1, 0.2, d)).mul(0.14).add(1)) } // each harder band stands a little proud: light on its lip, shadow beneath
  c = c.mul(f.r.mul(0.2).add(f.g.mul(0.14)).add(f.b.mul(0.07)).add(n.b.mul(0.1)).add(0.74)) // bedding
  const bed = soft(vec2(run.div(1500), at.div(7.5))), seams = line(at.add(n.g.sub(0.5).mul(2.6)), 8.2, 0.16).mul(bed.g.mul(1.3).sub(0.2).clamp(0, 1))
  c = c.mul(bed.r.sub(0.5).mul(0.2).add(bed.b.sub(0.5).mul(0.12)).add(1)).mul(seams.mul(0.2).oneMinus())
  const joint = line(run.add(f.r.mul(9)), 31, 0.35).mul(smoothstep(84, 88, at)) // the hard caprock breaks in upright blocks
  c = c.mul(joint.mul(0.3).oneMinus())
  const deep = lid.sub(y).mul(rise), soil = n.g.mul(22).add(12)
  c = mix(themed('#a08e78', '#3f4244').mul(f.a.mul(0.2).add(0.88)), c, smoothstep(soil, soil.add(2.5), deep))
  c = mix(themed('#6d5f50', '#2c3032'), c, smoothstep(5, 7, deep))
  if (SNOW) c = mix(themed('#f6f7f7', '#8296a5'), c, smoothstep(2, 3.4, deep))
  // a lake, cut through like a block of glass
  const lake = step(C.z, y).mul(step(y, V.w.add(0.02))), depth = V.w.sub(y).max(0)
  const blue = mix(mix(themed('#86c6d6', '#3f7389'), themed('#2a7590', '#1d455a'), smoothstep(0, 9, depth)), themed('#0d3247', '#0b2231'), smoothstep(6, 34, depth)).mul(f.r.mul(0.1).add(n.b.mul(0.12)).add(0.9))
  c = mix(c, mix(themed('#eefafc', '#9cc4d6'), blue, smoothstep(0.2, 1.1, depth)), lake)
  // where Lake Ontario's surface would be, drawn right along the face: the canal climbs away from it
  const datum = smoothstep(0.75, 0.4, abs(y)).mul(lake.oneMinus()).mul(smoothstep(0.8, 1, cut)).mul(0.8)
  c = mix(c, themed('#fffdf8', '#d5e4ee'), datum.mul(0.85))
  const plinth = smoothstep(BASE + PLINTH + 0.1, BASE + PLINTH - 0.1, y), groove = smoothstep(1.1, 0.5, abs(y.sub(BASE + PLINTH + 0.4)))
  c = mix(mix(c, themed('#4a4440', '#23282c'), groove.mul(0.8)), themed('#2b3036', '#171d23'), plinth)
  m.colorNode = c
  m.roughnessNode = mix(mix(float(0.92), float(0.4), plinth), float(0.16), lake)
  m.emissiveNode = blue.mul(lake).mul(mix(float(0.24), float(0.2), night)).add(themed('#fffdf8', '#d5e4ee').mul(datum).mul(0.12))
  return matt(m)
}
function buildSides(us, group) {
  const a = { position: [], normal: [], side: [], push: [] }, idx = []
  let run = 0, px = 0, pz = 0, rows = 0
  const put = (u, lat, nx, nz, first) => {
    const q = pose(u, lat), pw = OUT * (lat / (FULL + EDGE)), south = u > U_END / 2, level = south ? TOP : 0
    if (!first) run += Math.hypot(q.x - px, q.z - pz)
    px = q.x; pz = q.z
    const off = south ? u - U_END : -u, onLand = off < 70, g = onLand ? groundY(u, lat) : -1e3, wet = off > -30 && g < level
    const bed = off < -30 ? 1e3 : onLand ? g : level - 7.6 - (south ? 10 : 27) * smooth(70, 470, off)
    for (const foot of [0, 1]) {
      a.position.push(q.x, 0, q.z); a.normal.push(nx, 0, nz); a.side.push(run, wet ? level : g, bed, foot)
      a.push.push(-Math.cos(q.h) * pw, wet ? level : shoreY(u), Math.sin(q.h) * pw, level)
    }
    if (!first) { const k = rows * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1) }
    rows++
  }
  const lakeU = Array.from({ length: 12 }, (_, i) => 72 + ((LAKE - 72) * i) / 11), all = [...lakeU.map((x) => -x).reverse(), ...us, ...lakeU.map((x) => U_END + x)]
  const wall = (s) => (s > 0 ? all : [...all].reverse()).forEach((u, i) => { const h = pose(u).h; put(u, s * (FULL + EDGE), -Math.cos(h) * s, Math.sin(h) * s, i === 0) })
  const cap = (u, s, from) => { const h = pose(u).h, w = FULL + EDGE; for (let i = 0; i <= 16; i++) put(u, from * w * (1 - i / 8), Math.sin(h) * s, Math.cos(h) * s, i === 0) }
  wall(1); cap(U_END + LAKE, 1, 1); wall(-1); cap(-LAKE, -1, -1)
  const g = new THREE.BufferGeometry()
  for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], k === 'position' || k === 'normal' ? 3 : 4))
  g.setIndex(idx)
  const m = new THREE.Mesh(g, rockMaterial()); m.receiveShadow = true; m.frustumCulled = false; group.add(m)

  // the soft shadow the block throws on the page
  const calm = (u, l) => { const c = pose(u, 0, {}), t = {}; let h = 0; for (let d = -900; d <= 900; d += 300) h += pose(u + d, 0, t).h / 7; return { x: c.x - Math.cos(h) * l, z: c.z + Math.sin(h) * l } }
  const q = { position: [], at: [] }, ix = [], cols = [-1300, -1000, -700, -400, 0, 400, 700, 1000, 1300, 1600], lo = -LAKE - 700, hi = U_END + LAKE + 700, n = 60
  for (let i = 0; i <= n; i++) cols.forEach((l, j) => {
    const u = lo + ((hi - lo) * i) / n, s = calm(u, l); q.position.push(s.x, BASE, s.z); q.at.push(u, l)
    if (i && j) { const a1 = i * cols.length + j, b = a1 - 1, d = a1 - cols.length, e = d - 1; ix.push(a1, b, e, a1, e, d) }
  })
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(q.position, 3)); sg.setAttribute('at', new THREE.Float32BufferAttribute(q.at, 2)); sg.setIndex(ix)
  const sm = new THREE.MeshBasicNodeMaterial({ lights: false, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: '#000' }), at = attribute('at', 'vec2')
  const climb = at.x.div(U_END).clamp(0, 1), reach = climb.mul(260).add(150), box = (shift, soften) => {
    const dx = max(abs(at.x.sub(U_END / 2)).sub(U_END / 2 + LAKE - 60), 0), dz = max(abs(at.y.sub(shift)).sub(EDGE + 110), 0); return smoothstep(soften, 0, vec2(dx, dz).length()) }
  sm.opacityNode = box(reach.mul(0.6), reach.mul(1.25).add(160)).mul(0.13).add(box(float(40), float(150)).mul(0.13)).add(box(float(8), float(30)).mul(0.42).mul(smoothstep(0.86, 1, cut))).mul(smoothstep(0.35, 1, cut)).mul(mix(float(1), float(0.9), night))
  const shade = new THREE.Mesh(sg, sm); shade.renderOrder = -5; shade.frustumCulled = false; group.add(shade)
  // one measured mark at the Lake Erie end: how far the canal has climbed
  const engraved = new THREE.Group(); group.add(engraved)
  const bar = { position: [], push: [] }, bi = [], ru = U_END + LAKE - 70
  const strip = (u0, u1, y0, y1) => { const k = bar.position.length / 3; for (const [u, y] of [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]) { const q = pose(u, FULL + EDGE + 2); bar.position.push(q.x, y, q.z); bar.push.push(-Math.cos(q.h) * OUT, Math.sin(q.h) * OUT) } bi.push(k, k + 1, k + 2, k, k + 2, k + 3) }
  strip(ru - 4, ru + 4, 0, TOP); strip(ru - 26, ru + 26, -0.6, 0.9); strip(ru - 26, ru + 26, TOP - 2.4, TOP - 0.9)
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bar.position, 3)); bg.setAttribute('push', new THREE.Float32BufferAttribute(bar.push, 2)); bg.setIndex(bi)
  const bm = new THREE.MeshBasicNodeMaterial({ lights: false, fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide }); bm.positionNode = pushed(); bm.colorNode = themed('#ffffff', '#e6f1f8'); bm.opacityNode = smoothstep(0.85, 1, cut).mul(0.95)
  const bo = new THREE.Mesh(bg, bm); bo.frustumCulled = false; bo.renderOrder = 3; engraved.add(bo)
  return { sides: m, shade, engraved, rise: { u: ru, lat: FULL + EDGE + 2, out: OUT } }
}

// ---- crowds: baked models, copied many times. Everything here shares a handful of materials, and each kind of thing is one piece,
// so the whole country costs a few draws. Which of them are in the picture is worked out in crowd.js.
/** The bridge whose full trees and houses are out. Their light stand-ins step aside. */
const shownAt = shared(-99)
const placed = (gain = 0.5, lift = 0, by = uniform(gain)) => Fn(() => {
  const S = attribute('spot', 'vec4'), W = attribute('way', 'vec4'), size = floor(S.w).div(100), rank = fract(S.w), q = positionGeometry, n = normalGeometry, s = sin(W.w), c = cos(W.w)
  // when the camera pulls right back, fewer and bigger ones stand in for the crowd, the way a model maker would do it
  const gone = smoothstep(sight, sight.mul(0.82), S.xz.sub(cameraPosition.xz).length()).max(smoothstep(0.02, 0.3, cut)) // too far off, the air has swallowed them. Seen as a model there is no air.
  const keep = mix(float(1.03), float(0.3), smoothstep(0.1, 1.9, swell)), here = step(0.5, abs(attribute('home', 'float').sub(shownAt))), grow = size.mul(swell.mul(by).add(1)).mul(smoothstep(0, 0.06, keep.sub(rank))).mul(here).mul(gone)
  normalLocal.assign(vec3(n.x.mul(c).add(n.z.mul(s)), n.y.mul(rise), n.z.mul(c).sub(n.x.mul(s))))
  return vec3(S.x.add(W.x.mul(swell)).add(q.x.mul(c).add(q.z.mul(s)).mul(grow)), settle(W.y, S.y).add(q.y.mul(grow).div(rise)).add(lift), S.z.add(W.z.mul(swell)).add(q.z.mul(c).sub(q.x.mul(s)).mul(grow)))
})()
const pending = [], coats = new Map()
const plant = (...a) => { const p = plantNow(...a); pending.push(p); return p }
const SIDING = () => { const t = fract(fract(attribute('spot', 'vec4').w).mul(61.7)); return t.lessThan(0.2).select(vec3(0.84, 0.85, 0.83), t.lessThan(0.34).select(vec3(0.7, 0.62, 0.48), t.lessThan(0.48).select(vec3(0.4, 0.49, 0.56), t.lessThan(0.56).select(vec3(0.5, 0.54, 0.44), t.lessThan(0.84).select(vec3(0.36, 0.17, 0.12), vec3(0.47, 0.34, 0.23)))))) } // white, cream, blue-grey and sage boards, red brick and buff brick
/** Most roofs are under snow. A few have shed theirs. */
const ROOFS = () => fract(fract(attribute('spot', 'vec4').w).mul(23.9)).lessThan(0.24).select(float(1), float(0))
/** One material per family of things. */
const dressed = (key, pal, { gain = 0.5, walls = false, plain = false } = {}) => { if (!coats.has(key)) { const m = folk(pal, { walls: walls ? SIDING() : null, bareRoof: walls ? ROOFS() : null, plain }); m.positionNode = placed(gain); m.userData.gain = gain; coats.set(key, m) } return coats.get(key) }
/** Every thing that stands on the land: [along, across, size, turn, rank, home]. Rank says who stays when the crowd thins out; home is the bridge it belongs to. */
const ranked = (list, home = -1) => list.map(([u, lat, size, turn], i) => [u, lat, size, turn, Math.abs(lat) > EDGE - 12 ? 0.985 : rand(i, 11.3) * 0.96, home])
/** A light fir is a stack of skirts with daylight between them. A plain dark cone up the middle closes the gaps. */
const hearted = new Map()
function heart(path, body) {
  if (!/conifer\d_0$/.test(path)) return body
  if (!hearted.has(path)) {
    const g = new THREE.ConeGeometry(1.7, 11.2, 6, 8, true); g.translate(0, 7.3, 0); const n = g.attributes.position.count, c = new Uint8Array(n * 4); for (let i = 0; i < n; i++) c.set([150, 0, Math.floor(i / 7) % 2 ? SLOT.leaf : SLOT.canvas, 120], i * 4) // seven corners to a ring, and snow lies on every other ring
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); hearted.set(path, joined([[body], [g]]))
  }
  return hearted.get(path)
}
async function plantNow(parent, path, list, material, opt) { if (list.length) return lay(parent, heart(path, (await model(path)).body), list, material, { name: path.slice(6), ...opt }) }
/** How the ground slopes under a tree, over the reach of its shadow. */
function lieOf(u, L, q) {
  const D = 11, a = (groundY(u + D, L) - groundY(u - D, L)) / (2 * D), b = (groundY(u, L + D) - groundY(u, L - D)) / (2 * D), s = Math.sin(q.h), c = Math.cos(q.h)
  return leanMark(a * s - b * c, a * c + b * s)
}
async function lay(parent, src, list, material, { cast = true, mirrored = false, order = 0, only = null, kind = '', layer = 1, name = kind, crowd: many = false, small = false, lasting = !many } = {}) {
  const some = inSquares(list), n = some.length, all = new Float32Array(n * 9)
  for (let i = 0; i < n; i++) {
    if (!(i & 63)) await rest()
    const [u, lat, size, turn, rank, at] = some[i], side = Math.sign(lat) || 1, L = side * across(u, Math.abs(lat)), q = pose(u, L), w = side * outward(u, Math.abs(lat)), o = i * 9
    const bend = kind === 'shade' ? lieOf(u, L, q) : 0
    all[o] = q.x; all[o + 1] = groundY(u, L); all[o + 2] = q.z; all[o + 3] = Math.round(size * 100) + rank; all[o + 4] = -Math.cos(q.h) * w; all[o + 5] = shoreY(u); all[o + 6] = Math.sin(q.h) * w; all[o + 7] = bend || q.h + turn; all[o + 8] = at
  }
  if (parent.userData.gone) return null
  const mesh = crowd(src, some, all, material, { name: name + (only ? ' (shadow only)' : ''), cast, lasting, mirrored, far: small ? 700 : Infinity, kind })
  mesh.layers.set(layer); if (mirrored) mesh.layers.enable(0)
  if (layer === 1 && !kind && !small && !/reeds|dogwood/.test(name)) mesh.layers.enable(4) // tall enough to show above the wall when the canal lies still
  mesh.receiveShadow = !only && !kind && !many; mesh.renderOrder = order; parent.add(mesh)
  return mesh
}
/** A flat square, one metre each way from its middle, for shadows and pools of light lying on the ground. */
const FLAT = new THREE.PlaneGeometry(2, 2); FLAT.rotateX(-Math.PI / 2)
// a soft dark patch where something meets the ground, so nothing looks as if it is floating
let dark = null
function contactShadow() {
  if (!dark) {
    dark = new THREE.MeshBasicNodeMaterial({ lights: false, fog: false, transparent: true, depthWrite: false, color: '#1a2a38', polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })
    dark.positionNode = placed(0.5, 0.16); dark.opacityNode = smoothstep(1, 0.1, uv().sub(0.5).length().mul(2)).mul(0.34).mul(swell.mul(1.4).oneMinus().clamp(0, 1))
  }
  return dark
}
/** Lamplight and window light lying on the snow after dark. A street lamp's pool stops at the edge of the quay, which its `home` remembers. */
const pools = new Map()
function lightPool(id, strength, far, hex, quay) {
  if (!pools.has(id)) {
    const m = new THREE.MeshBasicNodeMaterial({ lights: false, fog: false, transparent: true, depthWrite: false, color: hex, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })
    const W = attribute('way', 'vec4'), S = attribute('spot', 'vec4'), q = positionGeometry, away = vec2(W.x, W.z).normalize(), c = cos(W.w), k = sin(W.w), inland = vec2(q.x.mul(c).add(q.z.mul(k)), q.z.mul(c).sub(q.x.mul(k))).mul(floor(S.w).div(100)).dot(away), shore = attribute('home', 'float')
    const onLand = quay ? smoothstep(shore, shore.add(0.5), inland) : float(1)
    m.positionNode = placed(0.5, 0.22); m.opacityNode = smoothstep(1, 0, uv().sub(0.5).length().mul(2)).pow(2.1).mul(night).mul(onLand).mul(mix(float(strength), float(far), smoothstep(0.1, 1.9, swell)))
    pools.set(id, m)
  }
  return pools.get(id)
}

let kept = null
export async function buildLand(scene, { light = false, breathe = null, window: win = null } = {}) {
  const group = new THREE.Group(); group.matrixAutoUpdate = false; scene.add(group)
  kept ??= { core: groundMaterial(false), haze: groundMaterial(true) }
  const { core, haze } = kept, us = [], outers = [], inWin = (u, pad = 0) => !win || (u >= win[0] - pad && u <= win[1] + pad)
  pending.length = 0
  const lo = win ? Math.max(-70, win[0]) : -70, hi = win ? Math.min(U_END + 70, win[1]) : U_END + 70
  const focusU = [...BRIDGES.map((b) => b.u), ...LOCKS.map((l) => l.c - LOCK_LEN / 2), ...LOCKS.map((l) => l.c + LOCK_LEN / 2)]
  for (let u = lo; u <= hi;) { us.push(u); u += focusU.some((f) => Math.abs(f - u) < 130) ? 4 : 12 }
  us[us.length - 1] = hi
  const levelAt = (u) => (POOLS.find((p) => u >= p.from && u < p.to) ?? POOLS.at(-1)).y
  for (const side of [-1, 1]) {
    if (side > 0 && breathe) await breathe()
    const a = { position: [], land: [], push: [] }, near = [], far = [], W = LATS.length
    us.forEach((u, i) => {
      const yd = lockNear(u), bank = shoreY(u), level = levelAt(u), h = pose(u).h
      const b0 = BRIDGES.reduce((p, b) => (Math.abs(b.u - u) < Math.abs(p.u - u) ? b : p)), street = Math.max(-300, Math.min(300, u - b0.u))
      LATS.forEach((l, j) => {
        const L = side * across(u, l), y = j === 0 ? bank - 34 : groundY(u, side * across(u, Math.max(0, l))), q = pose(u, L), pw = side * outward(u, l)
        a.position.push(q.x, y, q.z); a.land.push(j < 2 ? -0.3 : l, u, yd + (side > 0 ? 2 : 0), level); a.push.push(-Math.cos(h) * pw, j === 0 ? y : bank, Math.sin(h) * pw, street)
        if (i && j) { const b = i * W + j, c = b - 1, d = b - W, e = d - 1; (j <= INNER ? near : far).push(...(side > 0 ? [b, c, e, b, e, d] : [b, e, c, b, d, e])) }
      })
    })
    const g = new THREE.BufferGeometry()
    for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], k === 'position' ? 3 : 4))
    g.setIndex([...near, ...far]); g.computeVertexNormals()
    // Inside a bend of the canal the far strips fan into one another, and light worked out from them shows every fold. So out there it is worked out from the hills.
    const N = g.attributes.normal, first = LATS.indexOf(170), Y = (i, j) => a.position[(i * W + j) * 3 + 1]
    for (let i = 0; i < us.length; i++) {
      const h = pose(us[i]).h, sn = Math.sin(h), cs = Math.cos(h), i0 = Math.max(0, i - 1), i1 = Math.min(us.length - 1, i + 1)
      for (let j = first; j < W; j++) {
        const j1 = Math.min(W - 1, j + 1), up = (Y(i1, j) - Y(i0, j)) / (us[i1] - us[i0]), out = ((Y(i, j1) - Y(i, j - 1)) / (LATS[j1] - LATS[j - 1])) * side, x = -up * sn + out * cs, z = -up * cs - out * sn, l = 1 / Math.hypot(x, 1, z)
        N.setXYZ(i * W + j, x * l, l, z * l)
      }
    }
    for (const [index, material] of [[near, core], [far, haze]]) {
      const run = index.length / (us.length - 1), parts = 7, step_ = Math.ceil((us.length - 1) / parts)
      for (let k = 0; k < parts; k++) {
        const a0 = k * step_, b0 = Math.min(us.length - 1, (k + 1) * step_); if (b0 <= a0) break
        const part = new THREE.BufferGeometry(), piece = index.slice(a0 * run, b0 * run), box = new THREE.Box3(), v = new THREE.Vector3(), P = g.attributes.position
        for (const a in g.attributes) part.setAttribute(a, g.attributes[a]); part.setIndex(piece)
        for (let i = 0; i < piece.length; i += 5) box.expandByPoint(v.fromBufferAttribute(P, piece[i])); part.boundingBox = box; part.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); part.boundingSphere.radius += 190 // room for the canal to widen when seen from afar
        const m = new THREE.Mesh(part, material); m.name = 'land'; m.receiveShadow = true; m.castShadow = material === core; m.renderOrder = material === core ? 0 : 1; if (material === core) m.userData.walls = true
        group.add(m); if (material === haze) outers.push(m)
      }
    }
  }
  const block = win ? { sides: {}, shade: {}, engraved: {}, rise: { u: U_END + LAKE - 70, lat: FULL + EDGE + 2, out: OUT } } : buildSides(us, group)
  group.traverse((o) => o.layers.set(1)) // layer 1 is never drawn in the mirror
  // what the mirror sees instead of the land: the canal walls and a strip of bank, in two flat colours
  if (!kept.plain) { const plain = new THREE.MeshBasicNodeMaterial({ lights: false, side: THREE.DoubleSide }), topside = attribute('topside', 'float'); plain.colorNode = mix(SNOW ? themed('#8b8981', '#2b3740') : themed('#716a5d', '#282f32'), SNOW ? themed('#ecece9', '#56636e') : tone('turf2'), topside).mul(mix(float(1.02), float(0.5), night)); kept.plain = plain }
  const { plain } = kept
  for (const side of [-1, 1]) {
    const a = { position: [], topside: [] }, ix = [], prof = [[-0.3, -34, 0], [-0.3, 0, 0], [0, 0, 1], [10, 0, 1], [60, 0, 1], [140, 0, 1]], W = prof.length
    us.forEach((u, i) => prof.forEach(([l, drop, f], j) => {
      const L = side * across(u, l), q = pose(u, L); a.position.push(q.x, (l > 20 ? groundY(u, L) : shoreY(u)) + drop, q.z); a.topside.push(f)
      if (i && j) { const b = i * W + j, c = b - 1, d = b - W, e = d - 1; ix.push(b, c, e, b, e, d) }
    }))
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3)); g.setAttribute('topside', new THREE.Float32BufferAttribute(a.topside, 1)); g.setIndex(ix)
    const m = new THREE.Mesh(g, plain); m.layers.set(2); m.frustumCulled = false; group.add(m)
  }
  for (const o of group.children) if (!o.userData.glossy) settled(o)

  // ---- lock furniture and breakwaters, in plain concrete that moves with the banks
  const parts = { wall: new Geo(), dark: new Geo() }
  for (const g of Object.values(parts)) g.push = []
  const put = (geo, u, lat, y, w, h, d, turn = 0) => {
    const q = pose(u, lat), g = new Geo().box(0, 0, 0, w, h, d), c = Math.cos(q.h + turn), s = Math.sin(q.h + turn), pw = pushWidth(u)
    for (let i = 0; i < g.p.length; i += 3) {
      const [x, yy, z] = [g.p[i], g.p[i + 1], g.p[i + 2]], [nx, ny, nz] = [g.n[i], g.n[i + 1], g.n[i + 2]], out = Math.sign(lat) * pw
      geo.p.push(q.x + x * c + z * s, y + yy, q.z - x * s + z * c); geo.n.push(nx * c + nz * s, ny, -nx * s + nz * c); geo.push.push(-c * out, s * out)
    }
  }
  const lamps = [], gates = [], locks = LOCKS.filter((l) => inWin(l.c, 300))
  for (const l of locks) {
    const a = l.c - LOCK_LEN / 2, b = l.c + LOCK_LEN / 2, top = bankY(l.c)
    for (const side of [-1, 1]) {
      for (let u = a + 10; u < b; u += 18) put(parts.dark, u, side * (halfWidth(u) + 1), top, 0.5, 0.75, 0.5) // bollards
      for (let u = a + 22; u < b; u += 42) lamps.push([u, side * 6.2, 1.05, side > 0 ? 0 : Math.PI])
    }
    gates.push({ u: a + 3, low: l.low, high: l.high, at: l.low, c: l.c, f: 0 }, { u: b - 3, low: l.low + l.lift / 2, high: l.high, at: l.high, c: l.c, f: 0 })
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 14; k++) { if (inWin(-200)) put(parts.wall, -30 - k * 30, side * (50 + k * 1.5), -6, 9, 9.2, 30.4, side * 0.05); if (inWin(U_END + 200)) put(parts.wall, U_END + 30 + k * 30, side * (50 + k * 1.5), TOP - 6, 9, 9.2, 30.4, side * -0.05) }
    for (const [u, y] of [[-452, 0], [U_END + 452, TOP]]) { if (!inWin(u)) continue; put(parts.wall, u, side * 71, y + 3, 5, 9, 5); put(parts.wall, u, side * 71, y + 12, 3.4, 4, 3.4); put(parts.dark, u, side * 71, y + 16, 4.4, 0.6, 4.4) }
  }
  const finish = (geo, material) => { if (!geo.p.length) return; const m = geo.mesh(material); m.geometry.setAttribute('push', new THREE.Float32BufferAttribute(geo.push, 2)); m.frustumCulled = false; m.userData.glossy = true; group.add(m) } // these two catch the sky, which changes with the light
  finish(parts.wall, mat('lockwall', SNOW ? '#d9d8d2' : '#a49b8b', SNOW ? '#5d7082' : '#596268', { push: true, roughness: 0.85 })); finish(parts.dark, mat('iron', '#3a4248', '#5b6c79', { push: true }))

  // ---- mitre gates: two leaves that meet in a shallow V, and swing back when a ship is at them
  const steel = palette({ steel: '#7d8a90', grate: '#70797e', gear: '#d3a02c', wood: '#5f4c3a' }), hinge = new THREE.Object3D()
  let leaves = null
  const swing = (g, i) => { for (const [j, side] of [[0, -1], [1, 1]]) { const q = pose(g.u, side * halfWidth(g.u)), a = 0.3 + g.f * 1.24; hinge.position.set(q.x, g.low - 9, q.z); hinge.rotation.set(0, side > 0 ? q.h + a : q.h + Math.PI - a, 0); hinge.scale.set(halfWidth(g.u) / 12.2, (g.high + 3 - (g.low - 9)) / 17, 1); hinge.updateMatrix(); leaves.setMatrixAt(i * 2 + j, hinge.matrix) } g.at = g.f }
  if (gates.length) pending.push(model('props/gate_2').then(({ body }) => {
    if (group.userData.gone) return
    const n = gates.length * 2, same = (v, size) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(n * size).fill(v), size))
    leaves = new THREE.InstancedMesh(body, painted(steel, { tint: same(1, 3), brake: same(0, 1) }), n); leaves.castShadow = leaves.receiveShadow = true; leaves.frustumCulled = false
    gates.forEach(swing); group.add(leaves)
  }))
  const ajar = sharedList(gates.length ? gates.map(() => 0) : [0], 'float')
  const doors = (() => {
    if (!locks.length) return { visible: false }
    const a = { position: [], normal: [], uv: [], push: [], which: [] }, ix = []; let at = -1
    for (const l of locks) for (const [u, low, high] of [[l.c - LOCK_LEN / 2 - 0.6, l.low, l.high], [l.c + LOCK_LEN / 2 - 0.6, l.low, l.high]]) {
      const h = pose(u).h, w = halfWidth(u) + 0.4, k = a.position.length / 3, n = 8; at++
      for (let i = 0; i <= n; i++) { const c = (i / n) * 2 - 1, v = 7 * (1 - Math.abs(c)), q = pose(u + v, c * w), pw = c * pushWidth(u); for (const y of [low - 1.5, high + 1.6]) { a.position.push(q.x, y, q.z); a.normal.push(-Math.sin(h), 0.12, -Math.cos(h)); a.uv.push(c, high + 1.6 - y); a.which.push(at); a.push.push(-Math.cos(q.h) * pw, Math.sin(q.h) * pw) } if (i) { const b = k + i * 2; ix.push(b, b - 2, b - 1, b, b - 1, b + 1) } }
    }
    const g = new THREE.BufferGeometry(); for (const k in a) g.setAttribute(k, new THREE.Float32BufferAttribute(a[k], k === 'which' ? 1 : k === 'uv' || k === 'push' ? 2 : 3)); g.setIndex(ix)
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, side: THREE.DoubleSide }); m.positionNode = pushed().sub(vec3(0, ajar.element(int(attribute('which', 'float'))).mul(uv().y.oneMinus().add(24)), 0)); const y = uv().y, seam = smoothstep(0.035, 0.015, abs(uv().x)), rib = line(y, 2.1, 0.2)
    m.colorNode = mix(mix(themed('#333f46', '#222c33'), themed('#1a2126', '#10161a'), max(rib.mul(0.7), seam)), SNOW ? themed('#e9ecee', '#75858f') : themed('#747b7c', '#49555c'), smoothstep(1.1, 0.8, y)) // steel ribs, the line where the two leaves meet, and a snowy footwalk along the top
    const o = new THREE.Mesh(g, matt(m)); o.name = 'doors'; o.frustumCulled = false; o.visible = false; o.castShadow = true; o.receiveShadow = true; group.add(o); return o
  })()
  function work(dt, ships, wide, camera, dist) {
    doors.visible = !!wide && gates.length > 0
    if (leaves) {
      leaves.visible = !wide
      gates.forEach((g, i) => {
        const inside = ships.find((v) => Math.abs(v.u - g.c) < (LOCK_LEN + v.L) / 2 - 8), busy = (!inside || Math.abs(inside.level - g.at) < 0.6) && ships.some((s) => Math.abs(s.u - g.u) < (s.L * (wide ? s.group.scale.z : 1)) / 2 + (wide ? 12 : 34) && Math.abs(s.level - g.at) < 0.6) ? 1 : 0
        g.f += (busy - g.f) * Math.min(1, dt * 0.5); ajar.array[i] = g.f * g.f * (3 - 2 * g.f)
        if (!wide && Math.abs(g.f - g.at) > 0.0008) { swing(g, i); leaves.instanceMatrix.needsUpdate = true }
      })
    }
    inView(camera, dist, shownAt.value)
    const solid = cut.value
    for (const m of outers) m.visible = solid < 0.385
    block.sides.visible = block.shade.visible = solid > 0.01; block.engraved.visible = solid > 0.7
  }

  // ---- groves and a few white buildings. Full models near each bridge, light ones everywhere else.
  const leaf = palette(winter ? { leaf: '#3d5646', bark: '#655c54', canvas: '#f4f7f9' } : { leaf: '#6f8a66', bark: '#6f6255', canvas: '#7d9872' })
  const cardboard = winter ? { trim: '#e9ebea', tile: '#dde2e7', concrete: '#d6d6d0', road: '#b4b8bb', wood: '#6b4a3a', steel: '#b8bfc4' } : { trim: '#e4e6e3', tile: '#574941', concrete: '#a59d90', road: '#696b6b', wood: '#6b4a3a' }, card = palette(cardboard), barn = palette({ ...cardboard, house: '#7e2b21', tile: winter ? cardboard.tile : '#505b60' }) /* barns here are red */
  const brick = palette({ house: '#c9b9a8', trim: '#dcdad4', tile: winter ? '#dfe3e6' : '#794437', concrete: '#cfcdc6', steel: '#9aa2a7' }), works = palette({ house: '#dcdad2', trim: '#c9cbc8', tile: winter ? '#e2e6e9' : '#46575f', steel: '#9aa3a8', wood: '#4f6570', mast: '#8d979c' })
  const red = palette({ bark: winter ? '#96423a' : '#596532' }), straw = palette(winter ? { leaf: '#b3935c', canvas: '#d9c193' } : { leaf: '#53782d', canvas: '#91a64d' })
  const kinds = ['maple', 'scrub', 'ash', 'oak', 'maple', 'fir', 'spruce', 'young', 'cedar']
  const sets = BRIDGES.map(() => ({})), wild = {}, beside = (u, lat) => (Math.abs(lat) > 240 ? -1 : BRIDGES.findIndex((b) => u - b.u > -400 && u - b.u < (Math.abs(lat) > 120 ? 90 : 240))) // close to where the camera stands
  // a phone's camera stands twice as far back, on the bank: keep its line of sight to every bridge open
  const sight = light ? BRIDGES.map((b) => { const [turn, , near] = b.look ?? [0, 0, 1], d = (b.kind === 'lift' ? 600 : 359) * near, q = pose(b.u, 0, {}), az = q.h + ((190 + turn) * Math.PI) / 180; return [q.x, q.z, Math.sin(az) * d, Math.cos(az) * d, d * d] }) : []
  const blocks = (u, lat) => { if (!light || Math.abs(lat) > 260) return false; const q = pose(u, (Math.sign(lat) || 1) * across(u, Math.abs(lat)), {}); return sight.some(([bx, bz, cx, cz, dd]) => { const x = q.x - bx - cx, z = q.z - bz - cz, t = -(x * cx + z * cz) / dd; return t > 0 && t < 0.95 && Math.hypot(x + cx * t, z + cz * t) < 11 + 52 * t }) }
  const wood = [], soft_ = ['spruce', 'fir', 'slim', 'spruce', 'fir', 'young', 'cedar', 'pine'], hard = ['maple', 'ash', 'oak', 'maple', 'ash', 'elm', 'scrub', 'maple'], choose = (list, r) => list[Math.floor(r * list.length) % list.length]
  /** One photographed tree. `alone` ones get a soft dark patch at the foot; in a wood there is shade enough. */
  const eyeways = light ? [] : BRIDGES.map((b) => { const [turn, , close] = b.look ?? [0, 0, 1], d = (b.kind === 'lift' ? 300 : 205) * close, q = pose(b.u, 0, {}), az = q.h + ((190 + turn) * Math.PI) / 180; return [q.x, q.z, Math.sin(az) * d, Math.cos(az) * d, d, b.kind === 'lift' ? 62 : 48] })
  const hides = (u, lat) => { if (light || Math.abs(lat) > 120) return false; const q = pose(u, (Math.sign(lat) || 1) * across(u, Math.abs(lat)), {}); return eyeways.some(([bx, bz, dx, dz, d, w]) => { const x = q.x - bx, z = q.z - bz, t = (x * dx + z * dz) / (d * d); return t > -0.02 && t < 1.05 && Math.abs(x * dz - z * dx) / d < w * (1 - t) + 7 }) }
  const drowned = (u, lat) => { if (u > 200 && u < U_END - 200) return false; const L = (Math.sign(lat) || 1) * across(u, Math.abs(lat)); return groundY(u, L) < (u < 200 ? 0 : TOP) + 1.6 }
  const stand = (u, lat, size, turn, kind, alone) => { if (!inWin(u) || blocks(u, lat) || hides(u, lat) || drowned(u, lat)) return; wood.push([u, lat, size * tall(kind), turn, kind, alone]) }
  const add = (u, lat, size, turn, kind) => { if (!inWin(u)) return; if (SPECIES.includes(kind)) return stand(u, lat, size, turn, kind, true); if (blocks(u, lat)) return; const z = beside(u, lat), box = z < 0 ? wild : sets[z]; (box[kind] ??= []).push([u, lat, size, turn]) }
  const cross = (lat) => Math.abs((((Math.abs(lat) - 138 + 85) % 170) + 170) % 170 - 85) // how far from the nearest cross street
  const clear = (u, lat) => { // nothing grows on roads, in the water's working strip, or inside a lock
    const a = Math.abs(lat), away = Math.min(...BRIDGES.map((b) => Math.abs(b.u - u)))
    if (a < 46 && lockNear(u) > 0.2) return false
    if (away < (a < 80 ? 40 : 15)) return false
    return !(away < 168 && a > 96 && a < 600 && (Math.abs(away - 47.5) < 7 || Math.abs(away - 96) < 7 || cross(a) < 7))
  }
  { // a few trees along the banks, then country as it really is here: fields marked off by hedgerows, and a square of woods at the back of every few farms
    const inTown = (u, lat, pad = 0) => lat > 84 && lat < 620 && BRIDGES.some((b) => Math.abs(b.u - u) < 208 + pad), thin = light ? 1.7 : 1
    for (let k = 0, n = 0; k < 9000 && n < (light ? 420 : 620); k++) {
      const u = 40 + rand(k, 1) * (U_END - 80), side = rand(k, 2) < 0.5 ? -1 : 1, lat = 15 + rand(k, 3) ** 1.5 * 72, grove = fbm(u * 0.0085 + 5, side * lat * 0.0095 + 30)
      if (grove < 0.53 + (rand(k, 7) - 0.5) * 0.07 || !clear(u, lat)) continue
      const pines = fbm(u * 0.02 + 70, side * lat * 0.02) > 0.54; stand(u, side * lat, 0.6 + rand(k, 4) * 0.45, rand(k, 5) * 6.28, choose(pines ? soft_ : hard, rand(k, 6)), true); n++
    }
    for (const side of [-1, 1]) for (let row = 0; row < 8; row++) for (let n = 0; n < 60; n++) {
      const u0 = fieldEdge(n, row, side), u1 = u0 + COL, l0 = FIRST + row * ROW, id = fieldId(n, row, side); if (u1 < 60 || u0 > U_END - 60 || !inWin(u0, COL)) continue
      if (pick(id + 12000) < WOODED[row ? 1 : 0]) { // a woodlot. Its edge is ragged, and shrubs crowd the light there.
        const mood = pick(id + 15000), gap = 10.2
        for (let i = 0; i < COL / gap; i++) for (let j = 0; j < ROW / gap; j++) {
          const s = id + i * 0.71, u = u0 + (i - 0.2 + rand(i + j * 7.3, s + j) * 1.4) * gap, lat = l0 + (j - 0.2 + rand(j + i * 5.9, s + 3.1) * 1.4) * gap, rim = Math.min(u - u0, u1 - u, lat - l0, l0 + ROW - lat)
          if (rim < 3 + noise(u * 0.06, lat * 0.06 + side) * 13 || rand(j * 3 + i, s + 8) < (light ? 0.45 : 0.09) || u < 60 || u > U_END - 60 || inTown(u, lat) || !clear(u, lat)) continue
          const dense = mood < 0.16 ? 0.94 : mood < 0.5 ? 0.42 : 0.1, kind = rim < 13 && rand(i, s + 5) < 0.45 ? (rand(j, s + 6) < 0.7 ? 'scrub' : 'cedar') : choose(rand(i + j, s + 7) < dense ? soft_ : hard, rand(j, s + 9)); stand(u, side * lat, 0.72 + rand(i, s + 11 + j) * 0.5, rand(i * 3 + j, s) * 6.28, kind, false)
        }
      }
      // hedgerows, along two sides of each field
      for (const [len, at, along_] of [[COL, (d) => [u0 + d, l0], 'u'], [ROW, (d) => [u0, l0 + d], 'lat']]) { const own = pick(id + (len === COL ? 18000 : 21000)); if (own > 0.62) continue
        for (let d = 2; d < len; d += own < 0.1 ? (2.5 + rand(d, id) * 1.3) * thin : (3.4 + rand(d, id) * 6.5) * thin) { const [u, lat] = at(d); if (noise(d * 0.045, id * 1.7) < (own < 0.1 ? 0.2 : 0.34) || u < 60 || u > U_END - 60 || lat < 90 || inTown(u, lat) || !clear(u, lat)) continue; const r = rand(d, id + 4); stand(u + (rand(d, 1) - 0.5) * 2.4, side * (lat + (rand(d, 2) - 0.5) * 2.4), own < 0.1 ? 0.7 + rand(d, id + 6) * 0.4 : 0.42 + rand(d, id + 6) * 0.55, r * 31, own < 0.1 ? (r < 0.7 ? 'cedar' : 'spruce') : r < 0.62 ? 'scrub' : choose(r < 0.7 ? soft_ : hard, rand(d, id + 8)), along_) } }
    }
  }
  for (let k = 0, n = 0; k < 9000 && n < (light ? 420 : 1900); k++) { // red dogwood and dry reeds along the banks, in drifts
    const u = 40 + rand(k, 31) * (U_END - 80), side = rand(k, 32) < 0.5 ? -1 : 1, lat = 13.5 + rand(k, 33) ** 1.6 * 34, drift = noise(u * 0.018 + side * 9, 3.3)
    if (drift < 0.52 || !clear(u, lat) || BRIDGES.some((b) => Math.abs(b.u - u) < 52)) continue
    const kind = noise(u * 0.03 + 50, side * 5) > 0.47 ? 'reeds' : 'dogwood', many = kind === 'reeds' ? 5 + Math.floor(rand(k, 36) * 8) : 2 + Math.floor(rand(k, 36) * 3)
    for (let j = 0; j < many; j++) add(u + (rand(k, 40 + j) - 0.5) * (kind === 'reeds' ? 17 : 9), side * Math.max(12.5, lat + (rand(k, 60 + j) - 0.5) * 6), 0.5 + rand(k, 80 + j) * 0.75, rand(k, 100 + j) * 6.28, kind)
    n += many
  }
  BRIDGES.forEach((b, bi) => { // a street or two of houses along each approach, set back from the water
    if (!inWin(b.u, 700)) return
    const density = bi === 4 ? 0.25 : 0.72
    for (const side of [-1, 1]) for (const [off, from] of [[21, 150], [-21, 165], [74, 190], [-74, 180], [118, 240], [-118, 230]]) for (let x = from; x < 640; x += 25) {
      const r = rand(x * 0.37 + off, b.s + side * 7), lat = x - halfWidth(b.u)
      if (r > density * (1 - smooth(360, 640, x) * 0.55) || cross(lat) < 13) continue
      const kind = r < 0.07 && cross(lat + 14) > 26 ? 'row' : ['house_a', 'house_d', 'house_b', 'house_c'][Math.floor(rand(x * 1.7, off + b.s) * 4)]
      if (kind === 'row') x += 14
      add(b.u + off + (rand(x, 3) - 0.5) * 3, side * (x - halfWidth(b.u)), 0.92 + rand(x, 8) * 0.18, off > 0 ? 0 : Math.PI, kind)
      if (rand(x, off + 5) < 0.6) add(b.u + off + (off > 0 ? 13 : -13) + (rand(x, 12) - 0.5) * 5, side * (x - halfWidth(b.u) + 9), 0.5 + rand(x, 13) * 0.4, rand(x, 14) * 6.28, kinds[Math.floor(rand(x, off + 15) * kinds.length)])
    }
  })
  const farms = []
  for (let k = 0, n = 0; k < 400 && n < 16; k++) { // a few farms out among the fields
    const u = 300 + rand(k, 71) * (U_END - 600), lat = (rand(k, 72) < 0.5 ? -1 : 1) * (170 + rand(k, 73) * 240)
    if (BRIDGES.some((b) => Math.abs(b.u - u) < 300) || farms.some((q) => Math.abs(q[0] - u) < 240)) continue
    farms.push([u, lat, 1, rand(k, 74) * 6.28]); n++
  }
  for (const [u, lat, size, turn] of farms) if (inWin(u)) { (wild.barn ??= []).push([u, lat, size, turn]); (wild.house_a ??= []).push([u + 34, lat + Math.sign(lat) * 16, 1, turn + 1.6]) }
  wild.mill = [[4240, 120, 1, 0], [6390, -74, 1.1, Math.PI / 2], [5400, 130, 0.9, 0]].filter(([u]) => inWin(u))
  if (winter && !light) BRIDGES.forEach((b, bi) => { // tufts of dry grass through the snow, close to where the camera stands
    if (!inWin(b.u, 400)) return
    for (let k = 0; k < 420; k++) {
      const u = b.u - 390 + rand(k, bi + 41.3) * 560, lat = (rand(k, bi + 42.7) < 0.5 ? -1 : 1) * (12.4 + rand(k, bi + 43.9) ** 1.9 * 74)
      if (noise(u * 0.045 + bi * 7, lat * 0.07) < 0.5 || !clear(u, lat)) continue
      add(u, lat, 0.2 + rand(k, bi + 44.1) * 0.24, rand(k, bi + 45.5) * 6.28, 'reeds')
    }
  })
  /** The houses round one bridge, where they really stand: [x, y, z, turn, size, kind]. */
  const homesAt = (i) => BRIDGES[i] ? Object.keys(sets[i]).filter((k) => /house|row/.test(k)).flatMap((k) => sets[i][k].filter((_, j) => rand(j, k.length + 2.2) < 0.62).map(([u, lat, size, turn]) => { const L = (Math.sign(lat) || 1) * across(u, Math.abs(lat)), q = pose(u, L, {}); return [q.x, groundY(u, L), q.z, q.h + turn, size, k, Math.abs(lat)] })).sort((a, b) => a[6] - b[6]) : []
  const isHouse = (k) => /house|row|mill|barn/.test(k), isTree = (k) => /bare|conifer|tree/.test(k), foot = (k) => (/mill/.test(k) ? 26 : /row/.test(k) ? 17 : /house/.test(k) ? 10.5 : /barn/.test(k) ? 2.2 : /conifer/.test(k) ? 3.4 : /reeds|dogwood/.test(k) ? 1.8 : 2.2)
  const wear = (k) => (k === 'mill' ? dressed('brick', brick) : k === 'barn' ? dressed('barn', barn) : k === 'dogwood' ? dressed('red', red, { gain: 0.72, plain: true }) : k === 'reeds' ? dressed('straw', straw, { gain: 0.72, plain: true }) : isHouse(k) ? dressed('card', card, { walls: true }) : dressed('leaf', leaf, { gain: 0.72, plain: true }))
  const plainer = { bare2: 'bare1', conifer1: 'conifer0', conifer2: 'conifer0', tree2: 'tree1', house_c: 'house_a' } // from a distance, close cousins share one shape
  const gather = (into, k, list) => (into[k] ??= []).push(...list), resize = (list, r) => list.map(([u, lat, size, turn, rank]) => [u, lat, size * r, turn, rank, -1])
  const light_ = {}, soles = [], glowing = []
  for (const [box, home] of [[wild, -1], ...sets.map((x, i) => [x, i])]) for (const k in box) {
    box[k] = ranked(box[k], home); gather(light_, plainer[k] ?? k, box[k])
    if (!light) soles.push(...resize(box[k], foot(k))); if (isHouse(k)) glowing.push(...resize(box[k], k === 'mill' ? 44 : 19))
  }
  for (const k in light_) plant(group, `props/${k}_${/mill|barn/.test(k) ? 2 : 0}`, light_[k], wear(k), { crowd: true })
  if (wood.length) {
    const clearings = [...(wild.barn ?? []), ...wild.mill], kept = wood.filter(([u, lat]) => !clearings.some(([a, b]) => Math.abs(a - u) < 46 && Math.abs(b - lat) < 40)), list = kept.map(([u, lat, size, turn, kind], i) => [u, lat, size, turn, Math.abs(lat) > EDGE - 12 ? 0.985 : rand(i, 11.3) * 0.96, speciesMark(kind)])
    if (!light) kept.forEach(([u, lat, size, turn, kind, alone], i) => alone && soles.push([u, lat, EVERGREEN.includes(kind) ? size * 0.22 : size * 0.15, turn, list[i][4], -1]))
    pending.push(Promise.all([unrollForest(light && !new URLSearchParams(location.search).has('fine'), !winter), lay(group, treeCard, list, forestCoat(settle, !winter), { name: 'forest', crowd: true, order: 3, cast: false, lasting: true }),
      lay(group, treeCard, kept.map(([u, lat, size, turn, kind, alone], i) => [u, lat, size, turn, list[i][4], shadeMark(kind, lat, alone)]), forestShade(settle, EDGE, !winter), { name: 'tree shadows', kind: 'shade', cast: false, order: 2.5 })]))
  }
  if (soles.length) pending.push(lay(group, FLAT, soles, contactShadow(), { cast: false, order: 1, kind: 'contact' }))
  // the full trees and houses round each bridge. Only what stands close to the camera's path shows every twig, and no shadow ever does.
  const near = sets.map(() => { const g = new THREE.Group(); g.visible = false; group.add(g); return g }), loaded = sets.map(() => null)
  const eyes = BRIDGES.map((b) => { const [turn, , close] = b.look ?? [0, 0, 1], d = (b.kind === 'lift' ? 300 : 205) * close, q = pose(b.u, 0, {}), az = q.h + ((190 + turn) * Math.PI) / 180; return [q.x, q.z, Math.sin(az) * d, Math.cos(az) * d, d] })
  const beside_ = (i, [u, lat]) => { const [bx, bz, dx, dz, d] = eyes[i], q = pose(u, (Math.sign(lat) || 1) * across(u, Math.abs(lat)), {}), x = q.x - bx, z = q.z - bz, t = Math.min(1.15, Math.max(0, (x * dx + z * dz) / (d * d))); return Math.hypot(x - dx * t, z - dz * t) < 70 + 75 * t }
  function dress(i) {
    return (loaded[i] ??= (async () => {
      const full = {}, mid = {}, g = near[i], jobs = [], free = (list) => list.map((x) => [...x.slice(0, 5), -1])
      for (const k in sets[i]) {
        const list = free(sets[i][k])
        if (!isTree(k)) { full[k] = list; continue }
        for (const x of list) beside_(i, x) ? gather(full, k, [x]) : gather(mid, plainer[k] ?? k, [x])
      }
      for (const k in full) jobs.push(plantNow(g, `props/${k}_2`, full[k], wear(k), { cast: isHouse(k) }))
      for (const k in mid) jobs.push(plantNow(g, `props/${k}_1`, mid[k], wear(k), { cast: false }))
      const shade = {}; for (const box of [full, mid]) for (const k in box) if (!isHouse(k)) gather(shade, plainer[k] ?? k, box[k])
      for (const k in shade) jobs.push(plantNow(g, `props/${k}_${isTree(k) ? 1 : 0}`, shade[k], wear(k), { only: 'shadow', layer: 3 }))
      await Promise.all(jobs)
      return (loaded[i] = true)
    })())
  }
  /** Swap in the full trees and houses around one bridge. */
  function focus(u, on) {
    const i = BRIDGES.reduce((a, b, k) => (Math.abs(b.u - u) < Math.abs(BRIDGES[a].u - u) ? k : a), 0), want = on && !light && Math.abs(BRIDGES[i].u - u) < 520
    if (want) dress(i)
    near.forEach((g, k) => (g.visible = want && k === i && loaded[k] === true))
    if (near.some((g) => g.visible !== g.was)) { for (const g of near) g.was = g.visible; recount() }
    shownAt.value = near[i].visible ? i : -99
  }
  const post = palette({ mast: '#8d979c' })
  // what a working wall carries: something to tie up to, and a way out of the water
  const moor = [], rungs = [], open_ = (u) => lockNear(u) < 0.05 && BRIDGES.every((b) => Math.abs(b.u - u) > 34)
  for (const side of [-1, 1]) { for (let u = 60; u < U_END - 60; u += light ? 48 : 24) if (inWin(u) && open_(u)) moor.push([u, side * 0.95, 1, 0]); for (let u = 84; u < U_END - 60; u += light ? 144 : 72) if (inWin(u) && open_(u)) rungs.push([u, side * 0.001, 1, side > 0 ? 0 : Math.PI]) }
  const iron = dressed('iron', palette({ dark: '#2d3338', gear: '#d9a62a', steel: '#6d777c', canvas: winter ? '#f4f7f9' : '#44433d' }), { gain: 0, plain: true })
  plant(group, 'props/bollard_9', ranked(moor), iron, { mirrored: true, small: true }); plant(group, 'props/ladder_2', ranked(rungs), iron, { mirrored: true, small: true })
  const posts = ranked([...lamps, ...BRIDGES.flatMap((b) => [-1, 1].flatMap((s) => [-150, -104, -58, 58, 104, 150].map((d) => [b.u + d, s * 8.9, 0.8, s > 0 ? Math.PI : 0])))].filter(([u]) => inWin(u))), huts = ranked(locks.flatMap((l) => [-1, 1].map((s) => [l.c - 20, s * 30, 1, s > 0 ? 0 : Math.PI])))
  plant(group, 'props/lamp_2', posts, dressed('post', post), { mirrored: true }); plant(group, 'props/lockhouse_2', huts, dressed('works', works))
  glowing.push(...resize(huts, 20))
  pending.push(lay(group, FLAT, glowing, lightPool('window', 0.2, 0.42, '#ffbe84'), { cast: false, order: 2, kind: 'pool' }))
  pending.push(lay(group, FLAT, posts.map(([u, lat, size, turn, rank]) => [u, lat, size * 13, turn, rank, -(Math.abs(lat) - 0.1)]), lightPool('lamp', 0.3, 0.34, '#ffcb96', true), { cast: false, order: 2, kind: 'pool' }))
  const mine = [...pending]
  function dispose() {
    group.userData.gone = true; scene.remove(group)
    forget((mesh) => { for (let o = mesh; o; o = o.parent) if (o === group) return true; return false })
    group.traverse((o) => o.geometry?.dispose())
  }
  return { group, focus, work, homesAt, get gates() { return leaves }, dress: light ? async () => {} : dress, rise: block.rise, ready: () => Promise.all(mine), window: win, dispose }
}
