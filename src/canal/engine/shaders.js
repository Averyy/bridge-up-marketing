import * as THREE from 'three/webgpu'

const spare = [], renamed = new WeakSet(), arriving = new WeakMap(), kinds = new WeakMap(), asked = new Set(), broken = new Map(), dead = new WeakMap(), written = new Map()
let renderer = null, sink = null, turn = null, late = null, ahead = false, live = false, line = Promise.resolve()

const typeOf = (d) => `${d.array?.constructor?.name?.[0] ?? ''}${d.array?.BYTES_PER_ELEMENT ?? ''}`
const layout = (a, name) => { const d = a.isInterleavedBufferAttribute ? a.data : a; return `${name}:${a.itemSize}${typeOf(d)}${a.normalized ? 'n' : ''}${d.stride ? `s${d.stride}@${a.offset}` : ''}${d.isInstancedBufferAttribute || d.isInstancedInterleavedBuffer ? `x${d.meshPerAttribute}` : ''}` }
const describe = (o) => [o.type, +o.receiveShadow, o.isInstancedMesh ? `i${o.instanceColor ? 'c' : ''}` : '', o.skeleton?.bones.length ?? '', Object.keys(o.geometry.morphAttributes ?? {}).length, ...Object.entries(o.geometry.attributes).map(([name, a]) => layout(a, name)), ...[o.material].flat().map((m) => `${m.uuid}${m.version}`)].join(' ')
function kindOf(o) {
  const m = o.material, v = Array.isArray(m) ? m.map((x) => x.version).join() : m.version, was = kinds.get(o)
  if (was && was.g === o.geometry && was.m === m && was.v === v && was.r === o.receiveShadow) return was.kind
  const kind = describe(o); kinds.set(o, { g: o.geometry, m, v, r: o.receiveShadow, kind })
  return kind
}
export const drawable = (o) => (o.isMesh || o.isSprite || o.isPoints || o.isLine) && !!o.material

function rename(state) {
  if (renamed.has(state)) return
  renamed.add(state)
  for (const k of ['vertexShader', 'fragmentShader']) { const names = new Map(); state[k] = state[k]?.replace(/\b(nodeUniform|nodeVarying|nodeVar|nodeConst|fn)(\d+)/g, (m, kind) => names.get(m) ?? (names.set(m, kind + names.size), names.get(m))) }
}

function twin(object) {
  const { context } = object, was = context.stateKey
  context.stateKey = was.replace(/^(\d+:\d+:\d+):[^-]*/, '$1')
  try { return object.getCacheKey() } finally { context.stateKey = was }
}

function again(P, object, made) {
  const key = made.cacheKey
  if (!dead.has(made)) {
    const tries = (broken.get(key) ?? 0) + 1
    broken.set(key, tries); dead.set(made, tries < 3)
    if (dead.get(made) && P.caches.get(key) === made) P.caches.delete(key)
  }
  if (!dead.get(made)) return false
  const next = P.caches.get(key)
  P.delete(object)
  if (next && next !== made) P.caches.set(key, next)
  return true
}

export function attend(to) {
  renderer = to
  const N = renderer._nodes, P = renderer._pipelines, write = N.getForRender, get = P.getForRender, ready = P.isReady, begin = renderer._beginPreCompile, end = renderer._finishPreCompile, shadows = renderer._getShadowNodes, same = renderer.backend.isWebGPUBackend
  N.getForRender = (object) => {
    const had = N.get(object).nodeBuilderState
    if (had) return had
    const cache = N.nodeBuilderCache, key = N.getForRenderCacheKey(object), like = twin(object), done = cache.has(key) ? null : written.get(like)?.deref()
    if (done) cache.set(key, done)
    const state = write.call(N, object)
    if (cache.get(key) === state) written.set(like, new WeakRef(state))
    return state
  }
  N.getForRenderAsync = (object) => Promise.resolve(N.getForRender(object))
  P.getForRender = (object, wait = null) => {
    if (same) rename(object.getNodeBuilderState())
    if (spare.length > 64) spare.length = 0
    const to = wait ? (live ? null : turn?.jobs) ?? wait : sink ?? (ahead ? spare : null), n = to?.length ?? 0, made = get.call(P, object, to)
    if (to && to.length > n) arriving.set(made, to.at(-1))
    return made
  }
  P.isReady = (object) => {
    const is = ready.call(P, object), made = P.get(object).pipeline
    if (is || !made) return is
    if (renderer.backend.get(made).error && !again(P, object, made)) return false
    late?.push(arriving.get(made))
    return false
  }
  renderer._beginPreCompile = function (state) {
    if (turn) { turn.back = this.getRenderTarget(); turn.at ??= turn.back; if (turn.back !== turn.at) this.setRenderTarget(turn.at) }
    return begin.call(this, state)
  }
  renderer._finishPreCompile = function () {
    try { return end.call(this) } finally { if (turn && this.getRenderTarget() !== turn.back) this.setRenderTarget(turn.back) }
  }
  renderer._getShadowNodes = (m) => { const nodes = shadows.call(renderer, m); if (!(m.alphaTest > 0 || m.maskNode || m.maskShadowNode || m.castShadowNode)) nodes.colorNode = null; return nodes }
}

export const allWritten = () => line
export const keepAhead = () => { ahead = true }
export const goLive = (on = true) => { live = on }
export function atOnce(job) { const was = ahead; ahead = false; try { return job() } finally { ahead = was } }

export function draft(job) {
  const jobs = []; sink = jobs
  try { job() } finally { sink = null }
  return Promise.allSettled(jobs)
}

export function queue(job) {
  const mine = { jobs: [], at: null, back: null }
  const now = line.then(async () => { turn = mine; try { await job() } finally { turn = null } })
  line = now.catch(() => {})
  return now.then(() => Promise.allSettled(mine.jobs))
}

export function ask(scene, look, target, outputs, objects) {
  const fresh = []
  for (const o of objects) { const kind = kindOf(o); if (!asked.has(kind)) { asked.add(kind); fresh.push(o) } }
  if (!fresh.length) return Promise.resolve()
  const held = new THREE.Group(); held.matrixAutoUpdate = held.matrixWorldAutoUpdate = false
  const job = queue(() => {
    const was = renderer.getRenderTarget(), mrt = renderer.getMRT(), { depth } = renderer, shown = fresh.map((o) => [o, o.visible, o.frustumCulled])
    target.samples = renderer.samples
    renderer.setRenderTarget(target); renderer.setMRT(outputs); renderer.depth = true
    for (const o of fresh) { o.visible = true; o.frustumCulled = false }
    held.children = fresh
    try { return renderer.compileAsync(held, look, scene) } finally {
      held.children = []
      for (const [o, visible, frustumCulled] of shown) { o.visible = visible; o.frustumCulled = frustumCulled }
      renderer.depth = depth; renderer.setMRT(mrt); renderer.setRenderTarget(was)
    }
  })
  return job.catch((error) => console.warn('Shaders', error))
}

const pause = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)))
export async function complete(draw, until = performance.now() + 12000) {
  while (performance.now() < until) {
    late = []
    let made, missed
    try { made = draft(draw) } finally { missed = late; late = null }
    if (!missed.length) { await Promise.race([made, pause(until - performance.now())]); return true }
    await Promise.race([Promise.allSettled([made, ...missed]), pause(until - performance.now())])
    if (missed.includes(undefined)) await pause(50)
  }
  return false
}
