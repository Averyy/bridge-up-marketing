import { BRIDGES } from './canal.js'
import { feed, inRecording } from './feed.js'
import { answer, clock, icon, live, words } from './words.js'
import { href, t as tr, tenth } from './lang.js'

const shutNow = (l) => ['closed', 'closing', 'construction'].includes(l?.status)
export const gap_ = (b, l) => (x) => { const p = live(x.id)?.at, q = l.at, along_ = Math.abs(x.s - b.s) / 1000, d = p && q ? Math.hypot((p.lng - q.lng) * 81.2, (p.lat - q.lat) * 111.2) : NaN; return d > along_ * 0.5 && d < along_ * 1.25 ? d : along_ }
export const instead = (b, l) => { if (!shutNow(l)) return null; const gap = gap_(b, l); return BRIDGES.filter((x) => x !== b && live(x.id)?.status === 'open').sort((p, q) => gap(p) - gap(q))[0] ?? null }
export function detour(b, l, solo) {
  const x = instead(b, l)
  if (!x) return ''
  const say = `<img src="${icon('open')}" alt=""><span>${tr(x.s < b.s ? 'detourNorth' : 'detourSouth', { name: x.name, distance: tenth(gap_(b, l)(x)) })}</span>`
  return solo ? `<a class="detour" href="${href(`/bridges/${x.s < 25000 ? 'st-catharines' : 'port-colborne'}/${x.slug}/`)}">${say}</a>` : `<button class="detour" type="button" data-go="${x.id}">${say}</button>`
}
export function opening(b, { top = '', play = '' } = {}) {
  const l = live(b.id), w = words(l, b.name), since = () => `<b>${clock.format(inRecording(l.since))}</b>`
  const time = feed.state === 'down' ? tr('checkSeaway') : w.est ? '' : l?.status === 'open' ? tr('openSince', { since: since() }) : l?.status === 'closed' ? tr('closedSince', { since: since() }) : ''
  return answer(l, b.name, { top, play, detour: `${time ? `<p class="range">${time}</p>` : ''}${detour(b, l, false)}` })
}
