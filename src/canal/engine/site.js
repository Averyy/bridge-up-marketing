// What every supporting page does: the light, live state, the canal at the foot of the page, and a few small movements.
import { BRIDGES, uToS, U_END } from './canal.js'
import { feed, onFeed, startFeed, inRecording } from './feed.js'
import { onLight, startLight } from './light.js'
import { column, profile } from './profile.js'
import { answer, clock, fresh, icon, inLines, live, paint, words, works } from './words.js'
import { intlLocale, t as tr } from './lang.js'
import { turntable } from './turntable.js'
import { raised, stillOf } from './stills.js'

const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)]
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const put = (el, text) => { if (el && el.textContent !== text) el.textContent = text }
const footWide = matchMedia('(min-width: 821px)'), footSvg = $('.foot-live')
const footSpan = () => {
  if (!footWide.matches) { footSvg.style.width = footSvg.style.marginLeft = ''; return 0 }
  const page = document.documentElement.clientWidth, box = footSvg.parentElement.getBoundingClientRect()
  footSvg.style.width = `${page}px`; footSvg.style.marginLeft = `${-box.left}px`
  return Math.round((page * 1240) / box.width / 10) * 10
}
let foot = footSvg && profile(footSvg, { full: footWide.matches, foot: true, span: footSpan() }), footFor = footSvg && `${footWide.matches}|${footSvg.viewBox.baseVal.width}`
const footRedraw = () => {
  const span = footSpan(); if (`${footWide.matches}|${span || 560}` === footFor) return
  foot = profile(footSvg, { full: footWide.matches, foot: true, span }); footFor = `${footWide.matches}|${footSvg.viewBox.baseVal.width}`; draw()
  const line = footSvg.querySelector('.waterline'); if (line) footSvg.style.setProperty('--len', Math.ceil(line.getTotalLength()))
}
if (footSvg) { footWide.addEventListener?.('change', footRedraw); let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(footRedraw, 150) }) }
if (footSvg && 'IntersectionObserver' in window) { const seen = new IntersectionObserver((all) => { if (all.some((e) => e.isIntersecting)) { const line = footSvg.querySelector('.waterline'); if (line) footSvg.style.setProperty('--len', Math.ceil(line.getTotalLength())); requestAnimationFrame(() => footSvg.classList.add('shown')); seen.disconnect() } }, { threshold: 0.35 }); footSvg.classList.add('later'); seen.observe(footSvg) }
const climb = $('#climb') && profile($('#climb'), { full: true }), line = $('#line') && column($('#line'))
let trip = null

const SHUT = ['closed', 'closing', 'opening', 'construction']
const day = new Intl.DateTimeFormat(intlLocale, { timeZone: 'America/Toronto', weekday: 'short', month: 'short', day: 'numeric' })
function draw() {
  for (const el of all('[data-bridge]')) {
    const l = live(el.dataset.bridge), st = l?.status ?? 'unknown', im = $('[data-icon]', el), src = icon(st)
    el.dataset.s = st; el.toggleAttribute('data-up', ['closed', 'closing', 'opening'].includes(st)); if (im && im.getAttribute('src') !== src) im.src = src // the picture shows the bridge up when it is up
    const w = words(l), shut = SHUT.includes(st) && st !== 'closing', e = $('[data-est]', el), est = shut ? (st === 'opening' ? w.long : w.est ? w.short : '') : ''
    put($('[data-short]', el), shut ? tr(st === 'construction' ? 'closedConstruction' : st === 'opening' ? 'statusOpening' : 'statusClosed') : w.short) // a closed bridge says so first, and its estimate gets a line of its own
    $('[data-short]', el)?.classList.toggle('sk', feed.state === 'loading'); im?.classList.toggle('sk', feed.state === 'loading')
    if (e) { put(e, est); e.hidden = !est }
  }
  for (const el of all('[data-line]')) {
    const l = live(el.dataset.line), st = l?.status ?? 'unknown', im = $('img', el), say = $('small', el), busy = feed.state === 'loading'
    el.dataset.s = st; if (im.getAttribute('src') !== icon(st)) im.src = icon(st); im.classList.toggle('sk', busy)
    if (!busy) put(say, inLines(words(l).short))
  }
  for (const el of all('[data-fresh]')) if (feed.state !== 'loading') { el.className = feed.recordedAt ? 'recorded' : feed.state; put(el, feed.state === 'live' ? fresh() : tr('statusUnavailable')) }
  for (const el of all('[data-span]')) { const l = live(el.dataset.span); if (feed.state === 'loading') { if (!el.querySelector('.sk')) el.innerHTML = tr('spanChecking', { label: el.dataset.label }) } else put(el, tr('spanStatus', { label: el.dataset.label, status: words(l).short.toLowerCase() })); el.dataset.s = l?.status ?? 'unknown' }
  for (const el of all('[data-answer]')) {
    const l = live(el.dataset.answer), spans = (el.dataset.spans ?? '').split(';').filter(Boolean).map((x) => x.split('|')), own = spans.find(([id]) => id === el.dataset.answer)
    const also = spans.filter((x) => x !== own).map(([id, label]) => { const o = live(id), st = o?.status ?? 'unknown'; return `<div class="also"><img src="${icon(st)}" alt=""${feed.state === 'loading' ? ' class="sk"' : ''}><span>${tr('alsoStatus', { label, status: feed.state === 'loading' ? tr('checkingLower') : words(o).short })}</span></div>` }).join('')
    paint(el, answer(l, el.dataset.name, { top: own ? `<p class="real">${own[1]}</p>` : '', detour: also, facts: [words(l).more, works(l), el.dataset.avg].filter(Boolean) }))
  }
  for (const el of all('[data-tally]')) {
    const ids = el.dataset.tally.split(','), shut = ids.filter((i) => SHUT.includes(live(i)?.status)).length, known = ids.filter((i) => (live(i)?.status ?? 'unknown') !== 'unknown').length, open = known - shut
    const soon = ids.filter((i) => live(i)?.status === 'closingSoon').length, also = soon ? tr('tallySoon', { count: soon }) : '', when = `<span class="moment">${tr(feed.recordedAt ? 'inRecording' : 'rightNow')}</span>` // open, but about to close, is said so
    const html = feed.state === 'loading' ? tr('tallyChecking') : !known ? tr('tallyDown') : known < ids.length || shut ? tr(known < ids.length ? 'tallyPartial' : 'tallyMixed', { open: tr('tallyOpen', { count: open }), shut: tr('tallyClosed', { count: shut }), also, count: ids.length - known, when }) : tr(open === 2 ? 'tallyBoth' : 'tallyAll', { count: open, also, when })
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html }
  }
  for (const el of all('[data-changed]')) { const l = live(el.dataset.changed); put(el, l?.since ? (Date.now() - l.since > 72e6 ? day.format(inRecording(l.since)) : clock.format(inRecording(l.since))) : feed.state === 'loading' ? tr('timeLoading') : tr('timeUnknown')); el.classList.toggle('sk', feed.state === 'loading') }
  for (const el of all('[data-planned]')) {
    const planned = live(el.dataset.planned)?.upcoming, list = (planned ?? []).filter((c) => c.time && !/boat/i.test(c.type ?? '')), none = $('[data-none]')
    el.innerHTML = list.map((c) => { const a = inRecording(c.time), z = inRecording(c.end_time); const works = /construction/i.test(c.type ?? ''); const date = z && day.format(z) !== day.format(a) ? tr('dateRange', { from: day.format(a), to: day.format(z) }) : day.format(a), time = z ? tr('timeRange', { from: clock.format(a), to: clock.format(z) }) : clock.format(a); return `<li><b>${date}</b><span>${tr(works ? 'constructionAt' : /next arrival/i.test(c.type) ? 'nextShipAt' : 'closureAt', { time })}</span></li>` }).join('')
    el.hidden = !list.length
    if (none) { const known = Array.isArray(planned) && feed.state === 'live', say = feed.state === 'loading' || known ? none.dataset.empty : none.dataset.off; none.hidden = !!list.length; if (none.textContent !== say) none.textContent = say; none.classList.toggle('sk', feed.state === 'loading') }
  }
  foot?.draw(); line?.draw(); if (!trip) climb?.draw()
}

// ---- one made-up ship, all the way through, to show how the closures follow it
const go = $('#trip')
if (go && climb) go.onclick = () => {
  const flag = $('#tripflag'), stop = () => { cancelAnimationFrame(trip.id); trip = null; go.textContent = tr('followShip'); flag.hidden = true; climb.draw() }
  if (trip) return stop()
  flag.hidden = false; go.textContent = tr('backLive')
  const t0 = performance.now(), long = 26000, svg = $('#climb'), box = svg.parentElement
  trip = { id: 0 }
  const step = (now) => {
    const t = Math.min(1, (now - t0) / long), u = -180 + t * (U_END + 360), s = uToS(u)
    climb.draw({ ship: { s, len: 225, dir: 1, name: tr('sampleShip') }, state: (b) => { const d = b.u - u; return d < 150 && d > -70 ? 'closed' : 'open' } })
    if (box.scrollWidth > box.clientWidth) box.scrollLeft = (climb.X(u) / 1240) * svg.clientWidth - box.clientWidth / 2
    if (t < 1) trip.id = requestAnimationFrame(step); else stop()
  }
  trip.id = requestAnimationFrame(step)
}

// ---- the board: the portrait beside the list follows the row you are on
const stamp = $('[data-stamp]')
if (stamp && all('.row[data-bridge], .tile[data-bridge]').length) {
  const tick = () => { if (feed.state === 'loading') return; stamp.hidden = false; stamp.className = `stamp ${feed.state}`; stamp.classList.toggle('recorded', !!feed.recordedAt); put(stamp, feed.state === 'down' ? tr('statusUnavailable') : fresh()) }
  onFeed(tick); setInterval(tick, 30000)
}
if ('IntersectionObserver' in window) {
  const soon = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.loading = 'eager'; soon.unobserve(e.target) } }, { rootMargin: '200% 0px' })
  for (const im of all('.shot img[loading=lazy]')) soon.observe(im)
}
const quiet = new Promise((done) => {
  const idle = () => (window.requestIdleCallback ?? setTimeout)(() => done(), { timeout: 3000 })
  const lifted = () => !document.body.matches('.loading, .has-stage:not(.pictured, .nogl, .unveiled)')
  const ready = () => { if (lifted()) return idle(); const watch = new MutationObserver(() => { if (lifted()) { watch.disconnect(); idle() } }); watch.observe(document.body, { attributes: true, attributeFilter: ['class'] }) }
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready, { once: true })
})
for (const scenery of all('.shot')) {
  const films = all('video', scenery), calm = matchMedia('(prefers-reduced-motion: reduce)'); let seen = false, near = false, calmPage = false
  if (!films.length) continue
  const fetchFilm = (v) => {
    if (v.dataset.got) return
    v.dataset.got = '1'
    const show = () => { if (!v.classList.contains('ready')) { v.classList.add('ready'); run() } }
    v.addEventListener('canplaythrough', show, { once: true })
    v.addEventListener('loadeddata', () => setTimeout(show, 4000), { once: true })
    v.preload = 'auto'; v.load()
  }
  const run = () => {
    for (const v of films) {
      const mine = v.dataset.l === document.body.dataset.light && !calm.matches
      if (mine && near && calmPage) fetchFilm(v)
      const on = seen && mine && !!v.dataset.got
      if (on && v.paused) v.play().catch(() => {}); else if (!on && !v.paused) v.pause()
    }
  }
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run() }, { rootMargin: '120px 0px' }).observe(scenery)
  new IntersectionObserver(([e]) => { if (e.isIntersecting) { near = true; run() } }, { rootMargin: '200% 0px' }).observe(scenery)
  quiet.then(() => { calmPage = true; run() })
  onLight(run); calm.addEventListener('change', run)
}
for (const kit of all('.kit[data-turn]')) turntable(kit, onLight, quiet)
onFeed(() => { if (feed.state === 'live' && !feed.recordedAt) try { sessionStorage.setItem('raised', BRIDGES.filter((b) => raised(b.id)).map((b) => b.id).join()) } catch {} })
const fetched = new Map(), nameOf = (b) => `${b.slug} ${stillOf(b).key}`, frugal = () => navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType ?? '')
const fetchStill = (b, fetchPriority) => {
  const name = nameOf(b)
  if (!fetched.has(name)) fetched.set(name, new Promise((done) => { Object.assign(new Image(), { fetchPriority, onload: done, onerror: done, sizes: '100vw', srcset: stillOf(b).set }) }))
  return fetched.get(name)
}
let stocking = !$('main a[href*="/bridges/"]') || frugal(), hover = 0
async function stockStills() {
  if (stocking) return
  stocking = true
  for (let b; (b = BRIDGES.find((x) => !fetched.has(nameOf(x)))); ) await fetchStill(b, 'low')
  stocking = false
}
quiet.then(() => { stockStills(); onLight(stockStills); onFeed(stockStills) })
addEventListener('pointerover', (e) => { const a = e.target.closest?.('a[href*="/bridges/"]'), b = a && BRIDGES.find((x) => a.pathname.endsWith(`/${x.slug}`)); clearTimeout(hover); if (b && !frugal()) hover = setTimeout(fetchStill, 60, b, 'high') }, { passive: true })
addEventListener('pointercancel', () => clearTimeout(hover), { passive: true })
function arrivals(stack) {
  const notes = [...stack.children], BEATS = [350, 1900, 3500], SPAN = 820, RESPONSE = 0.5, DAMPING = 0.78
  const spring = (t) => { const w = (2 * Math.PI) / RESPONSE, d = w * Math.sqrt(1 - DAMPING ** 2), s = (t * SPAN) / 1000; return 1 - Math.exp(-DAMPING * w * s) * (Math.cos(d * s) + ((DAMPING * w) / d) * Math.sin(d * s)) }
  const STEPS = Array.from({ length: 42 }, (_, i) => (i === 41 ? 1 : spring(i / 41)))
  let moves = [], timers = [], at = [], played = false
  const reset = () => { timers.forEach(clearTimeout); moves.forEach((m) => m.cancel()); timers = []; moves = []; at = []; played = false; stack.classList.add('waiting') }
  const arrive = (k) => {
    const gap = parseFloat(getComputedStyle(stack).rowGap) || 0, rest = notes.slice(k + 1).reduce((sum, n) => sum + n.offsetHeight + gap, 0)
    for (let i = 0; i <= k; i++) {
      const fresh = i === k, from = fresh ? rest + notes[i].offsetHeight + 56 : at[i]
      moves.push(notes[i].animate(STEPS.map((s) => ({ transform: `translateY(${(from + (rest - from) * s).toFixed(2)}px) scale(${fresh ? (0.9 + 0.1 * s).toFixed(4) : 1})`, opacity: fresh ? Math.min(1, Math.max(0, s * 1.6)) : 1 })), { duration: SPAN, fill: 'both' }))
      at[i] = rest
    }
    if (k === notes.length - 1) timers.push(setTimeout(() => { stack.classList.remove('waiting'); moves.forEach((m) => m.cancel()); moves = [] }, SPAN + 60))
  }
  reset()
  new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return reset()
    if (played || e.intersectionRatio < 0.6) return
    played = true; timers = notes.map((_, k) => setTimeout(arrive, BEATS[k] ?? BEATS.at(-1) + 1600 * (k - BEATS.length + 1), k))
  }, { threshold: [0, 0.6] }).observe(stack)
}
if (!still && 'IntersectionObserver' in window && Element.prototype.animate) all('.pushes').forEach(arrivals)
const risers = all('.rise')
if (risers.length && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  for (const el of risers) { const r = el.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) el.classList.add('risen') }
  document.documentElement.classList.add('rising')
  const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('risen'); io.unobserve(e.target) } }, { rootMargin: '0px 0px -2% 0px' })
  for (const el of risers) if (!el.classList.contains('risen')) io.observe(el)
}
const look = $('.look')
if (look) {
  const show = (id) => { for (const p of all('.shot[data-for]', look)) p.classList.toggle('on', p.dataset.for === id); const r = $(`.row[data-bridge="${id}"]`); put($('.cap b', look), r.dataset.title); put($('.cap span', look), r.dataset.how); $('.plain', look).style.opacity = $(`.shot[data-for="${id}"]`, look) ? 0 : 1; for (const x of all('.row[data-bridge]')) x.classList.toggle('shown', x.dataset.bridge === id) }
  let pointed = -1e9, queued = false
  for (const r of all('.row[data-bridge]')) { r.addEventListener('pointerenter', () => { pointed = performance.now(); show(r.dataset.bridge) }); r.addEventListener('focus', () => show(r.dataset.bridge)) }
  const level = () => { const box = look.getBoundingClientRect(), at = box.top + box.height * 0.35; let best = null, gap = 1e9; for (const r of all('.row[data-bridge]')) { const b = r.getBoundingClientRect(), d = Math.abs((b.top + b.bottom) / 2 - at); if (!r.hidden && b.bottom > 0 && b.top < innerHeight && d < gap) { gap = d; best = r } } return best }
  const seen = (r) => { const b = r.getBoundingClientRect(); return b.bottom > 80 && b.top < innerHeight }
  addEventListener('scroll', () => { if (queued || performance.now() - pointed < 1200) return; queued = true; requestAnimationFrame(() => { queued = false; const r = level(); if (r) show(r.dataset.bridge) }) }, { passive: true })
  let first = true; show('SCT_GlendaleAve' in Object.fromEntries(all('.shot[data-for]', look).map((p) => [p.dataset.for, 1])) ? 'SCT_GlendaleAve' : $('.row[data-bridge]').dataset.bridge)
  onFeed(() => { if (!first || feed.state === 'loading') return; first = false; const rows = all('.row[data-bridge]').filter((r) => $(`.shot[data-for="${r.dataset.bridge}"]`, look)); const r = rows.find((r) => SHUT.includes(live(r.dataset.bridge)?.status) && seen(r)) ?? level() ?? rows[0]; if (r) show(r.dataset.bridge) })
}


// ---- the portrait you pick grows into the next page's opening scene
addEventListener('click', (e) => {
  const a = e.target.closest?.('a.tile, a.row[data-bridge]'); if (!a || e.metaKey || e.ctrlKey) return
  const pic = a.matches('.tile') ? $('.pic', a) : look && $('.shot.on', look) ? look : null
  for (const x of all('[data-grows]')) { x.style.viewTransitionName = ''; delete x.dataset.grows }
  if (!pic) return
  for (const [x, name] of [[pic, 'portrait'], [$('.stage-page'), 'none']]) if (x) { x.dataset.grows = ''; x.style.viewTransitionName = name }
})
addEventListener('pageshow', (e) => { if (e.persisted) for (const x of all('[data-grows]')) x.style.viewTransitionName = '' })

// ---- the street map: the site's own live page, told which region to open on
const street = $('#streetmap')
if (street) { const r = new URLSearchParams(location.search).get('region'); street.onload = () => street.src !== 'about:blank' && street.classList.add('up'); street.src = street.dataset.src + (r ? `?region=${encodeURIComponent(r)}` : '') }

// ---- small things
const reel = !document.body.dataset.bridge && $('#film') // over the film the header stays clear
const under = reel && document.body.classList.contains('mapless') ? $('#now') : null
const moved = () => document.body.classList.toggle('moved', scrollY > (under ? Math.max(30, under.offsetTop - 84) : reel ? reel.offsetHeight - 90 : 30)); addEventListener('scroll', moved, { passive: true }); moved()
const marks = all('.toc a')
if (marks.length) { const seen = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && marks.forEach((a) => a.classList.toggle('on', a.hash === `#${e.target.id}`))), { rootMargin: '-12% 0px -76%' }); all('.prose h2').forEach((h) => seen.observe(h)) }
if (!document.body.classList.contains('has-stage') || document.body.classList.contains('pictured')) startLight()
onLight(draw); onFeed(draw)
if (!document.body.classList.contains('has-stage')) startFeed() // the stage starts it otherwise
setInterval(draw, 15000)

const menu = $('#menu')
if (menu && !('popover' in HTMLElement.prototype)) {
  menu.hidePopover = () => menu.classList.remove('open')
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[popovertarget="menu"]'); if (b) menu.classList.toggle('open', b.getAttribute('popovertargetaction') !== 'hide' && !menu.classList.contains('open')) })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.hidePopover() })
}

const beta = $('#beta')
if (beta) {
  const native = 'command' in HTMLButtonElement.prototype
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-beta]')
    if (!b) return
    beta.dataset.at = b.dataset.beta
    if (b.closest('#beta')) $('.beta-head', beta).focus()
    else if (!native && !beta.open) beta.showModal()
  })
  beta.addEventListener('close', () => { beta.dataset.at = '1' })
}

document.addEventListener('click', (e) => { const a = e.target.closest?.('a[hreflang]'); if (a) document.cookie = `NEXT_LOCALE=${a.getAttribute('hreflang')}; path=/; max-age=31536000; samesite=lax` })
