import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { formatClosureRange, formatLastUpdated } from './times.ts'

const now = new Date('2026-12-19T18:30:00-05:00')
const words = (locale) => { const all = JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), 'utf8')).bridgeStatus; return (key) => all[key] }
const plain = (text) => text.replace(/\s/g, ' ')
const changed = (locale, iso) => plain(formatLastUpdated(iso, locale, now))
const range = (locale, start, end = null) => plain(formatClosureRange(words(locale), locale, start, end, now))
const each = (read) => ['en', 'fr', 'es'].map(read)

test('the street map writes times and dates in the page language', () => {
  assert.deepEqual(each((l) => changed(l, '2026-12-19T16:35:00-05:00')), ['4:35pm', '16 h 35', '4:35 p.m.'])
  assert.deepEqual(each((l) => changed(l, '2026-12-18T16:35:00-05:00')), ['Dec 18 4:35pm', '18 déc., 16 h 35', '18 dic, 4:35 p.m.'])
})

test('planned closures are named in the page language', () => {
  assert.deepEqual(each((l) => range(l, '2026-12-22T09:00:00-05:00', '2026-12-22T12:00:00-05:00')), ['Tue, Dec 22 9:00am – 12:00pm', 'mar. 22 déc. 9 h 00 – 12 h 00', 'mar 22 de dic 9:00 a.m. – 12:00 p.m.'])
  assert.deepEqual(each((l) => range(l, '2026-12-19T19:06:00-05:00')), ['Today 7:06pm', "Aujourd'hui 19 h 06", 'Hoy 7:06 p.m.'])
  assert.deepEqual(each((l) => range(l, '2026-12-20T00:00:00-05:00', '2026-12-20T23:59:00-05:00')), ['Tomorrow (all day)', 'Demain (toute la journée)', 'Mañana (todo el día)'])
})

test('a visitor in another time zone sees the time at the bridge', () => {
  const zone = process.env.TZ
  process.env.TZ = 'America/Vancouver'
  try {
    assert.equal(changed('en', '2026-12-19T16:35:00-05:00'), '4:35pm')
    assert.equal(range('en', '2026-12-20T00:00:00-05:00', '2026-12-21T23:59:00-05:00'), 'Tomorrow – Mon, Dec 21 (all day)')
  } finally {
    if (zone === undefined) delete process.env.TZ
    else process.env.TZ = zone
  }
})
