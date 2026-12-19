import { BRIDGES } from './canal.js'
import { feed, onFeed, startFeed } from './feed.js'
import { answer, coming, live, paint, title, words, works } from './words.js'
import { detour, instead, opening } from './opening.js'
import { t as tr, tenth } from './lang.js'
import { workAhead } from './grain.js'
import { onLight } from './light.js'

const body = document.body, card = document.getElementById('answer'), pick = document.getElementById('pick')
const RANK = { closed: 5, closing: 5, opening: 4, closingSoon: 3, open: 1, construction: 0, unknown: 0 }
let mine = null
const town = (b) => (b.s < 18000 ? tr('stCatharines') : b.s < 25000 ? tr('thorold') : tr('portColborne'))

function chosen() {
  const solo = BRIDGES.find((b) => b.slug === body.dataset.bridge)
  if (solo) return solo
  if (mine) return mine
  let saved = null
  try { saved = localStorage.getItem('bridge') } catch {}
  const kept = BRIDGES.find((b) => b.id === saved)
  if (kept) return kept
  let best = BRIDGES.find((b) => b.id === 'SCT_GlendaleAve'), score = -1
  for (const b of BRIDGES) {
    const l = live(b.id)
    if (!l) continue
    const near = Math.min(9e9, ...[...feed.boats.values()].filter((v) => v.len > 85).map((v) => Math.abs(v.s - b.s))), s = RANK[l.status] * 10 + (feed.boatsLive && near < 900 ? 9 - near / 100 : 0) + (b.kind === 'lift' ? 4 : 0)
    if (s > score) { score = s; best = b }
  }
  return best
}

const pictured = body.classList.contains('pictured')
const pitch = document.querySelector('.pitch'), PITCH = pitch?.textContent ?? ''
const causes = (l) => (feed.boatsLive ? (l?.boats ?? []).map((m) => feed.boats.get(m)).filter(Boolean) : [])
const shipLine = (c) => {
  const names = c.map((v) => (v.len ? tr('shipLength', { name: title(v.name), length: v.len }) : title(v.name))).reduce((first, next) => tr('shipPair', { first, next }))
  return tr(c.length > 1 ? 'shipsLine' : 'shipLine', { names: `<b>${names}</b>` })
}
const way = { x: null, was: null }
function pointWay(b, l) {
  const els = [...document.querySelectorAll('.more .solid, .way .solid')]; if (!els.length) return
  way.was ??= [els[0].href, els[0].textContent]; way.x = instead(b, l); const at = way.x && live(way.x.id)?.at; if (!at) way.x = null
  const go = at ? `https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}` : way.was[0], say = at ? tr('directionsTo', { name: way.x.name }) : way.was[1]
  for (const el of els) { el.href = go; if (el.textContent !== say) el.textContent = say }
}
function solo(b) {
  if (pitch) pitch.textContent = feed.state === 'down' ? tr('bridgeDown') : feed.boatsLive || feed.boatsLoading ? PITCH : tr('shipsDown')
  const l = live(b.id), w = words(l, b.name), c = causes(l), next = !c.length && coming(b.s); pointWay(b, l)
  const facts = [c.length ? shipLine(c) : w.more ?? (feed.state === 'down' ? tr('checkSeaway') : ''), works(l), next && tr(next.km < 1 ? 'nextShipNear' : 'nextShipAway', { name: title(next.v.name), distance: tenth(next.km) })].filter(Boolean)
  paint(card, answer(l, b.name, { facts, detour: detour(b, l, true), foot: way.x ? `<a class="watch" href="${way.was[0]}" target="_blank" rel="noopener">${tr('directionsTo', { name: b.name })}</a>` : '' }))
}
const poster = document.getElementById('poster'), calm = matchMedia('(prefers-reduced-motion: reduce)')
let shown = null
function picture(b) {
  if (!poster) return
  const st = live(b.id)?.status, up = ['closed', 'closing', 'opening'].includes(st) ? 'up' : 'down', narrow = innerWidth < 821, key = `${up}-${body.dataset.light}-${narrow ? 'tall' : 'wide'}`
  const set = (narrow ? [780, 1170, 1290] : [1512, 2268, 3024, 3840]).map((x) => `/stills/${b.slug}-${key}-${x}-2.avif ${x}w`).join(', ')
  if (!poster.dataset.key) { poster.dataset.key = shown = key; poster.srcset = set; return }
  if (key === (shown ?? poster.dataset.key)) { shown = key; return }
  shown = key
  const next = new Image(); next.className = 'swap'; next.alt = ''; next.sizes = '100vw'; next.srcset = set
  next.decode().then(() => {
    if (shown !== key) return
    if (calm.matches) { poster.srcset = set; return }
    poster.after(next)
    return next.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-in-out' }).finished.then(() => { poster.srcset = set; return poster.decode() })
  }).catch(() => { if (shown === key) poster.srcset = set }).finally(() => next.remove())
}

if (card && body.classList.contains('has-stage')) {
  if (!pictured) void workAhead()
  if (pick && !pick.options.length) pick.innerHTML = BRIDGES.map((b) => `<option value="${b.id}">${matchMedia('(max-width: 520px)').matches ? b.name : tr('bridgeOption', { name: b.name, town: town(b) })}</option>`).join('')
  const draw = () => {
    if (body.classList.contains('hero-live') || feed.state === 'loading') return
    const b = chosen(), l = live(b.id)
    if (pick) pick.value = b.id
    if (pictured) { solo(b); picture(b); return }
    paint(card, body.dataset.bridge ? answer(l, b.name, { facts: [words(l).more, works(l)].filter(Boolean) }) : opening(b))
  }
  if (pictured) { onLight(() => { if (feed.state !== 'loading') picture(chosen()) }); let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { if (feed.state !== 'loading') picture(chosen()) }, 300) }) }
  pick?.addEventListener('change', () => {
    if (body.classList.contains('hero-live')) return
    mine = BRIDGES.find((b) => b.id === pick.value) ?? null
    try { localStorage.setItem('bridge', pick.value) } catch {}
    draw()
  })
  card.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]')
    if (!go || !pick || body.classList.contains('hero-live')) return
    pick.value = go.dataset.go
    pick.dispatchEvent(new Event('change'))
  })
  onFeed(draw)
  startFeed()
}
