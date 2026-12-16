// Day, golden hour or night, from the sun over St. Catharines at the visitor's own time of day, unless someone picks one. Every page shares it.
import { t } from './lang.js'

export function sun(date = new Date()) {
  const r = Math.PI / 180, d = date / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * r
  const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = 23.439 * r
  const dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = ((18.697374558 + 24.06570982441908 * d) * 15 - 79.2) * r - ra
  return Math.asin(Math.sin(43.1 * r) * Math.sin(dec) + Math.cos(43.1 * r) * Math.cos(dec) * Math.cos(h)) / r
}
export const clockShift = (n = new Date()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Toronto', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(n).map((x) => [x.type, +x.value])); return n - n.getTimezoneOffset() * 6e4 - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) }
const ALL = ['day', 'golden', 'night'], NAMES = { day: t('day'), golden: t('golden'), night: t('night') }
const keep = { get: () => { try { return sessionStorage.getItem('light') } catch { return null } }, set: (v) => { try { sessionStorage.setItem('light', v) } catch {} } }
let picked = new URLSearchParams(location.search).get('light') ?? keep.get()
if (!ALL.includes(picked)) picked = null
export const lightNow = () => picked ?? (() => { const h = sun(new Date(Date.now() + clockShift())); return h > 9 ? 'day' : h > -5 ? 'golden' : 'night' })()
const subs = new Set(), still = matchMedia('(prefers-reduced-motion: reduce)')
export const onLight = (fn) => { subs.add(fn); return fn }
let goal = null, live = null, calm = 0, request = 0, fade
const press = (name) => { for (const b of document.querySelectorAll('.light button')) b.setAttribute('aria-pressed', String(b.dataset.l === name)) }
function put(name) { goal = name; press(name); document.body.dataset.light = name; for (const fn of subs) fn(name, false) }
// While the page's colours fade, the browser works every element out again for every frame. Whatever is off screen is set aside until
// the fade is over, at exactly the size it was, so only what can be seen costs anything.
const shelf = [], back = () => { removeEventListener('scroll', back); removeEventListener('resize', back); for (const el of shelf.splice(0)) el.style.contentVisibility = el.style.containIntrinsicSize = '' }
function aside() {
  back()
  const map = document.body.classList.contains('at-map'), off = [...document.querySelectorAll('#main > *, .foot, #hero, #deck')].map((el) => [el, el.getBoundingClientRect()]).filter(([el, r]) => r.bottom < -40 || r.top > innerHeight + 40 || (el.id === 'deck' && !map) || (el.id === 'hero' && map))
  for (const [el, r] of off) { el.style.containIntrinsicSize = `${r.width}px ${r.height}px`; el.style.contentVisibility = 'hidden'; shelf.push(el) }
  addEventListener('scroll', back, { passive: true }); addEventListener('resize', back)
}
/** While the live scene changes its own light, it says when the page's words and panels should follow. Quick, when they have to go from dark to light. */
export function turn(name, quick) {
  const c = document.body.classList; aside(); c.add('fading'); c.toggle('quick', !!quick); clearTimeout(calm); calm = setTimeout(() => { c.remove('fading', 'quick'); back() }, quick ? 700 : 1000)
  document.body.dataset.light = name; for (const fn of subs) fn(name, true)
}
/** The live scene can offer to make the change itself. It answers true if it is on screen and has taken it on. */
export const whenLive = (f) => (live = f)
const near = (i, screens) => { const s = i.closest('.shot'), b = s.getBoundingClientRect(); return s.getClientRects().length > 0 && b.top < innerHeight * screens && b.bottom > -innerHeight }
/** Cross-fade the whole page from one light to the other, once the new pictures are ready. */
async function change(name) {
  if (name === (goal ?? document.body.dataset.light)) return
  const id = ++request
  if (!still.matches && live?.(name)) { goal = name; return press(name) }
  goal = name
  const wait = [...document.querySelectorAll(`.shot picture[data-l=${name}] img`)].filter((i) => near(i, 1.5))
  await Promise.race([Promise.all(wait.map((i) => { i.loading = 'eager'; return i.decode().catch(() => {}) })), new Promise((r) => setTimeout(r, 250))])
  if (id !== request) return // they have changed their mind meanwhile
  if (!document.startViewTransition || still.matches) return put(name)
  document.documentElement.classList.add('relight')
  const t = fade = document.startViewTransition(() => { if (id === request) put(name) })
  t.finished.catch(() => {}).finally(() => { if (fade === t) document.documentElement.classList.remove('relight') })
}
export function pick(name) { if (!ALL.includes(name)) return; picked = name; keep.set(name); press(name); change(name) } // the choice shows at once
export function startLight(restore) {
  if (ALL.includes(restore)) picked = restore
  put(lightNow())
  document.addEventListener('click', (e) => { const b = e.target.closest?.('.light button'); if (b) pick(b.dataset.l) })
  addEventListener('pageshow', (e) => { if (!e.persisted) return; const url = new URLSearchParams(location.search).get('light'), want = ALL.includes(url) ? url : keep.get(); if (ALL.includes(want)) { picked = want; press(want) } change(lightNow()) })
  // once the page is quiet, the other lights' pictures near the screen are fetched and decoded, so changing the light never waits for them
  const ready = () => { for (const i of [...document.querySelectorAll('.shot picture img')].filter((i) => near(i, 2))) { i.loading = 'eager'; i.decode?.().catch(() => {}) } }
  if (!navigator.connection?.saveData && !matchMedia('(max-width: 820px)').matches) addEventListener('load', () => (window.requestIdleCallback ?? setTimeout)(ready, { timeout: 3000 }), { once: true })
  document.querySelector('#menu')?.addEventListener('click', (e) => { if (e.target.closest('a')) document.querySelector('#menu').hidePopover() })
  setInterval(() => { if (!picked) change(lightNow()) }, 15000)
}
export { NAMES }
