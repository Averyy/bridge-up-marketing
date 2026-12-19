const W = 1200, H = 1800, FOCAL = 4 * H, FIRST = 18, STEP = 2, DELAY = 90
const POSES = { wide: { from: 14, to: -8, rise: 32 }, narrow: { from: 10, to: 0, rise: 20 } }
const EYE = [0, -7.6, 0.9], FAR = Math.hypot(...EYE), AHEAD = EYE.map((v) => -v / FAR), UP = [0, -AHEAD[2], AHEAD[1]], LEAN = (86 * Math.PI) / 180, FACE = 0.0415

const plane = (degrees) => {
  const a = (degrees * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cl = Math.cos(LEAN), sl = Math.sin(LEAN)
  const across = [ca, sl * sa, -cl * sa], along = [0, cl, sl], out = [sa, -sl * ca, cl * ca], middle = out.map((v, i) => v * FACE - EYE[i])
  const columns = [across, along, middle].map((v) => { const x = v[0], y = v[1] * UP[1] + v[2] * UP[2], z = v[1] * AHEAD[1] + v[2] * AHEAD[2]; return [FOCAL * x + (W / 2) * z, -FOCAL * y + (H / 2) * z, z] })
  return [0, 1, 2].map((r) => columns.map((c) => c[r]))
}
const inverse = ([[a, b, c], [d, e, f], [g, h, i]]) => {
  const n = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g)
  return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map((row) => row.map((v) => v / n))
}
const times = (p, q) => p.map((row) => [0, 1, 2].map((c) => row[0] * q[0][c] + row[1] * q[1][c] + row[2] * q[2][c]))
const css = (m, s) => { const k = 1 / m[2][2], [a, b, c] = m.map((row) => row.map((v) => v * k)); return `matrix3d(${[a[0], b[0], 0, c[0] / s, a[1], b[1], 0, c[1] / s, 0, 0, 1, 0, a[2] * s, b[2] * s, 0, 1].map((v) => +v.toFixed(9)).join(',')})` }
const ease = (x) => { let t = x; for (let k = 0; k < 6; k++) { const u = 1 - t; t -= (0.99 * u * u * t + 2.01 * u * t * t + t ** 3 - x) / Math.max(0.2, 0.99 * u * u + 2.04 * u * t + 0.99 * t * t) } return t * t * (3 - 2 * t) }

const GONE = 0.0001
let rides = typeof ViewTimeline === 'function' && CSS.supports('animation-timeline', 'view()') && matchMedia('(pointer: coarse)').matches
const keys = (pose) => {
  const at = Array.from({ length: 49 }, (_, i) => i / 48), turns = (pose.from - pose.to) / STEP
  for (let k = 1; k < turns; k++) { let a = 0, b = 1; for (let n = 0; n < 30; n++) { const m = (a + b) / 2; if (ease(m) * turns < k) a = m; else b = m } at.push((a + b) / 2) }
  return at.sort((a, b) => a - b)
}
const asked = new Map()
let helper = null, count = 0, resting = 0
const dismiss = () => { helper?.terminate(); helper = null; for (const answer of asked.values()) answer(null); asked.clear() }
const away = (url, width, height) => new Promise((answer) => {
  if (!helper) {
    helper = new Worker(new URL('./photo-worker.js', import.meta.url), { type: 'module' })
    helper.onmessage = ({ data: { id, bitmap } }) => { asked.get(id)?.(bitmap ?? null); asked.delete(id); clearTimeout(resting); if (!asked.size) resting = setTimeout(dismiss, 5000) }
    helper.onerror = (e) => { e.preventDefault?.(); dismiss() }
  }
  clearTimeout(resting); asked.set(++count, answer); helper.postMessage({ id: count, url: new URL(url, location.href).href, width, height })
})
const photo = async (url, width, height) => {
  const done = await away(url, width, height).catch(() => null)
  if (done) return done
  const image = new Image(); image.src = url; await image.decode(); return image
}

export function turntable(kit, onLight, quiet) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 820px)'), adds = CSS.supports('mix-blend-mode', 'plus-lighter')
  const box = Object.assign(document.createElement('div'), { className: 'spin' }); box.setAttribute('aria-hidden', 'true'); kit.append(box)
  let frames = [], pose = null, key = '', x = 1, last = 0, near = false, running = false, driven = [], track = null, fitted = 0, begun = false, free = false
  const close = () => kit.getBoundingClientRect().top < innerHeight * 1.6
  const spare = () => new Promise((r) => { if (window.requestIdleCallback) requestIdleCallback(r, { timeout: 400 }); else setTimeout(r, 120) })
  const progress = () => { const r = kit.getBoundingClientRect(), from = innerHeight, to = (innerHeight - r.height) / 2; return Math.min(1, Math.max(0, (from - r.top) / Math.max(1, from - to))) }
  const seen = (x) => {
    const e = ease(x), angle = pose.from + (pose.to - pose.from) * e, f = (pose.from - angle) / STEP, i = Math.min(frames.length - 2, Math.floor(f + 1e-6)), t = Math.max(0, f - i)
    return { e, angle, share: (k) => (k === i ? (adds ? 1 - t : 1) : k === i + 1 ? t : 0) }
  }
  const drive = () => {
    for (const a of driven) a.cancel()
    track ??= new ViewTimeline({ subject: kit, axis: 'block' }); fitted = kit.clientWidth
    const at = keys(pose).map((x) => [x, seen(x)]), s = fitted / W, how = { timeline: track, rangeStart: 'cover 0%', rangeEnd: 'cover 50%', fill: 'both' }
    driven = [box.animate(at.map(([offset, { e }]) => ({ offset, transform: `translateY(${((1 - e) * pose.rise).toFixed(3)}px)` })), how)]
    frames.forEach(({ canvas, back, at: own }, k) => {
      driven.push(canvas.animate(at.map(([offset, { angle, share }]) => ({ offset, opacity: Math.max(GONE, share(k)), transform: css(times(plane(Math.min(own + STEP, Math.max(own - STEP, angle))), back), s) })), how))
    })
    watch(1)
  }
  const watch = (left) => setTimeout(() => {
    if (!rides || !driven.length || track.currentTime !== null) return
    if (left) return watch(left - 1)
    rides = false; for (const a of driven) a.cancel(); driven = []; draw(); go()
  }, 250)
  const draw = () => {
    if (rides) return drive()
    const { e, angle, share } = seen(x), now = plane(angle), s = kit.clientWidth / W
    box.style.transform = `translateY(${((1 - e) * pose.rise).toFixed(2)}px)`
    frames.forEach(({ canvas, back, at }, k) => {
      const much = share(k)
      canvas.style.opacity = much > 0.002 ? much.toFixed(3) : '0'
      if (much > 0.002) canvas.style.transform = Math.abs(at - angle) < 1e-4 ? 'none' : css(times(now, back), s)
    })
  }
  const tick = (now) => {
    const goal = progress(), dt = Math.min(50, now - last); last = now
    x += (goal - x) * (1 - Math.exp(-dt / DELAY)); if (Math.abs(goal - x) < 0.0004) x = goal
    draw(); if (x === goal || !near) running = false; else requestAnimationFrame(tick)
  }
  const go = () => { if (rides || running || !near || !frames.length) return; running = true; last = performance.now(); requestAnimationFrame(tick) }
  const load = async () => {
    begun = true
    if (calm.matches) { for (const a of driven) a.cancel(); driven = []; key = ''; frames = []; kit.classList.remove('turning'); box.replaceChildren(); return }
    const light = document.body.dataset.light === 'night' ? 'night' : 'day', want = `${light} ${narrow.matches}`
    if (want === key) return go()
    key = want
    const next = POSES[narrow.matches ? 'narrow' : 'wide'], made = [], width = Math.min(W, Math.ceil(kit.clientWidth * devicePixelRatio) || W)
    const height = Math.round((width * H) / W), angles = Array.from({ length: (next.from - next.to) / STEP + 1 }, (_, k) => next.from - k * STEP), coming = []
    const bring = (k) => (coming[k] ??= photo(`/shots/${kit.dataset.turn}-turn/${light}/${String(FIRST - angles[k] + 1).padStart(2, '0')}.avif`, width, height))
    const turn = () => { if (!close()) return spare(); for (const k of angles.keys()) bring(k).catch(() => {}) }
    try {
      for (const [k, at] of angles.entries()) {
        await turn(); const image = await bring(k); if (key !== want) return
        await turn(); if (key !== want) return
        const canvas = Object.assign(document.createElement('canvas'), { width, height })
        const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, canvas.width, canvas.height); image.close?.(); made.push({ canvas, at, back: inverse(plane(at)) })
        canvas.style.opacity = '0'; if (!frames.length) box.append(canvas)
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
      }
    } catch { if (key === want) key = ''; return }
    if (key !== want) return
    const goal = progress(); if (!frames.length) x = goal > 0 ? 1 : 0
    frames = made; pose = next; box.replaceChildren(...made.map((m) => m.canvas)); draw(); kit.classList.add('turning'); go()
  }
  const start = () => { if (near && (free || scrollY > 4)) load() }
  new IntersectionObserver(([e]) => { near = e.isIntersecting; start() }, { rootMargin: narrow.matches ? '60% 0px' : '200% 0px' }).observe(kit)
  addEventListener('scroll', () => { if (!begun) start(); go() }, { passive: true }); addEventListener('resize', () => { if (rides) { if (frames.length && kit.clientWidth !== fitted) draw(); return } if (near && frames.length) draw(); go() })
  const again = () => { if (near || begun) load() }
  onLight(again); calm.addEventListener('change', again); narrow.addEventListener('change', again)
  quiet.then(() => setTimeout(() => { free = true; if (near || narrow.matches) load() }, 900))
}
