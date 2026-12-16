// A few gulls that follow whichever big ship is passing. Illustrative, like the cars.
import * as THREE from 'three/webgpu'
import { Fn, abs, attribute, cos, float, mix, normalGeometry, normalLocal, positionGeometry, sign, sin, smoothstep, time, uniform, vec3 } from 'three/tsl'
import { matt, rand, themed } from './kit.js'

const COUNT = 11
/** A herring gull, about a metre and a half across: a rounded body, wings that rise to the elbow and bend down at the wrist, a fan of tail. Both faces of the wing are drawn. */
function body() {
  const p = [], tri = (a, b, c) => p.push(...a, ...b, ...c), quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d) }, both = (a, b, c, d) => { quad(a, b, c, d); quad(a, d, c, b) }
  const ring = (z, r, y) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const t = (k / 8) * Math.PI * 2; return [Math.cos(t) * r, y + Math.sin(t) * r * 0.86, z] })
  const rings = [[0.47, 0.004, 0.012], [0.4, 0.035, 0.02], [0.28, 0.07, 0.022], [0.1, 0.085, 0.01], [-0.08, 0.075, 0], [-0.26, 0.045, 0.006], [-0.4, 0.016, 0.014]].map(([z, r, y]) => ring(z, r, y))
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 8; k++) quad(rings[i][k], rings[i][(k + 1) % 8], rings[i + 1][(k + 1) % 8], rings[i + 1][k])
  for (const s of [1, -1]) {
    const lead = [[0.05, 0.04, 0.13], [0.36, 0.12, 0.17], [0.7, 0.1, 0.11], [0.98, 0.02, 0.0], [1.16, -0.04, -0.13]], back = [[0.05, 0.04, -0.12], [0.36, 0.11, -0.13], [0.7, 0.09, -0.12], [0.98, 0.02, -0.13], [1.16, -0.04, -0.15]]
    for (let i = 0; i < 4; i++) { const m = (q) => [q[0] * s, q[1], q[2]]; both(m(lead[i]), m(lead[i + 1]), m(back[i + 1]), m(back[i])) }
  }
  both([0, 0.02, -0.36], [0.09, 0.025, -0.52], [0, 0.03, -0.55], [-0.09, 0.025, -0.52])
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals()
  return g
}
export function buildGulls(scene) {
  const src = body(), g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(COUNT * 4)
  for (let i = 0; i < COUNT; i++) seed.set([14 + rand(i, 1) * 34, 20 + rand(i, 2) * 17, (rand(i, 3) < 0.5 ? -1 : 1) * (7.5 + rand(i, 4) * 3), rand(i, 5) * 6.283], i * 4)
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k])
  g.setAttribute('bird', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = COUNT
  const centre = uniform(new THREE.Vector3()), here = uniform(0), m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 })
  m.positionNode = Fn(() => {
    const B = attribute('bird', 'vec4'), q = positionGeometry, n = normalGeometry, t = time, turn = sign(B.z)
    const a = B.w.add(t.mul(B.z).div(B.x)), reach = B.x.mul(sin(t.mul(0.23).add(B.w.mul(3))).mul(0.16).add(1))
    const beat = smoothstep(-0.2, 0.5, sin(t.mul(0.55).add(B.w.mul(5)))).mul(0.85).add(0.15), flap = sin(t.mul(9.5).add(B.w.mul(7))).mul(beat) // a few beats, then a glide
    const lift = abs(q.x).pow(1.35).mul(flap.mul(0.42).add(0.1)), x = q.x, y = q.y.add(lift), z = q.z
    const lean = turn.mul(-0.42), x1 = x.mul(cos(lean)).sub(y.mul(sin(lean))), y1 = x.mul(sin(lean)).add(y.mul(cos(lean)))
    const h = a.negate().add(float(Math.PI / 2).mul(turn.oneMinus())), s = sin(h), c = cos(h), size = here.mul(1.35)
    normalLocal.assign(vec3(n.x.mul(c).add(n.z.mul(s)), n.y, n.z.mul(c).sub(n.x.mul(s))))
    return centre.add(vec3(cos(a).mul(reach).mul(1.25), B.y.add(sin(t.mul(0.6).add(B.w.mul(9))).mul(2.6)), sin(a).mul(reach))).add(vec3(x1.mul(c).add(z.mul(s)), y1, z.mul(c).sub(x1.mul(s))).mul(size))
  })()
  const above = smoothstep(-0.2, 0.3, normalGeometry.y).mul(smoothstep(0.08, 0.2, abs(positionGeometry.x))) // grey on top of the wing, white beneath and on the body
  m.colorNode = mix(mix(themed('#fafbfb', '#8fa0ad'), themed('#a9b2b8', '#56636d'), above), themed('#26292c', '#1a1e22'), smoothstep(0.9, 1.04, abs(positionGeometry.x))) // and black wingtips
  matt(m)
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = true; mesh.visible = false; scene.add(mesh)
  let ship = null
  return (dt, ships, dist, dark) => {
    const near = dist < 700 && !dark ? ships.filter((s) => s.L > 85 && (Math.abs(s.way) / 4.2) > 0.2).sort((a, b) => a.eyeAt - b.eyeAt)[0] : null
    if (near !== ship && here.value < 0.02) ship = near
    here.value += ((ship && near === ship ? 1 : 0) - here.value) * Math.min(1, dt * 1.6)
    mesh.visible = here.value > 0.01
    if (ship) { const p = ship.group.position, f = ship.L * 0.3; centre.value.set(p.x + Math.sin(ship.h) * f, p.y, p.z + Math.cos(ship.h) * f) }
  }
}
