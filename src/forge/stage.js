import {
  BackSide,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { FORGE } from '../config.js'
import { block, brick, cyl, smooth } from '../hub/bricks.js'
import { beamMaterial, lavaMaterial, ringMaterial } from '../fx/shaders.js'
import { createEmitter } from '../fx/particles.js'

// The forging set: a dark studded void (the hub is ~4 km away, past the camera's far plane)
// with the furnace, a crucible hanging from a timber A-frame, a mould tray, an anvil with a
// big hammer, a quench barrel and a reveal spot. Built once at install and kept hidden-in-plain
// -sight far away; forge/index.js drives every moving part. Positions here are local to `root`
// (FORGE.stage); `world(x, y, z)` converts.
const STONE = '#8a84a6'
const STONE_D = '#6d6890'
const BAND = '#e9e6f2'
const WOOD = '#f5a53a'
const WOOD_D = '#e0802a'
const NAVY = '#252c52'

export const SPOT = {
  crucible: { x: 0, y: 4.5, z: 0.6 }, // inside the crucible
  pivot: { x: 0, y: 5.6, z: 1.9 }, // crucible's front-top edge (it tips around this)
  mould: { x: 0, y: 0.95, z: 2.7 },
  anvil: { x: 4.4, y: 1.95, z: 3.4 },
  barrel: { x: -4.4, y: 1.9, z: 3.2 },
  reveal: { x: 0, y: 2.9, z: 7.2 },
}

export function buildStage(scene) {
  const S = FORGE.stage
  const root = new Group()
  root.position.set(S.x, 0, S.z)
  root.visible = false
  scene.add(root)
  const world = (x, y, z) => ({ x: S.x + x, y, z: S.z + z })

  // --- Void: gradient dome + studded navy floor ---
  const dome = new SphereGeometry(46, 32, 16)
  const cols = []
  const pos = dome.attributes.position
  const c = new Color()
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getY(i) / 46
    c.set(k < 0 ? '#0b1026' : '#10173a').lerp(new Color('#020308'), Math.max(0, k) ** 0.6)
    cols.push(c.r, c.g, c.b)
  }
  dome.setAttribute('color', new Float32BufferAttribute(cols, 3))
  root.add(new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false })))
  block(root, 92, 0.4, 92, 0, -0.4, 0, brick('#1f2850', { rough: 0.7 }), { shadow: false })

  // --- Furnace ---
  const furnace = new Group()
  furnace.position.set(0, 0, -1.4)
  root.add(furnace)
  block(furnace, 5.4, 0.4, 4, 0, 0, 0, NAVY)
  for (let i = 0; i < 3; i++) block(furnace, 4.8 - i * 0.1, 0.66, 3.4, 0, 0.4 + i * 0.66, 0, i % 2 ? STONE : STONE_D)
  block(furnace, 5.0, 0.3, 3.6, 0, 2.38, 0, BAND)
  // Glowing grate along the top front (under the crucible).
  const grate = block(furnace, 3.6, 0.22, 0.5, 0, 2.5, 1.2, brick('#ff6a10', { emissive: '#ff5a00', emissiveIntensity: 2.6, smooth: true }), { shadow: false })
  block(furnace, 3.2, 1.0, 0.25, 0, 0.8, 1.62, brick('#ff8a1a', { emissive: '#ff6a00', emissiveIntensity: 2.2, smooth: true }), { shadow: false })
  for (const sx of [-1, 1]) block(furnace, 0.5, 0.5, 0.5, sx * 2.5, 2.5, 1.6, BAND)

  // --- A-frame crane ---
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = block(root, 0.7, 9.4, 0.7, sx * 3.9, 0, sz * 1.5, sz > 0 ? WOOD : WOOD_D)
      leg.rotation.x = -sz * 0.16
      leg.position.y = 4.5
      leg.position.z = 0.4 + sz * 0.8
    }
    block(root, 0.5, 0.5, 3.4, sx * 3.9, 3.2, 0.4, WOOD_D)
    block(root, 1.0, 0.5, 1.0, sx * 3.9, 0, 0.4 + 1.5, BAND)
    block(root, 1.0, 0.5, 1.0, sx * 3.9, 0, 0.4 - 1.5, BAND)
  }
  block(root, 8.6, 0.8, 0.9, 0, 9.0, 0.4, WOOD)

  // --- Crucible (tips around its front-top edge) ---
  const tip = new Group()
  tip.position.set(SPOT.pivot.x, SPOT.pivot.y, SPOT.pivot.z)
  root.add(tip)
  const cb = new Group()
  cb.position.set(0, -1.1, -1.3) // body centre relative to the pivot
  tip.add(cb)
  block(cb, 3.0, 0.4, 2.8, 0, -1.1, 0, STONE_D)
  for (const [w, d, x, z] of [[3.0, 0.4, 0, -1.2], [3.0, 0.4, 0, 1.2], [0.4, 2.8, -1.3, 0], [0.4, 2.8, 1.3, 0]]) {
    block(cb, w, 1.9, d, x, -0.75, z, STONE)
    block(cb, w + 0.1, 0.32, d + 0.1, x, -0.25, z, BAND)
    block(cb, w + 0.1, 0.24, d + 0.1, x, 0.9, z, BAND)
  }
  // Molten fill inside (rises while melting).
  const fill = new Mesh(new PlaneGeometry(2.2, 2.0), lavaMaterial(2.4))
  fill.rotation.x = -Math.PI / 2
  fill.position.y = -0.8
  fill.visible = false
  cb.add(fill)
  // Spout lip on the pivot edge.
  block(cb, 0.8, 0.25, 0.5, 0, 0.95, 1.45, BAND)
  // Chains up to the beam (they ride with the crucible).
  const chainMat = smooth('#e8e6f0', { metal: 0.4, rough: 0.4 })
  const link = new TorusGeometry(0.16, 0.05, 6, 10)
  for (const sx of [-1.35, 1.35]) {
    for (let i = 0; i < 7; i++) {
      const l = new Mesh(link, chainMat)
      l.position.set(sx, 1.4 + i * 0.36, 0)
      l.rotation.y = i % 2 ? Math.PI / 2 : 0
      cb.add(l)
    }
    cyl(cb, 0.22, 0.4, sx * 1.15, 0.6, 0, '#5e5a7a', 10).rotation.z = Math.PI / 2
  }
  // Ores dropped in during selection.
  const ores = new Group()
  ores.position.set(0, -0.85, 0)
  cb.add(ores)

  // Pour stream (from the pivot edge down into the mould).
  const stream = new Mesh(new CylinderGeometry(0.13, 0.2, 1, 10, 1, true), lavaMaterial(3.2))
  stream.visible = false
  root.add(stream)

  // --- Mould tray ---
  const mould = new Group()
  mould.position.set(SPOT.mould.x, 0, SPOT.mould.z)
  root.add(mould)
  for (const sx of [-1, 1]) block(mould, 0.5, 0.35, 1.9, sx * 1.0, 0, 0, BAND)
  block(mould, 3.0, 0.25, 1.8, 0, 0.35, 0, NAVY)
  for (const [w, d, x, z] of [[3.0, 0.25, 0, -0.78], [3.0, 0.25, 0, 0.78], [0.25, 1.8, -1.38, 0], [0.25, 1.8, 1.38, 0]]) block(mould, w, 0.45, d, x, 0.6, z, '#2f3766')
  for (const [x, z] of [[-1.5, -0.9], [1.5, -0.9], [-1.5, 0.9], [1.5, 0.9]]) block(mould, 0.35, 0.25, 0.35, x, 1.0, z, BAND)
  const mouldFill = new Mesh(new PlaneGeometry(2.5, 1.3), lavaMaterial(2.6))
  mouldFill.rotation.x = -Math.PI / 2
  mouldFill.position.y = 0.62
  mouldFill.visible = false
  mould.add(mouldFill)

  // --- Anvil + hammer ---
  const A = SPOT.anvil
  const anvil = new Group()
  anvil.position.set(A.x, 0, A.z)
  root.add(anvil)
  const anvilMat = brick('#cfe0ff')
  const anvilD = brick('#9fb6e8')
  block(anvil, 2.2, 0.35, 1.4, 0, 0, 0, anvilD)
  block(anvil, 1.7, 0.35, 1.1, 0, 0.35, 0, anvilMat)
  block(anvil, 0.9, 0.6, 0.7, 0, 0.7, 0, anvilD)
  block(anvil, 2.6, 0.55, 1.0, 0.1, 1.3, 0, anvilMat)
  const horn = new Mesh(new CylinderGeometry(0.05, 0.42, 1.2, 10), anvilMat)
  horn.rotation.z = Math.PI / 2
  horn.position.set(-1.75, 1.6, 0)
  horn.castShadow = true
  anvil.add(horn)
  // Hot ingot (the blank the hammer shapes).
  const hotMat = new MeshStandardMaterial({ color: '#ff9a3a', emissive: '#ff5a00', emissiveIntensity: 2.4, roughness: 0.5 })
  const ingot = new Mesh(new SphereGeometry(1, 8, 6).scale(0.55, 0.18, 0.3), hotMat)
  ingot.visible = false
  root.add(ingot)
  const hammer = new Group()
  hammer.position.set(A.x + 2.2, A.y + 0.55, A.z)
  root.add(hammer)
  const handle = new Mesh(new CylinderGeometry(0.08, 0.1, 2.3, 8), smooth('#9a5a2b'))
  handle.rotation.z = Math.PI / 2
  handle.position.x = -1.15
  hammer.add(handle)
  const head = new Mesh(new CylinderGeometry(0.34, 0.34, 0.95, 12), smooth('#5b6272', { metal: 0.7, rough: 0.3 }))
  head.position.x = -2.2
  head.castShadow = true
  hammer.add(head)
  const headBand = new Mesh(new CylinderGeometry(0.36, 0.36, 0.16, 12), smooth(BAND))
  headBand.position.x = -2.2
  hammer.add(headBand)

  // --- Quench barrel ---
  const B = SPOT.barrel
  const barrel = new Group()
  barrel.position.set(B.x, 0, B.z)
  root.add(barrel)
  cyl(barrel, 1.15, 1.9, 0, 0, 0, '#f2a23a', 16, 1.3)
  for (const y of [0.3, 1.45]) {
    const band = new Mesh(new TorusGeometry(1.2 + y * 0.06, 0.08, 6, 20), smooth('#4b5a8f'))
    band.rotation.x = Math.PI / 2
    band.position.y = y
    barrel.add(band)
  }
  const water = new Mesh(new CircleGeometry(1.15, 24), smooth('#2fd0ff', { rough: 0.05, emissive: '#0a7fb0', emissiveIntensity: 0.6 }))
  water.rotation.x = -Math.PI / 2
  water.position.y = 1.86
  barrel.add(water)

  // --- Reveal spot ---
  const R = SPOT.reveal
  const ringMat = ringMaterial('#ffffff', 2.2, 1.4)
  const ring = new Mesh(new CircleGeometry(1.9, 40), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.set(R.x, 0.06, R.z)
  ring.visible = false
  root.add(ring)
  const beamMat = beamMaterial('#ffffff', 1.6, 0.5)
  const beam = new Mesh(new CylinderGeometry(1.5, 1.7, 9, 24, 1, true), beamMat)
  beam.position.set(R.x, 4.5, R.z)
  beam.visible = false
  root.add(beam)
  cyl(root, 1.4, 0.3, R.x, 0, R.z, NAVY, 24)
  cyl(root, 1.1, 0.1, R.x, 0.3, R.z, BAND, 24)

  // --- Light + looping particles (always on while the set shows) ---
  const light = new PointLight('#ff7a1a', 0, 18, 1.5)
  root.add(light)
  const w = (x, y, z) => ({ x: S.x + x, y, z: S.z + z })
  const fire = createEmitter(scene, {
    boxes: [{ ...w(0, 2.7, 0.4), sx: 1.5, sy: 0.1, sz: 0.5 }],
    count: 90, life: 0.9, velocity: [0, 2.6, 0.2], spread: [0.4, 0.6, 0.3], gravity: -0.5,
    size: 0.55, grow: -0.4, color: ['#ffcf4a', '#ff8a1a', '#ff5a10'], intensity: 3, seed: 81,
  })
  const embers = createEmitter(scene, {
    boxes: [{ ...w(0, 2.8, 0.3), sx: 2.0, sy: 0.2, sz: 1.0 }],
    count: 60, life: 2.6, velocity: [0, 1.8, 0.3], spread: [0.6, 0.6, 0.5], gravity: -0.1,
    size: 0.12, color: ['#ffd86a', '#ff9a2a'], intensity: 3.2, twinkle: 9, sprite: 'sparkle', seed: 82,
  })
  const dust = createEmitter(scene, {
    boxes: [{ ...w(0, 4, 3), sx: 12, sy: 4, sz: 8 }],
    count: 60, life: 6, velocity: [0.1, 0.25, 0], spread: [0.2, 0.2, 0.2], sway: 0.4,
    size: 0.08, color: ['#9fb4ff', '#ffffff'], intensity: 1.4, twinkle: 4, sprite: 'sparkle', seed: 83,
  })
  const emitters = [fire, embers, dust]
  for (const e of emitters) e.visible = false

  function show(on) {
    root.visible = on
    for (const e of emitters) e.visible = on
    light.intensity = on ? 30 : 0
  }

  // A chunk of ore (dropped into the crucible during selection).
  const oreGeo = new DodecahedronGeometry(0.46, 0)
  function oreChunk(color) {
    const m = new Mesh(oreGeo, new MeshStandardMaterial({ color, roughness: 0.55, flatShading: true, emissive: '#ff5a00', emissiveIntensity: 0 }))
    m.castShadow = true
    return m
  }

  return { root, world, show, tip, fill, ores, oreChunk, stream, mouldFill, ingot, hotMat, hammer, water, ring, ringMat, beam, beamMat, light, grate }
}
