// Crowds: every tree, house, reed, lamp post and bollard along the canal, about fourteen thousand things.
// At any moment three quarters of them are behind the camera or off to one side, so before a picture is drawn this picks out the ones that
// are in it and sends only those. It looks again when the camera has really moved, and allows a margin, so nothing is ever seen to arrive.
import * as THREE from 'three/webgpu'
import { cut, night, rise, sight, smooth, swell } from './kit.js'
import { settled } from './quiet.js'
import { sunDir } from './sky.js'

const WIDE = 9, CELL = 160 // numbers kept for each thing; and metres across a square of country that is kept or dropped in one go
const crowds = [], was = { sight: 0, x: 1e9, y: 0, z: 0, dx: 0, dy: 0, dz: 0, p: [0, 0, 0, 0], swell: -1, rise: 0, shown: 0, flags: '' }, look = new THREE.Vector3(), M = new THREE.Matrix4(), planes = new Float64Array(20)
let fresh = true

/** Neighbours first, so that whole squares can be skipped. Each item starts with how far along the canal it is, and how far from it. */
const square = (x) => Math.floor(x[0] / CELL) * 64 + Math.floor((x[1] + 1600) / CELL)
export const inSquares = (list) => [...list].sort((a, b) => square(a) - square(b))

/**
 * `all` holds nine numbers for each thing: its place and size, the way its bank moves when seen from afar, and the bridge it belongs to.
 * `gain` is how much it grows when seen from afar, `far` how many metres off it can still be seen.
 */
export function crowd(src, list, all, material, { name, cast, lasting = false, mirrored, far = Infinity, kind = '' }) {
  const n = list.length, now = new Float32Array(n * WIDE), data = new THREE.InstancedInterleavedBuffer(now, WIDE, 1), g = new THREE.InstancedBufferGeometry()
  data.setUsage(THREE.DynamicDrawUsage)
  for (const a in src.attributes) g.setAttribute(a, src.attributes[a])
  g.setIndex(src.index); g.setAttribute('spot', new THREE.InterleavedBufferAttribute(data, 4, 0)); g.setAttribute('way', new THREE.InterleavedBufferAttribute(data, 4, 4)); g.setAttribute('home', new THREE.InterleavedBufferAttribute(data, 1, 8)); g.instanceCount = 0
  if (!src.boundingSphere) src.computeBoundingSphere()
  const s = src.boundingSphere, mesh = settled(new THREE.Mesh(g, material)), cells = []
  mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = cast; mesh.name = name; mesh.userData.soon = kind === 'pool' ? () => night.value > 0.25 : () => true
  for (let i = 0; i < n;) {
    let j = i, x = 0, y = 0, z = 0, wx = 0, wy = 0, wz = 0, r = 0; const k = square(list[i])
    while (j < n && square(list[j]) === k) { const o = j * WIDE; x += all[o]; y += all[o + 1]; z += all[o + 2]; wx += all[o + 4]; wy += all[o + 5]; wz += all[o + 6]; j++ }
    const m = j - i; x /= m; y /= m; z /= m; wx /= m; wy /= m; wz /= m
    for (let q = i; q < j; q++) { const o = q * WIDE; r = Math.max(r, Math.hypot(all[o] - x, all[o + 1] - y, all[o + 2] - z)) }
    cells.push([i, j, x, y, z, wx, wy, wz, r]); i = j
  }
  crowds.push({ flat: !!kind || / only/.test(name), mesh, all, now, data, cells, n, gain: material.userData.gain ?? 0.5, stay: material.userData.stay ?? 0, r: s.radius, off: Math.hypot(s.center.x, s.center.z), mid: s.center.y, cast, lasting, mirrored, far, kind }); fresh = true
  return mesh
}

/** Something about a crowd has changed that the camera knows nothing of. */
export const recount = () => { fresh = true }
export const forget = (gone) => { for (let i = crowds.length - 1; i >= 0; i--) if (gone(crowds[i].mesh)) crowds.splice(i, 1); fresh = true }
/** Design check: draw everything again, in view or not. */
export const everything = { on: false }

export function gather(camera, dist, shown) {
  const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, flags = `${dist > 480} ${dist > 1300} ${night.value > 0.3} ${cut.value < 0.12} ${everything.on}`, S = swell.value
  look.set(-e[8], -e[9], -e[10])
  const moved = Math.hypot(e[12] - was.x, e[13] - was.y, e[14] - was.z) > 3 || look.x * was.dx + look.y * was.dy + look.z * was.dz < 0.99995 || Math.abs(p[0] - was.p[0]) + Math.abs(p[5] - was.p[1]) + Math.abs(p[8] - was.p[2]) + Math.abs(p[9] - was.p[3]) > 0.006
  if (!fresh && !moved && Math.abs(S - was.swell) < 0.004 && Math.abs(rise.value - was.rise) < 0.01 && Math.abs(sight.value - was.sight) < 25 && shown === was.shown && flags === was.flags) return
  fresh = false; Object.assign(was, { x: e[12], y: e[13], z: e[14], dx: look.x, dy: look.y, dz: look.z, swell: S, rise: rise.value, sight: sight.value, shown, flags }); was.p[0] = p[0]; was.p[1] = p[5]; was.p[2] = p[8]; was.p[3] = p[9]
  // the edges of the picture, as planes: left, right, far, bottom, top
  const m = M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
  for (const [i, row, sign] of [[0, 0, 1], [1, 0, -1], [2, 2, -1], [3, 1, 1], [4, 1, -1]]) { const a = m[3] + sign * m[row], b = m[7] + sign * m[4 + row], c = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row], l = Math.hypot(a, b, c); planes.set([a / l, b / l, c / l, d / l], i * 4) }
  const up = rise.value, tall = S * 0.12 + 1, thin = smooth(0.1, 1.9, S), air = cut.value < 0.02 ? sight.value + 30 : Infinity, ex = e[12], ey = e[13], ez = e[14], lens = camera.near + 4 // the camera cannot see anything nearer than this. A tree it would cut through is left out whole, or its twigs would hang in the air.
  const sun = sunDir.value, flat = Math.hypot(sun.x, sun.z) || 1, long = Math.min(11, flat / Math.max(0.04, sun.y)), sx = -sun.x / flat, sz = -sun.z / flat // which way shadows fall, and how long they are for each metre of height
  for (const c of crowds) {
    const keep = 1.03 - (c.stay ? 1 - c.stay + 0.03 : 0.73) * thin, grow = S * c.gain + 1, casts = c.cast && (c.lasting || dist > 480), throws = casts || c.kind === 'shade', reach = c.kind === 'contact' ? (dist > 1300 ? Infinity : 1150) : c.far, limit = Math.min(air, reach), { all, now } = c
    const gone = (c.kind === 'contact' && S > 0.7) || (c.kind === 'pool' && night.value < 0.3) || (c.far < Infinity && S > 0.4)
    let k = 0
    c.mesh.castShadow = casts
    if (!gone) for (const [i0, i1, cx, cy, cz, wx, wy, wz, cr] of c.cells) {
      const X = cx + wx * S, Y = wy * up + (cy - wy) * tall, Z = cz + wz * S, big = (c.r * 2.4 + c.off) * grow * 1.35, throw_ = throws ? Math.min(170, c.r * 2 * grow * 1.35 * long) : 0, R = cr * 1.5 + S * 14 + big + throw_, D = Math.hypot(X - ex, Z - ez)
      if (D - R > limit) continue
      const pad = 4 + 0.02 * (D + R); let whole = D + R < limit && D - R > lens, out = false
      for (let q = 0, last = c.mirrored ? 12 : 20; q < last; q += 4) { const d = planes[q] * X + planes[q + 1] * Y + planes[q + 2] * Z + planes[q + 3] + pad; if (d < -R) { out = true; break } if (d < R) whole = false }
      if (out && !everything.on) continue
      for (let i = i0; i < i1; i++) {
        const o = i * WIDE, w = all[o + 3], lot = Math.floor(w)
        if (w - lot >= keep || (shown >= 0 && all[o + 8] === shown && c.kind !== 'pool')) continue // thinned out, or its full model is standing here instead
        if (!whole && !everything.on) {
          const size = (lot / 100) * grow, t = throws ? Math.min(170, c.r * 2 * size * long) / 2 : 0, bank = all[o + 5], x = all[o] + all[o + 4] * S + sx * t, y = bank * up + (all[o + 1] - bank) * tall + c.mid * size, z = all[o + 2] + all[o + 6] * S + sz * t, d2 = Math.hypot(x - ex, z - ez), r = (c.r + c.off) * size + t + 4 + 0.02 * d2
          if (d2 - r > limit) continue
          if (!c.flat && Math.hypot(d2, y - ey) < lens + c.r * size * 0.8) continue
          if (planes[0] * x + planes[1] * y + planes[2] * z + planes[3] < -r || planes[4] * x + planes[5] * y + planes[6] * z + planes[7] < -r) continue
          if (!c.mirrored && (planes[12] * x + planes[13] * y + planes[14] * z + planes[15] < -r || planes[16] * x + planes[17] * y + planes[18] * z + planes[19] < -r)) continue
        }
        for (let j = 0, b = k * WIDE; j < WIDE; j++) now[b + j] = all[o + j]
        k++
      }
    }
    c.mesh.geometry.instanceCount = k; c.mesh.visible = k > 0; c.mesh.stirred = (c.mesh.stirred ?? 0) + 1
    if (k) { c.data.clearUpdateRanges(); c.data.addUpdateRange(0, k * WIDE); c.data.needsUpdate = true }
  }
}
export const counted = () => crowds.map((c) => [c.mesh.name, c.mesh.geometry.instanceCount, c.n])
