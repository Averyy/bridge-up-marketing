// The canal from the side: level water, eight steps up, eight bridges, and the ships that are on it right now.
import { BRIDGES, FLIGHT_SETS, LOCKS, LOCK_LEN, POOLS, TOP, U_END, sToU } from './canal.js'
import { feed } from './feed.js'
import { live, title, words } from './words.js'
import { href, t as tr, tenth } from './lang.js'

const NS = 'http://www.w3.org/2000/svg', make = (n, a = {}, text) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (text != null) e.textContent = text; return e }
const HUE = { open: 'go', closingSoon: 'soon', closing: 'stop', closed: 'stop', opening: 'back', construction: 'stop', unknown: 'none' }
const level = (u) => (POOLS.find((p) => !p.lock && u < p.to + LOCK_LEN / 2) ?? POOLS.at(-1)).y

let charts = 0
/** `full` draws names, locks and ships; `foot` is the same canal drawn lower, for the foot of every page, with the lakes named at its ends. Without `full` it is the quiet line a phone gets. */
export function profile(svg, { full = false, foot = false, span = 0 } = {}) {
  const W = full ? span || 1240 : 560, H = full ? (foot ? 290 : 440) : 84, // the quiet line is drawn at a phone's own width, so its dots are dots and not specks
    L = full ? 8 : 4, R = W - L, base = full ? (foot ? 226 : 366) : 70, rise = full ? (foot ? 112 : 190) : 46, id = `canal${++charts}`
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren()
  const X = (u) => L + ((u + 260) / (U_END + 520)) * (R - L), Y = (y) => base - (y / TOP) * rise
  let d = `M ${L} ${Y(0)}`
  for (const l of LOCKS) d += ` H ${X(l.c).toFixed(1)} V ${Y(l.high).toFixed(1)}`
  d += ` H ${R}`
  // the ground fades away downwards and at both ends, instead of stopping in a hard-edged block; a glint of water runs down the canal towards Lake Ontario
  const defs = make('defs'), down = make('linearGradient', { id: `${id}-down`, x1: 0, y1: 0, x2: 0, y2: 1 }), ends = make('linearGradient', { id: `${id}-ends`, x1: 0, y1: 0, x2: 1, y2: 0 }), mask = make('mask', { id: `${id}-mask`, maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H })
  down.append(make('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0.09 }), make('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }))
  ends.append(...[[0, 0], [0.04, 1], [0.96, 1], [1, 0]].map(([o, k]) => make('stop', { offset: o, 'stop-color': '#fff', 'stop-opacity': k })))
  mask.append(make('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id}-ends)` })); defs.append(down, ends, mask)
  svg.append(defs, make('path', { class: 'ground', d: `${d} V ${H} H ${L} Z`, style: `fill:url(#${id}-down)`, mask: `url(#${id}-mask)` }), make('path', { class: 'waterline', d }), make('path', { class: 'shimmer', d, mask: `url(#${id}-mask)` }))
  if (foot && full) svg.append(make('text', { class: 'lake', x: L + 4, y: Y(0) + 22 }, tr('lakeOntario')), make('text', { class: 'lake', x: R - 4, y: Y(TOP) + 22, 'text-anchor': 'end' }, tr('lakeErieHigher')))
  if (full) LOCKS.forEach((l) => { const g = make('g', { class: 'lock' }); g.append(make('text', { x: X(l.c), y: Y(l.low) + 22, 'text-anchor': 'middle' }, l.no)); svg.append(g) })
  const dots = BRIDGES.map((b, i) => {
    const x = X(b.u), y = Y(level(b.u)), up = full ? (foot ? 36 + (i % 2) * 34 : 56 + (i % 2) * 44) : 12
    const a = make('a', { class: 'stop', style: `--i:${i}`, href: href(`/bridges/${b.s < 25000 ? 'st-catharines' : 'port-colborne'}/${b.slug}/`), 'aria-label': b.name })
    if (full) { a.append(make('path', { class: 'stem', d: `M ${x} ${y - 5} V ${y - up}` }), make('text', { class: 'name', x, y: y - up - 24, 'text-anchor': i === 7 ? 'end' : 'middle', dx: i === 7 ? 16 : 0 }, b.name), make('text', { class: 'say', x, y: y - up - 9, 'text-anchor': i === 7 ? 'end' : 'middle', dx: i === 7 ? 16 : 0 }), make('rect', { class: 'skbar', x: i === 7 ? x + 16 - 46 : x - 23, y: y - up - 18, width: 46, height: 9, rx: 4.5 })) }
    a.append(make('circle', { class: 'hit', cx: x, cy: y, r: 34 }), make('circle', { class: 'halo', cx: x, cy: y - (full ? 0 : 0), r: full ? 13 : 9 }), make('circle', { class: 'dot', cx: x, cy: y, r: full ? 6.5 : 4.5 }))
    svg.append(a); return { b, a, x, y }
  })
  // an estimate takes two short lines, so it never runs into the next name along: a second line under each, and where both lines sit when it is used
  if (full) for (const d of dots) { const n = d.a.querySelector('.name'), t = d.a.querySelector('.say'), more = t.cloneNode(); more.textContent = ''; more.classList.add('more'); t.after(more); d.at = [+n.getAttribute('y'), +t.getAttribute('y')] }
  const say = (d, text) => {
    const n = d.a.querySelector('.name'), t = d.a.querySelector('.say'), more = d.a.querySelector('.more'); if (!t || t.dataset.v === text) return
    t.dataset.v = text; const [first, second] = text.split('\n'), lift = second ? 15 : 0
    t.textContent = first; if (more) more.textContent = second ?? ''
    if (d.at) { n.setAttribute('y', d.at[0] - lift); t.setAttribute('y', d.at[1] - lift); more?.setAttribute('y', d.at[1]) }
  }
  const fleet = make('g', { class: 'fleet' }), ships = new Map(); if (full) svg.append(fleet)
  return {
    X, Y, level, dots,
    /** `acting` lets a labelled sample trip stand in for the live state. */
    draw(acting = null) {
      svg.classList.toggle('sk-wait', !acting && feed.state === 'loading')
      for (const d of dots) {
        const { b, a } = d
        const st = acting ? acting.state(b) : live(b.id)?.status ?? 'unknown'
        const w = acting ? null : words(live(b.id))
        a.dataset.s = HUE[st]; say(d, acting ? tr(st === 'open' ? 'statusOpen' : 'statusClosed') : w.profile ?? w.short)
      }
      if (!full) return
      const list = acting ? [acting.ship] : feed.boatsLive ? [...feed.boats.values()].filter((v) => v.len > 85) : []
      // each ship keeps its own drawing from one reading to the next, so it glides to where she is now instead of jumping there
      const keep = new Set()
      for (const v of list) {
        const key = String(v.mmsi ?? v.name), u = sToU(v.s), x = X(u), y = Y(level(u)), w = Math.max(16, v.len / 8); keep.add(key)
        let g = ships.get(key)
        if (!g) { g = make('g', { class: 'ship' }); const hull = make('g'); hull.append(make('path', { d: `M ${-w / 2} -5.5 H ${w / 2 + 2} L ${w / 2 - 2} 2.5 H ${-w / 2 + 1.5} Z` }), make('path', { d: `M ${-w / 2 + 1} -6 V -12 H ${-w / 2 + 6} V -6 Z` })); g.append(hull, make('title', {}, tr('shipTitle', { name: title(v.name), length: v.len }))); g.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`; fleet.append(g); ships.set(key, g) }
        g.firstChild.setAttribute('transform', `scale(${v.dir > 0 ? 1 : -1} 1)`); g.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      }
      for (const [key, g] of ships) if (!keep.has(key)) { g.remove(); ships.delete(key) }
    },
  }
}

/** The same canal for a narrow screen: down the page from Lake Ontario to Lake Erie, stepping right as it climbs. Every bridge is a row you can tap. */
export function column(ol) {
  const at = (u) => (level(u) / TOP).toFixed(3), el = (cls, a, b, html) => { const li = document.createElement('li'); li.className = cls; li.style.setProperty('--a', a); li.style.setProperty('--b', b); li.innerHTML = html; return li }
  const chambers = FLIGHT_SETS.map((set) => set.map((i) => LOCKS[i])) // the twinned flight at Thorold reads as one climb
  const names = (g) => (g.length > 1 ? tr('locks', { from: g[0].no, to: g.at(-1).no }) : tr('lock', { number: g[0].no })), up = (g) => g.reduce((a, l) => a + l.lift, 0)
  const rows = [
    { s: -9e9, li: el('end', 0, 0, `<b>${tr('lakeOntario')}</b>`) },
    ...chambers.map((g) => ({ s: g[0].s, li: el('lock', (g[0].low / TOP).toFixed(3), (g.at(-1).high / TOP).toFixed(3), `<i></i><span>${names(g)}</span><small>${up(g) < 1 ? tr('nearlyLevelLower') : tr('upMetresLower', { height: Math.round(up(g)) })}</small>`) })),
    ...BRIDGES.map((b) => ({ s: b.s, b, li: el('span', at(b.u), at(b.u), `<a class="stop" href="${href(`/bridges/${b.s < 25000 ? 'st-catharines' : 'port-colborne'}/${b.slug}/`)}"><i></i><b>${b.name}</b><span class="say"></span></a>`) })),
    { s: 9e9, li: el('end', 1, 1, tr('lakeErieColumn')) },
  ].sort((p, q) => p.s - q.s)
  ol.replaceChildren(...rows.map((r) => r.li))
  let ships = []
  return {
    draw() {
      for (const { b, li } of rows) if (b) { const a = li.firstChild, l = live(b.id), say = words(l).short, t = a.querySelector('.say'); a.dataset.s = HUE[l?.status ?? 'unknown']; if (t.textContent !== say) t.textContent = say; t.classList.toggle('sk', feed.state === 'loading') }
      ships.forEach((li) => li.remove())
      ships = (feed.boatsLive ? [...feed.boats.values()].filter((v) => v.len > 85) : []).sort((p, q) => p.s - q.s).map((v) => {
        const y = at(sToU(v.s)), moving = v.knots > 0.4, li = el(`vessel${v.dir > 0 ? ' south' : ''}`, y, y, `<i></i><b>${title(v.name)}</b><small>${moving ? tr(!v.dir ? 'movingUnknown' : v.dir > 0 ? 'movingSouth' : 'movingNorth', { count: tenth(v.knots) }) : tr('stoppedLower')}</small>`)
        ol.insertBefore(li, rows.find((r) => r.s > v.s).li); return li
      })
    },
  }
}
