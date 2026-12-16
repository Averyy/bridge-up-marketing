// A camera lens. The subject is sharp, and things well in front of it or behind it go soft, like a photograph of a model.
import * as THREE from 'three/webgpu'
import { Fn, If, abs, cos, dot, float, max, mix, positionView, screenCoordinate, sin, smoothstep, uv, vec2 } from 'three/tsl'
import { shared } from './kit.js'

export const lens = { focus: shared(400), dead: shared(0.2), gain: shared(1.3), most: shared(6), pixel: shared(new THREE.Vector2(1 / 1440, 1 / 900)) }
/** How far out of focus a surface is, 0 to 1. Every material writes it beside its glow. */
export const softness = () => { const z = positionView.z.negate().max(1); return abs(z.sub(lens.focus)).div(z).sub(lens.dead).mul(lens.gain).clamp(0, 1) }

const TURN = 2.399963, START = 1.1 // a blur smaller than this many dots cannot be seen, so it is not worked out
/** `taps` looks round each dot, in a spiral. A small blur needs few of them. */
const blur = (picture, notes, at, base, c, r, taps) => {
  const sum = base.toVar(), total = float(1).toVar(), spin = dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().mul(6.2832), cs = cos(spin).toVar(), sn = sin(spin).toVar() // each dot turns the pattern its own way, so the blur never shows its samples
  for (let i = 0; i < taps; i++) {
    const a = i * TURN, d = Math.sqrt((i + 0.5) / taps), ox = Math.cos(a) * d, oy = Math.sin(a) * d, p = at.add(vec2(cs.mul(ox).sub(sn.mul(oy)), sn.mul(ox).add(cs.mul(oy))).mul(r).mul(lens.pixel)).toVar(), tap = picture.sample(p).level(0).toVar()
    const w = max(smoothstep(0, 0.5, notes.sample(p).level(0).a.div(c)), tap.a.oneMinus()) // something sharp must not smear into what is soft
    sum.addAssign(tap.mul(w)); total.addAssign(w)
  }
  return mix(base, sum.div(total), smoothstep(START, 2.1, r))
}
export const develop = (picture, notes) => Fn(() => {
  const at = uv(), base = picture.sample(at).level(0).toVar(), c = notes.sample(at).level(0).a.toVar(), r = c.mul(lens.most).toVar(), out = base.toVar()
  If(r.greaterThan(3.4), () => { out.assign(blur(picture, notes, at, base, c, r, 14)) }).ElseIf(r.greaterThan(START), () => { out.assign(blur(picture, notes, at, base, c, r, 6)) })
  return out
})()
