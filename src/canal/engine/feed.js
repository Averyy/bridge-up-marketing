// The live Bridge Up feed: WebSocket first, REST if it drops or goes quiet. Read-only.
import { BRIDGES, locate, S_END } from './canal.js'
import { t } from './lang.js'

const API = window.__api?.rest ?? 'https://api.bridgeup.app'
const WS = window.__api?.ws ?? 'wss://api.bridgeup.app/ws'
const KEY = { Open: 'open', Closed: 'closed', Closing: 'closing', 'Closing soon': 'closingSoon', Opening: 'opening', Construction: 'construction' }
// The supporting pages also cover Montréal.
const ids = new Set([...BRIDGES.map((b) => b.id), 'K_CPRailwayBridgeB', 'K_CPRailwayBridgeA', 'MSS_VictoriaBridgeDownstream', 'MSS_VictoriaBridgeUpstreamCyc', 'MSS_SainteCatherineRecreoParc', 'SBS_StLouisdeGonzagueBridge', 'SBS_LarocqueBridgeSalaberryde'])
const mode = new URLSearchParams(location.search).get('feed')
const recent = (date) => !!date && (mode === 'recorded' || Date.now() - date < 120000)
let loading = true, boatsTried = false
export const feed = {
  get state() { return recent(this.updated) ? 'live' : loading ? 'loading' : 'down' },
  get boatsLive() { return recent(this.boatsUpdated) },
  get boatsLoading() { return !boatsTried },
  bridges: new Map(), boats: new Map(), updated: null, boatsUpdated: null,
  /** When a recorded copy of the feed was made, if that is what is playing. Its readings are moved to the present, so nothing else can tell it is not live. */
  recordedAt: null,
}
const subs = new Set()
export const inRecording = (d) => (feed.recordedAt && d ? new Date(+d - shift) : d)
export const onFeed = (fn) => { subs.add(fn); fn(feed); return () => subs.delete(fn) }
const emit = () => subs.forEach((fn) => fn(feed))

const number = (v) => Number.isFinite(v) && v >= 0
const coord = (v, max) => Number.isFinite(v) && Math.abs(v) <= max
const mmsi = (v) => Number.isInteger(v) && v >= 100000000 && v <= 999999999
const text = (v) => typeof v === 'string' ? v.trim() : ''
let shift = 0
function date(v) {
  if (!/^\d{4}-\d\d-\d\dT/.test(text(v))) return null
  // Date.parse silently rolls 30 February into March.
  const day = new Date(v.slice(0, 10) + 'T00:00:00Z')
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== v.slice(0, 10)) return null
  const d = new Date(Date.parse(v) + shift)
  return Number.isFinite(+d) ? d : null
}
function closures(list) {
  if (!Array.isArray(list)) return null
  const out = []
  for (const u of list) {
    const time = date(u?.time), end_time = date(u?.end_time), type = text(u?.type)
    if (!time || !type || (u.end_time != null && (!end_time || end_time < time))) continue
    out.push({ type, time, end_time })
  }
  return out.length || !list.length ? out : null
}
function bridges(data) {
  const rows = data?.bridges, out = new Map()
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return out
  for (const [id, b] of Object.entries(rows)) {
    const l = b?.live, since = date(l?.last_updated)
    if (!ids.has(id) || !since || !text(l.status)) continue
    const at = b.static?.coordinates, st = b.static?.statistics, lo = st?.closure_ci?.lower, hi = st?.closure_ci?.upper, n = st?.total_entries
    const lower = date(l.predicted?.lower), upper = date(l.predicted?.upper), range = lower && upper && lower <= upper
    const boats = Array.isArray(l.responsible_vessel_mmsi_list) ? l.responsible_vessel_mmsi_list : [l.responsible_vessel_mmsi]
    out.set(id, {
      id, at: coord(at?.lat, 90) && coord(at.lng, 180) ? at : null,
      status: Object.hasOwn(KEY, l.status) ? KEY[l.status] : 'unknown', since,
      lower: range ? lower : null, upper: range ? upper : null,
      boats: boats.filter(mmsi), upcoming: closures(l.upcoming_closures),
      typical: number(lo) && number(hi) && lo <= hi && Number.isSafeInteger(n) && n > 0 ? { avg: number(st.average_closure_duration) ? st.average_closure_duration : null, lo, hi, n } : null,
    })
  }
  return out
}
function boats(data) {
  const out = new Map()
  if (!Array.isArray(data?.vessels)) return null
  let ours = 0
  for (const v of data.vessels) {
    if (v?.region !== 'welland') continue
    ours++; if (!mmsi(v.mmsi)) continue
    const { lat, lon } = v.position ?? {}, seen = date(v.last_seen), knots = v.speed_knots
    if (!coord(lat, 90) || !coord(lon, 180) || !seen || !number(knots) || knots >= 102.3) continue
    const { s, off } = locate(lat, lon)
    if (!Number.isFinite(s) || !Number.isFinite(off) || off > 1200 || s < -6000 || s > S_END + 6000) continue
    const dir = v.last_direction === 'downbound' ? -1 : v.last_direction === 'upbound' ? 1 : null
    const { length, width } = v.dimensions ?? {}
    out.set(v.mmsi, {
      mmsi: v.mmsi, name: text(v.name) || t('unnamedVessel'), type: text(v.type_name) || 'Unknown type', cat: text(v.type_category),
      len: number(length) && length > 0 ? length : null, wid: number(width) && width > 0 ? width : null,
      knots, dir, s, off, dest: text(v.destination), seen, at: performance.now(),
    })
  }
  return ours && !out.size ? null : out
}

const channels = {
  bridges: { read: bridges, stamp: 'updated', rev: 0, next: 0 },
  boats: { read: boats, stamp: 'boatsUpdated', rev: 0, next: 0 },
}
const names = Object.keys(channels)
let ws, tries = 0, retry, watch, running = false, heard = new Set() // which channels this connection has already told us about
const REFRESH = 75000 // ask again well before a reading would count as old, so a quiet hour never looks like a broken one
function take(name, data) {
  const c = channels[name], map = c.read(data)
  if (!map || (name === 'bridges' && !map.size)) return false // no ships at all is an answer, every winter. No bridges at all is a fault.
  feed[name] = map; feed[c.stamp] = new Date()
  if (name === 'bridges') loading = false
  if (name === 'boats') boatsTried = true
  c.rev++; c.next = Date.now() + 30000
  return true
}
async function get(name) {
  const path = mode === 'recorded' ? `/recorded/${name}.json` : `${API}/${name}`
  const kept = window.__early?.[name], early = mode !== 'recorded' && kept && Date.now() - window.__early.t < 15000 && kept
  if (kept) delete window.__early[name]
  const r = early ? await early.catch(() => fetch(path, { signal: AbortSignal.timeout(9000), cache: 'no-store' })) : await fetch(path, { signal: AbortSignal.timeout(9000), cache: 'no-store' })
  if (!r.ok) throw Error(r.status)
  return r.json()
}
async function rest(name) {
  const c = channels[name], rev = ++c.rev, start = Date.now()
  c.next = start + 30000
  let data
  try { data = await get(name) } catch {}
  if (!running || rev !== c.rev) return
  if (Date.now() - start > 10000) data = null
  if (!take(name, data) && name === 'bridges') loading = false
  if (name === 'boats') boatsTried = true
  check(true)
}
function check(changed = false) {
  if (!running) return
  clearTimeout(watch)
  let delay = 10000
  for (const name of names) {
    const c = channels[name], stamp = feed[c.stamp], stale = !recent(stamp), due = !stamp || Date.now() - stamp >= REFRESH
    if (stale && stamp && !c.expired) { c.expired = changed = true; c.next = 0; if (name === 'bridges') loading = true } // just woken from sleep: say we are checking, not that it is broken
    if (!due) { c.expired = false; delay = Math.min(delay, REFRESH - (Date.now() - stamp)) }
    if (due || ws?.readyState !== 1) {
      if (Date.now() >= c.next) rest(name)
      delay = Math.min(delay, c.next - Date.now())
    }
  }
  watch = setTimeout(check, Math.max(1, delay))
  if (changed) emit()
}
function connect() {
  const closed = () => {
    ws = null
    if (tries < 8) retry = setTimeout(connect, Math.min(60000, 4000 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
    check()
  }
  try { ws = new WebSocket(WS) } catch { return closed() }
  const socket = ws; heard = new Set()
  socket.onopen = () => { if (socket === ws) socket.send(JSON.stringify({ action: 'subscribe', channels: names })) }
  socket.onmessage = (e) => {
    if (socket !== ws) return
    let m
    try { m = JSON.parse(e.data) } catch { return }
    if (m?.type === 'ping') { // the server speaks up when something changes, and otherwise only says it is still there: nothing has changed
      for (const name of heard) feed[channels[name].stamp] = new Date()
      socket.send(JSON.stringify({ action: 'pong' })); return check()
    }
    if (!names.includes(m?.type) || !take(m.type, m.data)) return
    heard.add(m.type); tries = 0; check(true)
  }
  socket.onclose = () => { if (socket === ws) closed() }
}
function resume() {
  if (!running) { running = true; tries = 0; check(true); if (!document.body.classList.contains('street')) connect() }
  else check()
}
export async function startFeed() {
  if (mode === 'recorded') {
    shift = 0
    const [b, v] = await Promise.allSettled(names.map(get))
    // Move the saved readings together, keeping their real spacing.
    const times = Array.isArray(v.value?.vessels) ? v.value.vessels.map((x) => date(x?.last_seen)).filter(Boolean) : []
    if (times.length) { feed.recordedAt = Math.max(...times); shift = Date.now() - feed.recordedAt }
    loading = false; boatsTried = true; take('bridges', b.value); take('boats', v.value)
    return emit()
  }
  if (mode) { loading = mode !== 'down'; boatsTried = mode === 'down'; return emit() }
  if (running) return
  document.addEventListener('visibilitychange', () => check())
  addEventListener('online', () => { if (running) { for (const c of Object.values(channels)) c.next = 0; check() } })
  addEventListener('pageshow', resume)
  addEventListener('pagehide', () => {
    running = false; clearTimeout(watch); clearTimeout(retry)
    for (const c of Object.values(channels)) { c.rev++; c.next = 0 }
    const old = ws; ws = null; old?.close(1000)
  })
  resume()
}
