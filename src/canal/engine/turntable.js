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

export function turntable(kit, onLight) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), narrow = matchMedia('(max-width: 820px)'), adds = CSS.supports('mix-blend-mode', 'plus-lighter')
  const box = Object.assign(document.createElement('div'), { className: 'spin' }); box.setAttribute('aria-hidden', 'true'); kit.append(box)
  let frames = [], pose = null, key = '', x = 1, last = 0, near = false, running = false
  const progress = () => { const r = kit.getBoundingClientRect(), from = innerHeight, to = (innerHeight - r.height) / 2; return Math.min(1, Math.max(0, (from - r.top) / Math.max(1, from - to))) }
  const draw = () => {
    const e = ease(x), angle = pose.from + (pose.to - pose.from) * e, f = (pose.from - angle) / STEP, i = Math.min(frames.length - 2, Math.floor(f + 1e-6)), t = Math.max(0, f - i), now = plane(angle), s = kit.clientWidth / W
    box.style.transform = `translateY(${((1 - e) * pose.rise).toFixed(2)}px)`
    frames.forEach(({ canvas, back, at }, k) => {
      const share = k === i ? (adds ? 1 - t : 1) : k === i + 1 ? t : 0
      canvas.style.opacity = share > 0.002 ? share.toFixed(3) : '0'
      if (share > 0.002) { canvas.style.transform = Math.abs(at - angle) < 1e-4 ? 'none' : css(times(now, back), s) }
    })
  }
  const tick = (now) => {
    const goal = progress(), dt = Math.min(50, now - last); last = now
    x += (goal - x) * (1 - Math.exp(-dt / DELAY)); if (Math.abs(goal - x) < 0.0004) x = goal
    draw(); if (x === goal || !near) running = false; else requestAnimationFrame(tick)
  }
  const go = () => { if (running || !near || !frames.length) return; running = true; last = performance.now(); requestAnimationFrame(tick) }
  const load = async () => {
    if (calm.matches) { key = ''; frames = []; kit.classList.remove('turning'); box.replaceChildren(); return }
    const light = document.body.dataset.light === 'night' ? 'night' : 'day', want = `${light} ${narrow.matches}`
    if (want === key) return go()
    key = want
    const next = POSES[narrow.matches ? 'narrow' : 'wide'], made = [], width = Math.min(W, Math.ceil(kit.clientWidth * devicePixelRatio) || W)
    const pictures = Array.from({ length: (next.from - next.to) / STEP + 1 }, (_, k) => { const at = next.from - k * STEP, image = new Image(); image.src = `/shots/${kit.dataset.turn}-turn/${light}/${String(FIRST - at + 1).padStart(2, '0')}.avif`; return { at, image } })
    try {
      for (const { at, image } of pictures) {
        await image.decode(); if (key !== want) return
        const canvas = Object.assign(document.createElement('canvas'), { width, height: Math.round((width * H) / W) })
        const g = canvas.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, canvas.width, canvas.height); made.push({ canvas, at, back: inverse(plane(at)) })
        canvas.style.opacity = '0'; if (!frames.length) box.append(canvas)
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r)))
      }
    } catch { if (key === want) key = ''; return }
    if (key !== want) return
    const goal = progress(); if (!frames.length) x = goal > 0 ? 1 : 0
    frames = made; pose = next; box.replaceChildren(...made.map((m) => m.canvas)); draw(); kit.classList.add('turning'); go()
  }
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near) load() }, { rootMargin: narrow.matches ? '60% 0px' : '200% 0px' }).observe(kit)
  addEventListener('scroll', go, { passive: true }); addEventListener('resize', () => { if (near && frames.length) draw(); go() })
  const again = () => { if (near) load() }
  onLight(again); calm.addEventListener('change', again); narrow.addEventListener('change', again)
}
