// Beams of low sunlight, broken by whatever stands in front of the sun. The scene already keeps a small picture of the light around the
// sun, dark wherever steel, trees or a ship cover it. From every dot this looks towards the sun and adds up the light on the way: first in
// long strides, then in short ones between them, which is as smooth as a hundred looks and costs twenty.
import * as THREE from 'three/webgpu'
import { Fn, Loop, float, screenUV, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { night, shared } from './kit.js'
import { golden, sunDir } from './sky.js'

const STEPS = 10, tune = { gain: 0.75 }
export function beams(source) {
  const target = () => new THREE.RenderTarget(720, 450, { type: THREE.HalfFloatType, depthBuffer: false }), first = target(), second = target()
  const sun = uniform(new THREE.Vector2(0.5, 0.5)), wide = uniform(1.6), power = shared(0), v = new THREE.Vector3()
  const stride = (from, length) => { const m = new THREE.NodeMaterial(); m.fragmentNode = Fn(() => {
    const at = screenUV.toVar(), way = sun.sub(at).mul(length).toVar(), sum = vec3(0).toVar()
    Loop(STEPS, ({ i }) => { sum.addAssign(texture(from, at.add(way.mul(float(i).add(0.5).div(STEPS)))).level(0).rgb) })
    return vec4(sum.div(STEPS), 1)
  })(); return new THREE.QuadMesh(m) }
  const long = stride(source, 0.94), short = stride(first.texture, 0.094)
  const far = vec2(sun.x.sub(screenUV.x).mul(wide), sun.y.sub(screenUV.y)).length()
  const light = texture(second.texture, uv()).level(0).rgb.mul(smoothstep(1.05, 0.05, far).mul(far.mul(2.2).add(0.75))).mul(power)
  /** Work them out for this picture. Nothing at all happens unless the sun is low and somewhere near the frame. */
  function cast(renderer, camera, w, h) {
    v.copy(camera.position).addScaledVector(sunDir.value, 1e4).project(camera); const x = v.x * 0.5 + 0.5, y = 0.5 - v.y * 0.5, out = Math.max(0, -x, x - 1, -y, y - 1)
    const want = v.z < 1 && out < 0.4 ? golden.value * (1 - night.value) * (1 - out / 0.4) : 0; power.value = want * tune.gain
    if (want < 0.004) return
    sun.value.set(x, y); wide.value = w / h
    const was = renderer.getRenderTarget(), mrt = renderer.getMRT(); renderer.setMRT(null)
    renderer.setRenderTarget(first); long.render(renderer); renderer.setRenderTarget(second); short.render(renderer)
    renderer.setRenderTarget(was); renderer.setMRT(mrt)
  }
  return { light, cast, power, tune }
}
