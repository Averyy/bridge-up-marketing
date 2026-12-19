import { expect, had, wanted } from './grain.js'

const pause = () => new Promise((r) => setTimeout(r))
export function workAhead() {
  const names = wanted()
  if (!names.length) return
  const arrived = expect(names), here = async () => { for (const name of names) if (!had(name)) { await pause(); arrived(name) } }
  let worker, wait = 0
  const alone = () => { clearTimeout(wait); worker?.terminate(); here() }
  try { worker = new Worker(new URL('./grain-worker.js', import.meta.url), { type: 'module' }) } catch { alone(); return }
  wait = setTimeout(alone, 4000)
  worker.onmessage = ({ data: [name, d] }) => { arrived(name, d); if (names.every(had)) { clearTimeout(wait); worker.terminate() } }
  worker.onerror = (e) => { e.preventDefault?.(); alone() }
  worker.postMessage(names)
}
