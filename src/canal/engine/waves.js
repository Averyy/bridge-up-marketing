// Pictures of real water, worked out once when the page opens.
// The wind waves come from a spectrum (Cox and Munk: every octave of small waves is about equally steep), turned into a surface
// with a Fourier transform. Each point keeps its slope and how steep its neighbours are, so when waves get too small to see,
// the water goes rough instead of flat. That is what stops it looking like plastic.
import * as THREE from 'three/webgpu'
import { texture } from 'three/tsl'
import { rand } from './kit.js'

const N = 256
/** Inverse Fourier transform, in place, along one row or column. */
function turn(re, im, at, step) {
  for (let i = 1, j = 0; i < N; i++) {
    let b = N >> 1
    for (; j & b; b >>= 1) j ^= b
    j ^= b
    if (i < j) { const p = at + i * step, q = at + j * step; let t = re[p]; re[p] = re[q]; re[q] = t; t = im[p]; im[p] = im[q]; im[q] = t }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const a = (2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a), h = len >> 1
    for (let i = 0; i < N; i += len) {
      let cr = 1, ci = 0
      for (let k = 0; k < h; k++) {
        const p = at + (i + k) * step, q = p + h * step, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti
        const n = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = n
      }
    }
  }
}
const both = (re, im) => { for (let i = 0; i < N; i++) turn(re, im, i * N, 1); for (let i = 0; i < N; i++) turn(re, im, i, N) }

function wind() {
  const A = () => new Float64Array(N * N), cr = A(), ci = A(), sr = A(), si = A(), hr = A(), hi = A()
  const wrap = (k) => (k + N) % N, LO = 5, HI = 25
  for (let y = -HI * 1.6 | 0; y <= HI * 1.6; y++) for (let x = -HI * 1.6 | 0; x <= HI * 1.6; x++) {
    const k = Math.hypot(x, y); if (k < LO * 0.7 || k > HI * 1.5) continue
    const band = Math.min(1, Math.max(0, (k / LO - 0.7) / 0.4)) * Math.min(1, Math.max(0, (1.5 - k / HI) / 0.6)), ahead = Math.max(0, x / k), i = wrap(y) * N + wrap(x)
    const a = (band * (ahead ** 3 + 0.02)) / (k * k), f = rand(x * 1.37 + 91, y * 2.11 + 17) * Math.PI * 2, g = Math.sqrt(-Math.log(rand(x * 3.1 + 5, y * 1.7 + 43) * 0.998 + 0.001))
    cr[i] = a * g * Math.cos(f); ci[i] = a * g * Math.sin(f)
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, j = wrap(-y) * N + wrap(-x), r = cr[i] + cr[j], m = ci[i] - ci[j], kx = x < N / 2 ? x : x - N, ky = y < N / 2 ? y : y - N
    hr[i] = r; hi[i] = m
    const xr = -m * kx, xi = r * kx, yr = -m * ky, yi = r * ky // slope = i k h, both slopes carried in one transform
    sr[i] = xr - yi; si[i] = xi + yr
  }
  both(sr, si); both(hr, hi)
  let s = 0, h = 0
  for (let i = 0; i < N * N; i++) { s += (sr[i] * sr[i] + si[i] * si[i]) / 2; h += hr[i] * hr[i] }
  const ks = 1 / Math.sqrt(s / (N * N)), kh = 1 / Math.sqrt(h / (N * N)), d = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat
  for (let i = 0; i < N * N; i++) { const a = sr[i] * ks, b = si[i] * ks; d[i * 4] = half(a); d[i * 4 + 1] = half(b); d[i * 4 + 2] = half((a * a + b * b) / 2); d[i * 4 + 3] = half(hr[i] * kh) }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
/** Foam is a net of bubbles with holes in it. r: the net, coarse. g: the net, fine. */
function net() {
  const d = new Uint8Array(N * N * 4)
  ;[[13, 1], [29, 7]].forEach(([f, seed], c) => {
    const px = new Float32Array(f * f), py = new Float32Array(f * f)
    for (let i = 0; i < f * f; i++) { px[i] = rand(i * 1.91 + seed, seed * 3.3); py[i] = rand(i * 2.73 + seed, seed * 5.1 + 9) }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * f, v = (y / N) * f, i = Math.floor(u), j = Math.floor(v)
      let a = 9, b = 9
      for (let m = -1; m <= 1; m++) for (let n = -1; n <= 1; n++) {
        const k = ((j + m + f) % f) * f + ((i + n + f) % f), e = Math.hypot(i + n + px[k] - u, j + m + py[k] - v)
        if (e < a) { b = a; a = e } else if (e < b) b = e
      }
      d[(y * N + x) * 4 + c] = Math.max(0, Math.min(255, 255 * (1 - (b - a) * 1.25)))
    }
  })
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
let windTex = null, netTex = null
export async function prepareWaves(step) { windTex ??= wind(); await step(); netTex ??= net() }
/** Slope across and along, mean square slope, height. Steepness is 1 on average; waves travel towards +x. */
export const waves = (at) => texture((windTex ??= wind()), at)
export const bubbles = (at) => texture((netTex ??= net()), at)
