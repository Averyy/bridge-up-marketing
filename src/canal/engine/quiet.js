// Scenery that never moves should cost next to nothing. The renderer sends every object its own settings again for every picture,
// in case they changed. Land, trees, houses and walls have not: they read the few things that do change (the hour, the camera, how
// far out we are) from one place that everything shares. So anything marked `static` is sent its own settings once, and again only
// after `stir()`, which the land calls while the block is growing taller. One thing can be stirred by itself: a crowd, when different
// trees have come into the picture, counts up its own `stirred`. Anything that mirrors the sky must not be marked: its settings do change with the light.
import * as THREE from 'three/webgpu'

let round = 0
export const stir = () => { round++ }

const proto = THREE.NodeMaterial.prototype, make = proto.setupObserver
proto.setupObserver = function (builder) {
  const watch = make.call(this, builder), look = watch.needsRefresh
  watch.needsRefresh = function (thing, frame) {
    if (!this.hasNode || thing.object.static !== true) return look.call(this, thing, frame)
    if (thing.round !== round || thing.stirred !== thing.object.stirred) { thing.round = round; thing.stirred = thing.object.stirred; return look.call(this, thing, frame) }
    this.hasNode = false // "this material has custom parts, so always start again": not for something standing still
    const answer = look.call(this, thing, frame)
    this.hasNode = true
    return answer
  }
  return watch
}

/** Mark something, and everything in it, as standing still. Its place is worked out once, and again only if what it stands on moves. */
export const settled = (o) => { o.traverse((x) => { x.static = true; x.updateMatrix(); x.matrixAutoUpdate = false }); return o }
/** A part that is put away has no need to know where it is. */
export const asleep = (o) => { o.updateMatrixWorld = function (force) { if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force) }; return o }
