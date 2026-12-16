import { BRIDGES } from './canal.js'
import { feed, onFeed, startFeed } from './feed.js'
import { answer, live, paint, words, works } from './words.js'
import { opening } from './opening.js'
import { t as tr } from './lang.js'
import { workAhead } from './grain.js'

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

if (card && body.classList.contains('has-stage')) {
  void workAhead()
  if (pick && !pick.options.length) pick.innerHTML = BRIDGES.map((b) => `<option value="${b.id}">${matchMedia('(max-width: 520px)').matches ? b.name : tr('bridgeOption', { name: b.name, town: town(b) })}</option>`).join('')
  const draw = () => {
    if (body.classList.contains('hero-live') || feed.state === 'loading') return
    const b = chosen(), l = live(b.id)
    if (pick) pick.value = b.id
    paint(card, body.dataset.bridge ? answer(l, b.name, { facts: [words(l).more, works(l)].filter(Boolean) }) : opening(b))
  }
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
