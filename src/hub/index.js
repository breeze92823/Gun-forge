import { Group } from 'three'
import { bake, bakeChunks } from '../bake.js'
import { HUB } from '../config.js'
import { buildGround, buildOutside, groundColliders, ROADS } from './ground.js'
import { buildCastle } from './castle.js'
import { buildForge } from './forge.js'
import { buildShops } from './shops.js'
import { buildTraining } from './training.js'
import { buildShowroom } from './showroom.js'
import { buildAttractions } from './attractions.js'
import { createEmitter } from '../fx/particles.js'

// The hub: assembles every area. Static brick geometry is collected into `root`
// and baked to one mesh per material (a few dozen draw calls for the whole castle
// and its props); anything that animates is added to the scene by its builder.
// Floating labels beyond HUB.labelRange are hidden (each is its own draw call).
export function buildHub(scene, { equip }) {
  const root = new Group()
  const floor = new Group()
  buildGround(floor)
  groundColliders()
  buildOutside(scene)
  const castle = buildCastle(scene, root)
  const updaters = [
    buildForge(scene, root),
    buildShops(scene, root),
    buildTraining(scene, root),
    buildShowroom(scene, root, equip),
    buildAttractions(scene, root),
  ]
  scene.add(bakeChunks(floor, 64, false))
  scene.add(bakeChunks(root, 64, true))

  // Falling snow in a box that follows the player.
  const snow = createEmitter(scene, {
    boxes: [{ x: 0, y: 9, z: 0, sx: 34, sy: 8, sz: 34 }],
    count: 700, life: 8, velocity: [0.3, -1.7, 0.1], spread: [0.25, 0.3, 0.25], sway: 0.7,
    size: 0.22, color: '#ffffff', opacity: 0.9, additive: false, sprite: 'flake', seed: 5, maxPx: 36,
  })

  const labels = []
  scene.traverse((o) => {
    if (o.isSprite) labels.push(o)
  })
  let cullT = 0
  const r2 = HUB.labelRange * HUB.labelRange
  return {
    gate: castle.gate,
    update(dt, t, focus) {
      for (const u of updaters) u?.(dt, t)
      snow.position.set(focus.x, focus.y, focus.z)
      cullT -= dt
      if (cullT <= 0) {
        cullT = 0.25
        for (const s of labels) {
          const dx = s.position.x - focus.x
          const dz = s.position.z - focus.z
          s.visible = dx * dx + dz * dz < r2
        }
      }
    },
    // Footstep surface under (x, z).
    surfaceAt(x, z) {
      if (z > 49 && z < 63 && x > -26 && x < -8) return 'wood'
      if (x < -42 && x > -50 && z > -18 && z < 16) return 'wood'
      if (Math.hypot(x - HUB.forge.x, z - HUB.forge.z) < HUB.forge.plazaRadius + 3) return 'brick'
      for (const [x0, x1, z0, z1] of ROADS) if (x > x0 - 1.5 && x < x1 + 1.5 && z > z0 - 1.5 && z < z1 + 1.5) return 'brick'
      if (z < -44) return 'brick'
      return 'grass'
    },
  }
}
