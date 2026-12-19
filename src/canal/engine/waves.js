// Pictures of real water, worked out once when the page opens.
// The wind waves come from a spectrum (Cox and Munk: every octave of small waves is about equally steep), turned into a surface
// with a Fourier transform. Each point keeps its slope and how steep its neighbours are, so when waves get too small to see,
// the water goes rough instead of flat. That is what stops it looking like plastic.
import * as THREE from 'three/webgpu'
import { texture } from 'three/tsl'
import { N, grown, had } from './grain.js'

const halves = (f) => Uint16Array.from(f, THREE.DataUtils.toHalfFloat), filled = new WeakSet()
const tiled = (d, type, known) => {
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, type)
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  if (known) filled.add(t)
  return t
}
function wind() { const f = had('wind'); return tiled(f ? halves(f) : new Uint16Array(N * N * 4), THREE.HalfFloatType, f) }
/** Foam is a net of bubbles with holes in it. r: the net, coarse. g: the net, fine. */
function net() { const d = had('net'); return tiled(d ?? new Uint8Array(N * N * 4), THREE.UnsignedByteType, d) }
let windTex = null, netTex = null
const fill = async (t, name, turn) => { if (filled.has(t)) return; t.image.data = turn(await grown(name)); t.needsUpdate = true; filled.add(t) }
export async function prepareWaves() { await fill((windTex ??= wind()), 'wind', halves); await fill((netTex ??= net()), 'net', (d) => d) }
/** Slope across and along, mean square slope, height. Steepness is 1 on average; waves travel towards +x. */
export const waves = (at) => texture((windTex ??= wind()), at)
export const bubbles = (at) => texture((netTex ??= net()), at)
