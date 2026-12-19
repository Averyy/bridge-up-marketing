import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../../', import.meta.url), read = (path) => readFileSync(new URL(path, root), 'utf8')

test('browsers may keep the pictures of every page', () => {
  const kept = new RegExp(`^(?:${read('next.config.ts').match(/:dir\(([^)]+)\)/)[1]})$`)
  const sources = ['src/canal/content.ts', 'src/canal/pages.ts', 'src/canal/meta.ts', 'src/canal/engine/home.js', 'src/canal/engine/stills.js', 'src/canal/engine/turntable.js', 'src/canal/engine/words.js'].map(read).join('\n')
  const used = readdirSync(new URL('public/', root), { withFileTypes: true }).filter((d) => d.isDirectory() && sources.includes(`/${d.name}/`)).map((d) => d.name).filter((name) => name !== 'recorded')
  assert.ok(used.length > 4)
  assert.deepEqual(used.filter((name) => !kept.test(name)), [])
})

test('a still picture is hidden only once the 3D scene covers it', () => {
  const css = ['base', 'home', 'site', 'live', 'beta'].map((name) => read(`src/canal/styles/${name}.css`)).join('\n').replace(/\/\*[^]*?\*\//g, '')
  const hiding = [...css.matchAll(/([^{}]*#poster[^{}]*)\{([^{}]*)\}/g)].filter(([, , rule]) => /visibility:\s*hidden|display:\s*none/.test(rule)).map(([, selector]) => selector.trim())
  assert.deepEqual(hiding, ['.unveiled #poster'])
})
