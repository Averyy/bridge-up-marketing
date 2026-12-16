export const rand = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
export const SIZE = 512, N = 256
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)
function octave(f, seed) { // one seamless layer with f cells across, about -0.7 to 0.7
  const g = new Float32Array(f * f * 2), out = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < f * f; i++) { const a = rand(i * 0.731 + seed, seed * 1.37 + (i % 97)) * Math.PI * 2; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a) }
  for (let y = 0; y < SIZE; y++) {
    const v = (y / SIZE) * f, j = Math.floor(v), b = v - j, fb = fade(b), r0 = j * f, r1 = ((j + 1) % f) * f
    for (let x = 0; x < SIZE; x++) {
      const u = (x / SIZE) * f, i = Math.floor(u), a = u - i, fa = fade(a), i1 = (i + 1) % f
      const p = (r0 + i) * 2, q = (r0 + i1) * 2, r = (r1 + i) * 2, s = (r1 + i1) * 2
      const top = (g[p] * a + g[p + 1] * b) * (1 - fa) + (g[q] * (a - 1) + g[q + 1] * b) * fa, low = (g[r] * a + g[r + 1] * (b - 1)) * (1 - fa) + (g[s] * (a - 1) + g[s + 1] * (b - 1)) * fa
      out[y * SIZE + x] = top * (1 - fb) + low * fb
    }
  }
  return out
}
const byte = (x) => Math.max(0, Math.min(255, Math.round(x * 255)))
function soft() {
  const d = new Uint8Array(SIZE * SIZE * 4)
  ;[8, 16, 32, 64].forEach((f, c) => octave(f, c * 7.7 + 1).forEach((v, i) => (d[i * 4 + c] = byte(v * 0.78 + 0.5))))
  return d
}
function ripple() {
  const d = new Uint8Array(SIZE * SIZE * 4)
  const h = new Float32Array(SIZE * SIZE)
  for (const [f, a] of [[5, 1], [11, 0.5], [23, 0.27], [47, 0.14]]) octave(f, f * 3.1).forEach((v, i) => (h[i] += v * a))
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, dx = h[y * SIZE + ((x + 1) % SIZE)] - h[y * SIZE + ((x + SIZE - 1) % SIZE)], dy = h[((y + 1) % SIZE) * SIZE + x] - h[((y + SIZE - 1) % SIZE) * SIZE + x]
    d[i * 4] = byte(dx * 4 + 0.5); d[i * 4 + 1] = byte(dy * 4 + 0.5); d[i * 4 + 2] = byte(h[i] * 0.5 + 0.5); d[i * 4 + 3] = 255
  }
  return d
}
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
  const ks = 1 / Math.sqrt(s / (N * N)), kh = 1 / Math.sqrt(h / (N * N)), d = new Float32Array(N * N * 4)
  for (let i = 0; i < N * N; i++) { const a = sr[i] * ks, b = si[i] * ks; d[i * 4] = a; d[i * 4 + 1] = b; d[i * 4 + 2] = (a * a + b * b) / 2; d[i * 4 + 3] = hr[i] * kh }
  return d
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
  return d
}
const work = { soft, ripple, wind, net }, made = {}
export const grain = (name) => (made[name] ??= work[name]())
export async function workAhead() { for (const name in work) { await new Promise((r) => setTimeout(r)); grain(name) } }
