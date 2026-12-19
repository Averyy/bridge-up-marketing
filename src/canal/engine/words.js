// How a bridge's live state is put into words, in one place, for every page.
import { feed, inRecording } from './feed.js'
import { intlLocale, t } from './lang.js'

export const clock = new Intl.DateTimeFormat(intlLocale, { timeZone: 'America/Toronto', hour: 'numeric', minute: '2-digit' })
const ICON = { open: 'open', closingSoon: 'closingsoon', closing: 'closed', closed: 'closed', opening: 'opening', construction: 'construction', unknown: 'unknown' }
export const icon = (s, dark = document.body.dataset.light === 'night') => `/icons/status.${ICON[s] ?? 'unknown'}-${dark ? 'dark' : 'light'}.svg`
const mins = (d) => Math.max(0, Math.round((d - Date.now()) / 60000))
export const SAY = { open: t('openTraffic'), closingSoon: t('openClosingSoon'), closing: t('closingNow'), closed: t('closedTraffic'), opening: t('reopeningNow'), construction: t('closedConstruction'), unknown: t('noReading') }
const unavailable = (name) => ({ short: t('statusUnknown'), long: t('noReadingNow'), say: t('noReadingName', { name }) })
function prediction(action, timing, est) {
  const key = action + timing
  return { short: t(key, { est }), long: t(key + 'Long', { est }), range: t(key + 'Range', { est }), profile: t(key + 'Profile', { est }), note: t('estimate' + timing, { est }), est }
}
/** short: list row. long: card. say: a full sentence. */
export function words(b, name = t('it')) {
  if (feed.state === 'loading') return { short: t('checking'), long: t('checkingLive'), say: t('checkingName', { name }) }
  if (!b || feed.state !== 'live') return unavailable(name)
  const lo = b.lower && mins(b.lower), hi = b.upper && mins(b.upper), since = clock.format(inRecording(b.since)), days = (b.upper - Date.now()) / 86400000
  const late = !!b.upper && !(hi > 0)
  const est = hi > 0 ? (days > 1 ? t('days', { count: Math.round(days) }) : lo > 0 && lo < hi ? t('minuteRange', { lo, hi }) : t('minutes', { count: hi })) : null, timing = lo > 0 && lo < hi ? 'In' : lo > 0 ? 'About' : 'Within'
  switch (b.status) {
    case 'open': return { short: t('statusOpen'), long: t('openSince', { since }), say: t('openSay', { name }), more: t('openSince', { since }) }
    case 'closingSoon': return { ...(est ? prediction('close', timing, est) : late ? { short: t('closingSoonLate'), long: t('closingSoonLate'), range: t('closingSoonLate'), profile: t('closingSoonLateProfile'), note: t('lateNote'), est: true, late: true } : { short: t('closingSoon'), long: t('closingSoon') }), say: t('closingSoonSay', { name }) }
    case 'closing': return { short: t('statusClosing'), long: t('closingInfo'), say: t('closingSay', { name }) }
    case 'closed': return { ...(est ? prediction('reopen', timing, est) : { short: t('closedLate', { since }), long: t('closedLateLong', { since }), range: t('closedLateRange', { since }), profile: t('closedLateProfile', { since }), note: t('lateNote'), est: since, late: true }), say: t('closedSay', { name }), more: est ? t('closedSince', { since }) : undefined }
    case 'opening': return { short: t('statusOpening'), long: t('openingInfo'), say: t('reopeningSay', { name }) }
    case 'construction': return { short: SAY.construction, long: SAY.construction, say: t('constructionSay', { name }) }
    default: return unavailable(name)
  }
}
const folded = new Map()
export function inLines(text) {
  if (folded.has(text)) return folded.get(text)
  const w = text.replace(/(\d) (h|à) (?=\d)/g, '$1\u00a0$2\u00a0').replace(/(\d) /g, '$1\u00a0').split(' '), n = Math.min(w.length, text.length > 42 ? 4 : text.length > 30 ? 3 : text.length > 14 ? 2 : 1)
  let least = Infinity, best = text
  const cut = (from, left, done) => {
    if (left > 1) { for (let i = from + 1; i <= w.length - left + 1; i++) cut(i, left - 1, [...done, w.slice(from, i).join('\u00a0')]); return }
    const all = [...done, w.slice(from).join('\u00a0')], most = Math.max(...all.map((x) => x.length))
    if (most < least) { least = most; best = all.join(' ') }
  }
  cut(0, n, [])
  if (folded.size > 200) folded.clear()
  folded.set(text, best); return best
}
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
/** A ship's name as people write it: Algoma Niagara, but CSL Welland, BBC Geneva and Sea Eagle II. */
const KEEP = /^(CSL|BBC|MSC|CMA|CGM|AML|NACC|BBC|II|III|IV|VI|VII|VIII|IX|XI|XII)$/
export const title = (n) => esc(n).replaceAll('_', ' ').split(' ').map((w) => (KEEP.test(w) || /\d/.test(w) ? w : w.toLowerCase().replace(/(^|[.'-])\p{L}/gu, (c) => c.toUpperCase()))).join(' ')
const KINDS = { Tanker: t('tanker'), Tug: t('tug'), 'Bulk carrier': t('bulkCarrier'), Cargo: t('cargoShip'), Passenger: t('passengerShip'), HSC: t('fastFerry'), 'High-Speed Craft': t('fastFerry'), SAR: t('searchRescue'), Towing: t('tug'), 'Towing (large)': t('tug'), 'Pilot Vessel': t('pilotBoat'), 'Pleasure Craft': t('pleasureBoat'), Sailing: t('sailboat'), Fishing: t('fishingBoat'), Military: t('militaryShip'), 'Law Enforcement': t('lawEnforcement'), 'Port Tender': t('portBoat'), 'Diving Ops': t('divingBoat'), 'Special Craft': t('workBoat'), 'Local Vessel': t('localBoat'), WIG: t('ship'), Other: t('ship'), 'Unknown type': t('ship') }
/** What kind of ship, in words people use rather than the tracker's. */
export const kindly = (t) => { const k = t.replace(/ - (Hazard [A-D]|No info)$/, ''); return esc(KINDS[k] ?? k) }
/** The truth about one bridge, or nothing if the feed has gone quiet. */
export const live = (id) => (feed.state === 'live' ? feed.bridges.get(id) : null)
/** The next big ship heading for a place on the canal, and how far off it is. */
export function coming(s) {
  if (!feed.boatsLive) return null
  const d = (v) => (s - v.s) * v.dir
  return [...feed.boats.values()].filter((v) => v.len > 85 && v.knots > 0.4 && d(v) > 150 && d(v) < 14000).sort((p, q) => d(p) - d(q)).map((v) => ({ v, km: d(v) / 1000 }))[0] ?? null
}

/** How fresh the status is. A recording says it is one, with the time it was made, and never "Live". */
export const fresh = () => (feed.recordedAt ? t('recordedFeed', { time: stamp.format(inRecording(Date.now())) }) : t('liveUpdated', { age: ago(feed.updated) }))
export const ago = (d) => { const s = (Date.now() - d) / 1000; return s < 50 ? t('justNow') : s < 110 ? t('minuteAgo') : t('minutesAgo', { count: Math.round(s / 60) }) }
const stamp = new Intl.DateTimeFormat(intlLocale, { timeZone: 'America/Toronto', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
/** Road works on the calendar, or that there are none. Says nothing when the feed is quiet. */
export const works = (l) => { if (feed.state !== 'live' || !l?.upcoming || l.status === 'unknown') return null; const up = l.upcoming.find((u) => /construction/i.test(u.type ?? '')); return up ? t('plannedClosureDate', { date: stamp.format(inRecording(up.time)) }) : t('noConstruction') }
/** The answer card: state, how long, where else to cross, the facts, and how fresh it all is. */
export function answer(l, name, { top = '', detour = '', facts = [], foot = '', play = '' } = {}) {
  const state = feed.state, st = state === 'live' ? l?.status ?? 'unknown' : 'unknown', w = words(l, name)
  const label = state === 'loading' ? t('connecting') : state === 'down' ? t('feedDown') : st === 'unknown' ? t('statusUnavailable') : fresh()
  return `${top}<div class="state"><img src="${icon(st)}" alt=""${state === 'loading' ? ' class="sk"' : ''}><strong${state === 'loading' ? ' class="sk"' : ''}>${t('stateLabel', { name: esc(name), status: state === 'loading' ? t('checking') : SAY[st] })}</strong></div>${w.est ? `<p class="range${w.late ? ' late' : ''}">${w.range}</p>` : ''}${detour}${facts.length ? `<div class="facts">${facts.map((f) => `<span>${f}</span>`).join('')}</div>` : ''}<div class="nowfoot"><span class="when ${state === 'live' && st === 'unknown' ? 'down' : state}${feed.recordedAt ? ' recorded' : ''}">${state === 'loading' ? `<span class="sk">${label}</span>` : label}</span>${foot}</div>${play ? `<div class="play">${play}</div>` : ''}`
}
/** Put an answer on the page. If only its age has changed, only that is touched, so a screen reader is not told the same thing every minute. */
export function paint(el, html) {
  const when = /(<span class="when live(?: recorded)?">)([^<]*)/, same = html.replace(when, '$1')
  if (el.dataset.html === same) { const age = html.match(when)?.[2], w = el.querySelector('.when'); if (age && w && w.textContent !== age) w.textContent = age; return }
  el.dataset.html = same; el.innerHTML = html
}
