import { CircleGeometry, Group, Mesh, PlaneGeometry } from 'three'
import { HUB } from '../config.js'
import { RAPIER, addFixed } from '../physics.js'
import { solidBox } from '../propkit.js'
import { block, brick, pixelDisc } from './bricks.js'
import { ringMaterial } from '../fx/shaders.js'

// The courtyard floor, built like a giant brick baseplate:
//  - two-tone green checker grass (4 m cells)
//  - the forge plaza: a white pixel-circle with yellow and red rings
//  - red carpet roads with white and yellow borders between the areas
//  - the raised terrace across the north (upper training lanes, spire, boss portal)
//    with blue/white striped stairs
// Plates stack a few centimetres apart so each layer shows a little lip, like real bricks.
export const C = {
  grassA: '#47d84a',
  grassB: '#3cc43f',
  white: '#f3f5fb',
  red: '#ef4a3d',
  yellow: '#ffd21f',
  terrace: '#dcd7f7',
  terraceTop: '#e9e6fb',
  stairBlue: '#5aa8ff',
  stairWhite: '#f4f8ff',
  trimBlue: '#2f6be0',
}

export const TERRACE = { front: -52, back: HUB.bounds.minZ, height: HUB.lanes.upper.height }
const STAIR = { run: 8, steps: 12 }

// Road rectangles [x0, x1, z0, z1] (red part); borders are added around each.
export const ROADS = [
  [-3.5, 3.5, 14, 64], // spawn -> forge
  [-46, 46, -24, -19], // walkway in front of the lower lanes
  [-38, -14, -5.5, 1.5], // forge -> shops (west)
  [14, 74, -5.5, 1.5], // forge -> showroom + dungeon gate (east)
  [-30, -24, 1.5, 34], // shops -> winter shop / spin wheel
  [24, 30, 1.5, 40], // showroom -> worlds portal / leaderboards
  [-30, 30, 34, 40], // the southern loop past spawn
]

export function buildGround(root) {
  const g = new Group()
  const { minX, maxX, minZ, maxZ } = HUB.bounds
  const cell = HUB.floorCell

  // --- Grass checker (stops at the terrace) ---
  for (let x = minX; x < maxX; x += cell) {
    for (let z = TERRACE.front; z < maxZ; z += cell) {
      const w = Math.min(cell, maxX - x)
      const d = Math.min(cell, maxZ - z)
      const odd = (Math.floor((x - minX) / cell) + Math.floor((z - minZ) / cell)) % 2
      block(g, w, 0.4, d, x + w / 2, -0.4, z + d / 2, odd ? C.grassA : C.grassB, { shadow: false })
    }
  }

  // --- Roads: white outer border, yellow line, red carpet ---
  for (const [x0, x1, z0, z1] of ROADS) {
    const cx = (x0 + x1) / 2
    const cz = (z0 + z1) / 2
    const w = x1 - x0
    const d = z1 - z0
    block(g, w + 3, 0.06, d + 3, cx, 0, cz, C.white, { shadow: false })
    block(g, w + 1, 0.08, d + 1, cx, 0, cz, C.yellow, { shadow: false })
    block(g, w, 0.1, d, cx, 0, cz, C.red, { shadow: false })
  }

  // --- Forge plaza: stacked pixel discs ---
  const { x: fx, z: fz, plazaRadius: R } = HUB.forge
  pixelDisc(g, fx, fz, R + 3, 0.11, 0, C.red)
  pixelDisc(g, fx, fz, R + 2, 0.12, 0, C.white)
  pixelDisc(g, fx, fz, R + 1, 0.13, 0, C.yellow)
  pixelDisc(g, fx, fz, R, 0.14, 0, C.white)

  // --- Spawn plaza ---
  pixelDisc(g, 0, 50, 8, 0.11, 0, C.white)
  pixelDisc(g, 0, 50, 6, 0.12, 0, '#bfe6ff')

  // --- Terrace (north) ---
  const tw = maxX - minX
  const td = TERRACE.front - TERRACE.back
  const tcz = (TERRACE.front + TERRACE.back) / 2
  block(g, tw, TERRACE.height, td, (minX + maxX) / 2, 0, tcz, C.terrace, { shadow: false })
  block(g, tw, 0.05, td - 0.4, (minX + maxX) / 2, TERRACE.height, tcz - 0.2, C.terraceTop, { shadow: false })
  // Trim along the terrace face: a blue band and a white lip.
  block(g, tw, 0.7, 0.6, (minX + maxX) / 2, TERRACE.height - 1.4, TERRACE.front + 0.2, C.trimBlue, { shadow: false })
  block(g, tw, 0.4, 0.9, (minX + maxX) / 2, TERRACE.height - 0.1, TERRACE.front + 0.25, C.white, { shadow: false })

  // Stairs: centre (wide) and two side flights, blue/white striped steps.
  for (const [cx, w] of [[0, 16], [-58, 10], [58, 10]]) stairs(g, cx, w)

  root.add(g)

  // --- Spawn pad ring (animated, separate from the baked floor) ---
  const pad = new Mesh(new CircleGeometry(4.5, 48), ringMaterial('#7fe8ff', 1.6, 0.8))
  pad.rotation.x = -Math.PI / 2
  pad.position.set(0, 0.14, 50)
  root.add(pad)

  return g
}

function stairs(g, cx, w) {
  const { run, steps } = STAIR
  const h = TERRACE.height / steps
  const d = run / steps
  for (let i = 0; i < steps; i++) {
    const z = TERRACE.front + run - (i + 0.5) * d
    block(g, w, h * (i + 1), d, cx, 0, z, i % 2 ? C.stairWhite : C.stairBlue, { shadow: false })
  }
  // Side rails: white blocks with a yellow cap, stepping with the flight.
  for (const s of [-1, 1]) {
    for (let i = 0; i < steps; i += 2) {
      const z = TERRACE.front + run - (i + 1) * d
      block(g, 0.8, h * (i + 2) + 0.6, d * 2, cx + s * (w / 2 + 0.4), 0, z, C.white)
      block(g, 0.9, 0.2, d * 2, cx + s * (w / 2 + 0.4), h * (i + 2) + 0.6, z, C.yellow)
    }
  }
}

export function groundColliders() {
  const { minX, maxX, minZ, maxZ } = HUB.bounds
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  // Floor slab (top at y = 0), big enough to stand on outside the walls too.
  solidBox((maxX - minX) / 2 + 60, 1, (maxZ - minZ) / 2 + 60, cx, -1, cz)
  // Terrace block.
  solidBox((maxX - minX) / 2, TERRACE.height / 2, (TERRACE.front - TERRACE.back) / 2, cx, TERRACE.height / 2, (TERRACE.front + TERRACE.back) / 2)
  // Stairs as smooth ramps (the steps are taller than the character's autostep).
  const { run } = STAIR
  const ang = Math.atan2(TERRACE.height, run)
  const len = Math.hypot(TERRACE.height, run)
  for (const [x, w] of [[0, 16], [-58, 10], [58, 10]]) {
    addFixed(
      RAPIER.ColliderDesc.cuboid(w / 2, 0.2, len / 2),
      { x, y: TERRACE.height / 2 - 0.2 / Math.cos(ang), z: TERRACE.front + run / 2 },
      { x: Math.sin(ang / 2), y: 0, z: 0, w: Math.cos(ang / 2) },
    )
    // Rails keep the player on the flight.
    for (const s of [-1, 1]) solidBox(0.4, TERRACE.height / 2 + 0.6, run / 2, x + s * (w / 2 + 0.4), TERRACE.height / 2 + 0.6, TERRACE.front + run / 2)
  }
}

// The snowy land outside the walls (seen from the terrace): a plain white field.
export function buildOutside(root) {
  const plane = new Mesh(new PlaneGeometry(1400, 1400), brick('#eef4ff', { smooth: true, rough: 0.9 }))
  plane.rotation.x = -Math.PI / 2
  plane.position.y = -0.45
  plane.receiveShadow = true
  root.add(plane)
}
