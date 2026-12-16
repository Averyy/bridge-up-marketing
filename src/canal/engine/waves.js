// Pictures of real water, worked out once when the page opens.
// The wind waves come from a spectrum (Cox and Munk: every octave of small waves is about equally steep), turned into a surface
// with a Fourier transform. Each point keeps its slope and how steep its neighbours are, so when waves get too small to see,
// the water goes rough instead of flat. That is what stops it looking like plastic.
import * as THREE from 'three/webgpu'
import { texture } from 'three/tsl'
import { N, grain } from './grain.js'

function wind() {
  const f = grain('wind'), d = Uint16Array.from(f, THREE.DataUtils.toHalfFloat)
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.HalfFloatType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
/** Foam is a net of bubbles with holes in it. r: the net, coarse. g: the net, fine. */
function net() {
  const d = grain('net')
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
let windTex = null, netTex = null
export async function prepareWaves(step) { windTex ??= wind(); await step(); netTex ??= net() }
/** Slope across and along, mean square slope, height. Steepness is 1 on average; waves travel towards +x. */
export const waves = (at) => texture((windTex ??= wind()), at)
export const bubbles = (at) => texture((netTex ??= net()), at)
