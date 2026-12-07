import {
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  PlaneGeometry,
  PointLight,
  TorusGeometry,
} from 'three'
import { HUB } from '../config.js'
import { bake } from '../bake.js'
import { label, solidBox, solidPole } from '../propkit.js'
import { block, brick, cyl, smooth, voxelArt } from './bricks.js'
import { beamMaterial, lavaMaterial, ringMaterial } from '../fx/shaders.js'
import { burst, createEmitter } from '../fx/particles.js'
import { gunMesh } from './guns.js'
import { addSpot } from './interact.js'
import * as sfx from '../audio/sfx.js'
import { addLoop } from '../audio/ambience.js'
import { toast } from '../hud/hud.js'
import { tutorialReached } from '../state.js'
import { STEP } from '../tutorial.js'
import { openForge } from '../forge/index.js'

// The Forge, centre of the hub (faces south, toward spawn):
//  - stone furnace with an open mouth full of molten metal and a lava pool on top
//  - a big crucible hanging from a yellow timber A-frame crane on two chains,
//    tipping a thin molten stream into the pool
//  - anvil on a stump with a hammer that strikes every few seconds (sparks + clang)
//  - quench barrel (steam), ingot stacks, coal, a rack of guns
//  - embers, smoke, a flickering orange light, "Forge" sign with a bouncing arrow
// Next to it, the "Limited Drops" display with two rotating guns on pedestals.
const STONE = '#a7adbb'
const STONE_D = '#868c9c'
const WOOD = '#f2b53a'
const WOOD_D = '#cf8d24'
const STEEL = '#5b6272'

const LABEL_FORGE = { colors: ['#ffd23a'], color: '#ffd23a', outline: '#3a1a00' }

export function buildForge(scene, root) {
  const { x: FX, z: FZ } = HUB.forge
  const g = new Group() // static, baked with the hub
  g.position.set(FX, 0.14, FZ)
  root.add(g)
  const live = new Group() // animated
  live.position.copy(g.position)
  scene.add(live)

  // --- Furnace ---
  block(g, 10, 0.5, 9, 0, 0, 0, STONE_D)
  block(g, 9.2, 0.4, 8.2, 0, 0.5, 0, STONE)
  // Body as stacked courses, alternating shade, with the mouth cut out of the front.
  const W = 7.4
  const D = 6
  for (let i = 0; i < 5; i++) {
    const y = 0.9 + i * 0.7
    const c = i % 2 ? STONE : STONE_D
    const inset = i === 4 ? -0.3 : 0
    if (i < 3) {
      // Leave a 3.6 m wide mouth at the front (z+).
      block(g, W - inset, 0.7, D - 1.2, 0, y, -0.6, c)
      block(g, (W - 3.6) / 2, 0.7, 1.2, -(3.6 / 2 + (W - 3.6) / 4), y, D / 2 - 0.6, c)
      block(g, (W - 3.6) / 2, 0.7, 1.2, 3.6 / 2 + (W - 3.6) / 4, y, D / 2 - 0.6, c)
    } else block(g, W - inset, 0.7, D - inset, 0, y, 0, c)
  }
  // Mouth lintel (dark iron) and glowing interior.
  block(g, 4.2, 0.35, 0.5, 0, 2.95, D / 2 + 0.05, '#3b3f4c')
  block(g, 3.4, 1.9, 0.3, 0, 0.9, D / 2 - 1.3, brick('#ff6a10', { emissive: '#ff5a00', emissiveIntensity: 1.6, smooth: true }))
  const mouthLava = new Mesh(new PlaneGeometry(3.5, 1.4), lavaMaterial(2.6))
  mouthLava.rotation.x = -Math.PI / 2
  mouthLava.position.set(0, 1.05, D / 2 - 0.6)
  live.add(mouthLava)
  // Top rim and molten pool.
  block(g, W + 0.6, 0.45, D + 0.6, 0, 4.4, 0, STONE_D)
  for (const [w, d, x, z] of [[W + 0.6, 0.8, 0, -D / 2 - 0.1], [W + 0.6, 0.8, 0, D / 2 + 0.1], [0.8, D + 0.6, -W / 2 - 0.1, 0], [0.8, D + 0.6, W / 2 + 0.1, 0]]) {
    block(g, w, 0.5, d, x, 4.85, z, STONE)
  }
  const pool = new Mesh(new PlaneGeometry(W - 1, D - 1), lavaMaterial(2.2))
  pool.rotation.x = -Math.PI / 2
  pool.position.set(0, 4.95, 0)
  live.add(pool)
  // Bellows on the left side.
  block(g, 1.4, 0.25, 2.2, -W / 2 - 1.1, 1.0, 0.6, '#6b3a1f')
  block(g, 1.2, 0.7, 2.0, -W / 2 - 1.1, 1.25, 0.6, '#a5562b')
  block(g, 1.4, 0.25, 2.2, -W / 2 - 1.1, 1.95, 0.6, '#6b3a1f')
  block(g, 0.3, 0.3, 1.4, -W / 2 - 0.3, 1.4, 0.6, STEEL)

  // --- Crane (A-frames + beam) ---
  const legH = 13.5
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = block(g, 0.9, legH, 0.9, sx * 6.2, 0, sz * 2.6, sz > 0 ? WOOD : WOOD_D)
      leg.rotation.x = -sz * 0.19
      leg.position.y = legH / 2 - 0.2
      leg.position.z = sz * 1.3
    }
    block(g, 0.7, 0.6, 5.2, sx * 6.2, 4.2, 0, WOOD_D) // cross brace
    block(g, 1.1, 1.1, 1.1, sx * 6.2, legH - 0.6, 0, WOOD)
  }
  block(g, 14.4, 1.0, 1.1, 0, legH - 0.5, 0, WOOD)
  block(g, 14.8, 0.3, 1.3, 0, legH + 0.5, 0, WOOD_D)
  solidBox(0.6, 5, 2.6, FX - 6.2, 5, FZ)
  solidBox(0.6, 5, 2.6, FX + 6.2, 5, FZ)

  // --- Crucible (sways gently), chains, molten stream ---
  const crucible = new Group()
  crucible.position.set(0, legH - 0.5, 0)
  live.add(crucible)
  const cb = new Group()
  cb.position.y = -6.4
  crucible.add(cb)
  // Hollow basin: four walls + floor, banded.
  block(cb, 5.4, 0.5, 4.4, 0, -1.6, 0, '#8f95a3')
  for (const [w, d, x, z] of [[5.4, 0.6, 0, -1.9], [5.4, 0.6, 0, 1.9], [0.6, 4.4, -2.4, 0], [0.6, 4.4, 2.4, 0]]) {
    block(cb, w, 3.0, d, x, -1.4, z, '#a3a9b6')
    block(cb, w + 0.12, 0.4, d + 0.12, x, -0.2, z, '#7d8392')
    block(cb, w + 0.12, 0.4, d + 0.12, x, 1.0, z, '#7d8392')
  }
  const inner = new Mesh(new PlaneGeometry(4.2, 3.2), lavaMaterial(1.8))
  inner.rotation.x = -Math.PI / 2
  inner.position.y = 1.2
  cb.add(inner)
  // Spout lip on the front and the stream falling into the pool.
  block(cb, 1.0, 0.4, 0.9, 0, 1.4, 2.2, '#7d8392')
  const stream = new Mesh(new CylinderGeometry(0.16, 0.24, 1, 10, 1, true), lavaMaterial(3))
  const streamTop = 1.5
  const streamBottom = 4.95 - (legH - 0.5 - 6.4) // the pool, in crucible space
  stream.scale.y = streamTop - streamBottom
  stream.position.set(0, (streamTop + streamBottom) / 2, 2.3)
  cb.add(stream)
  const linkGeo = new TorusGeometry(0.22, 0.07, 6, 12)
  const chainMat = smooth('#4b5160', { metal: 0.7, rough: 0.35 })
  const chain = new Group()
  for (const sx of [-1.8, 1.8]) {
    for (let i = 0; i < 9; i++) {
      const link = new Mesh(linkGeo, chainMat)
      link.position.set(sx, -i * 0.5 - 0.3, 0)
      link.rotation.y = i % 2 ? Math.PI / 2 : 0
      chain.add(link)
    }
  }
  crucible.add(bake(chain, true)) // 18 links -> one draw call

  // --- Anvil + hammer ---
  const ax = 6.4
  const az = 3.6
  cyl(g, 0.85, 1.0, ax, 0.5, az, '#8a5a2b', 14)
  cyl(g, 0.9, 0.12, ax, 1.45, az, '#6b4120', 14)
  const anvilMat = smooth(STEEL, { metal: 0.75, rough: 0.32 })
  block(g, 1.3, 0.35, 0.9, ax, 1.55, az, anvilMat)
  block(g, 0.7, 0.55, 0.55, ax, 1.9, az, anvilMat)
  block(g, 1.9, 0.45, 0.85, ax, 2.45, az, anvilMat)
  const horn = new Mesh(new ConeGeometry(0.32, 1.0, 10), anvilMat)
  horn.rotation.z = Math.PI / 2
  horn.position.set(ax - 1.4, 2.68, az)
  horn.castShadow = true
  g.add(horn)
  // A glowing bar on the anvil (being hammered).
  block(g, 0.9, 0.12, 0.18, ax + 0.1, 2.9, az, brick('#ff8a1a', { emissive: '#ff6a00', emissiveIntensity: 2.2, smooth: true }))
  const hammer = new Group()
  hammer.position.set(ax + 1.6, 3.0, az)
  live.add(hammer)
  const handle = new Mesh(new CylinderGeometry(0.07, 0.07, 1.5, 8), smooth('#8a5a2b'))
  handle.rotation.z = Math.PI / 2
  handle.position.x = -0.75
  hammer.add(handle)
  const head = new Mesh(new CylinderGeometry(0.2, 0.2, 0.6, 10), anvilMat)
  head.position.x = -1.45
  head.castShadow = true
  hammer.add(head)
  solidPole(1.0, 3, FX + ax, FZ + az)

  // --- Quench barrel ---
  const bx = -6.8
  const bz = 3.4
  const barrel = cyl(g, 1.2, 2.0, bx, 0, bz, '#c98d4b', 18, 1.35)
  barrel.position.y = 1.0
  for (const y of [0.35, 1.6]) {
    const band = new Mesh(new TorusGeometry(1.27 + y * 0.05, 0.07, 6, 24), smooth('#4b5160', { metal: 0.6, rough: 0.4 }))
    band.rotation.x = Math.PI / 2
    band.position.set(bx, y, bz)
    g.add(band)
  }
  const water = new Mesh(new CircleGeometry(1.2, 24), smooth('#3fb7ff', { rough: 0.05, metal: 0.1 }))
  water.rotation.x = -Math.PI / 2
  water.position.set(bx, 1.85, bz)
  g.add(water)
  solidPole(1.4, 2, FX + bx, FZ + bz)

  // --- Ingots, coal and a gun rack ---
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3 - i; j++) {
      block(g, 0.9, 0.3, 0.45, -5.6 + j * 0.95 + i * 0.47, 0.5 + i * 0.3, -3.6, i % 2 ? '#ffcf3a' : '#c9ced8')
    }
  }
  for (let i = 0; i < 9; i++) block(g, 0.5, 0.4, 0.5, 4.6 + (i % 3) * 0.55, 0.5 + Math.floor(i / 3) * 0.3, -3.8 + ((i * 7) % 3) * 0.2, '#2a2a33')
  block(g, 0.3, 2.2, 0.3, -9.6, 0, -1.6, '#8a5a2b')
  block(g, 0.3, 2.2, 0.3, -9.6, 0, 1.6, '#8a5a2b')
  block(g, 0.4, 0.25, 3.6, -9.6, 1.9, 0, '#a5662b')
  block(g, 0.4, 0.25, 3.6, -9.6, 0.6, 0, '#a5662b')
  for (const [k, z] of [['candy', -1.0], ['aurora', 0], ['magma', 1.0]]) {
    const gun = gunMesh(k, 1.6)
    gun.rotation.set(0, Math.PI / 2, Math.PI / 2)
    gun.position.set(-9.35, 1.2, z)
    g.add(gun)
  }

  // --- Sign + bouncing arrow ---
  const sign = label('Forge', 2.6, LABEL_FORGE)
  sign.position.set(0, 4.6, D / 2 + 1.6)
  live.add(sign)
  const arrow = voxelArt(
    ['.yyyy.', '.yyyy.', '.yyyy.', 'yyyyyy', '.yyyy.', '..yy..'],
    { y: '#ffd21f' },
    0.22,
    2,
    '#ffb000',
  )
  arrow.position.set(0, 2.9, D / 2 + 1.6)
  live.add(arrow)

  // --- Light + particles ---
  const light = new PointLight('#ff7a1a', 30, 22, 1.6)
  light.position.set(0, 3.2, D / 2 + 1.2)
  live.add(light)
  createEmitter(scene, {
    boxes: [{ x: FX, y: 5.3, z: FZ, sx: 2.8, sy: 0.1, sz: 2.2 }],
    count: 140, life: 2.6, velocity: [0, 2.4, 0], spread: [0.7, 0.9, 0.7], gravity: -0.2,
    size: 0.2, grow: 0.4, color: ['#ffb02e', '#ff7a1a', '#ffe08a'], intensity: 3, twinkle: 9, seed: 11,
  })
  createEmitter(scene, {
    boxes: [{ x: FX, y: 6, z: FZ, sx: 1.6, sy: 0.2, sz: 1.2 }],
    count: 36, life: 5, velocity: [0.3, 1.6, -0.2], spread: [0.3, 0.3, 0.3],
    size: 2.6, grow: 2.6, color: ['#9aa0ac', '#b6bbc6'], opacity: 0.32, additive: false, sprite: 'puff', seed: 12, maxPx: 4000,
  })
  createEmitter(scene, { // heat haze glow in the mouth
    boxes: [{ x: FX, y: 1.5, z: FZ + D / 2 + 0.2, sx: 1.5, sy: 0.4, sz: 0.2 }],
    count: 40, life: 0.8, velocity: [0, 1.4, 0.6], spread: [0.4, 0.4, 0.3],
    size: 0.35, grow: 0.3, color: ['#ffcf6a', '#ff8a1a'], intensity: 2.6, seed: 13,
  })
  const steam = { x: FX + bx, y: 2.2, z: FZ + bz }

  // --- Sound: the furnace roar loops by distance; hammer + pours are one-shots ---
  addLoop('fire', { x: FX, y: 2, z: FZ + 2, level: 1 })

  // --- Interaction ---
  addSpot({
    x: FX, z: FZ + D / 2 + 3.2, radius: 6.5, height: 3.2, text: 'Open',
    action: () => {
      sfx.forgeWhoosh()
      for (let i = 0; i < 3; i++) burst(FX, 2, FZ + D / 2 + 0.5, { count: 40, speed: 9, dir: [0, 0.6, 1], spread: 0.5, life: 1.0, gravity: 9, size: 0.3, color: ['#ffd86a', '#ff8a1a', '#ffffff'], intensity: 3 })
      tutorialReached(STEP.forge + 1) // the tutorial's last step
      openForge()
    },
  })

  // --- Limited Drops ---
  const lim = new Group()
  lim.position.set(FX + 11.5, 0.14, FZ + 2.5)
  root.add(lim)
  block(lim, 10.4, 0.25, 5.4, 0, 0, 0, '#ffd21f')
  block(lim, 9.6, 0.4, 4.6, 0, 0, 0, '#272c6e')
  const limitedLive = []
  HUB.limited.forEach((d, i) => {
    const px = (i - 0.5) * 4.6
    cyl(lim, 1.45, 0.45, px, 0.4, 0, '#5a3fd6', 24)
    cyl(lim, 1.2, 0.12, px, 0.85, 0, '#ffcf3a', 24)
    cyl(lim, 1.05, 0.08, px, 0.9, 0, '#3a2a9a', 24)
    const gun = gunMesh(d.gun, 2.6)
    gun.position.set(FX + 11.5 + px, 2.6, FZ + 2.5)
    gun.rotation.z = Math.PI / 2.2
    scene.add(gun)
    limitedLive.push(gun)
    const t = label(`Ends in 7d 10h\n${d.name}\n${d.left} left\n${d.unlock}`, 2.6, { colors: ['#ffd23a', i ? '#ff6ad5' : '#c07bff', '#ffffff', '#e8e8f0'], font: '700 64px Fredoka, sans-serif' })
    t.position.set(FX + 11.5 + px, 6.4, FZ + 2.5)
    scene.add(t)
    const beam = new Mesh(new CylinderGeometry(1.1, 1.1, 6, 20, 1, true), beamMaterial(i ? '#ffd86a' : '#c79bff', 1.4, 0.4))
    beam.position.set(FX + 11.5 + px, 3.7, FZ + 2.5)
    scene.add(beam)
    createEmitter(scene, {
      boxes: [{ x: FX + 11.5 + px, y: 1.6, z: FZ + 2.5, sx: 1.0, sy: 0.2, sz: 1.0 }],
      count: 24, life: 2.2, velocity: [0, 1.2, 0], spread: [0.3, 0.4, 0.3],
      size: 0.28, color: i ? '#ffe680' : '#d6b3ff', intensity: 2.4, twinkle: 7, sprite: 'sparkle', seed: 40 + i,
    })
  })
  const limTitle = label('Limited Drops', 2.2, { color: '#ffb12e', outline: '#4a1d00' })
  limTitle.position.set(FX + 11.5, 8.8, FZ + 2.5)
  scene.add(limTitle)
  solidBox(5.2, 0.6, 2.7, FX + 11.5, 0.6, FZ + 2.5)

  // Interaction ring in front of the forge.
  const ring = new Mesh(new CircleGeometry(1.6, 32), ringMaterial('#ffd21f', 1.6, 1))
  ring.rotation.x = -Math.PI / 2
  ring.position.set(FX, 0.3, FZ + D / 2 + 3.2)
  scene.add(ring)

  // --- Animation ---
  let period = 2.4
  let strikeT = 0.8
  let steamT = 3
  let flicker = 0
  return (dt, t) => {
    // Crucible sway and pour.
    crucible.rotation.z = Math.sin(t * 0.6) * 0.025
    crucible.rotation.x = Math.sin(t * 0.43) * 0.02
    stream.scale.x = stream.scale.z = 0.85 + Math.sin(t * 13) * 0.15
    // Arrow bob + spin.
    arrow.position.y = 2.9 + Math.abs(Math.sin(t * 3)) * 0.6
    arrow.rotation.y = t * 1.5
    // Fire light flicker.
    flicker += dt
    if (flicker > 0.05) {
      flicker = 0
      light.intensity = 26 + Math.random() * 14
    }
    // Hammer: lift slowly, slam down, sparks + clang on impact.
    strikeT -= dt
    const up = strikeT > 0.15 ? Math.min(1, (period - strikeT) / 0.7) : Math.max(0, strikeT / 0.15)
    hammer.rotation.z = -1.1 * up
    if (strikeT <= 0) {
      period = 2.2 + Math.random() * 0.8
      strikeT = period
      hammer.rotation.z = 0
      const hx = FX + ax
      burst(hx + 0.1, 3.1, FZ + az, { count: 26, speed: 6, up: 3, spread: 0.9, life: 0.7, gravity: 14, drag: 1, size: 0.18, color: ['#ffd86a', '#ff9a2a', '#ffffff'], intensity: 3.5 })
      sfx.anvilClang(hx, FZ + az)
    }
    // Quench steam every few seconds.
    steamT -= dt
    if (steamT <= 0) {
      steamT = 4 + Math.random() * 4
      burst(steam.x, steam.y, steam.z, { count: 10, speed: 1.2, up: 2.5, dir: [0, 1, 0], spread: 0.6, life: 1.8, gravity: -1.5, drag: 0.8, size: 1.0, color: '#e8eef8', intensity: 0.7, sprite: 'puff' })
      sfx.steamHiss(steam.x, steam.z)
    }
    for (let i = 0; i < limitedLive.length; i++) {
      const gun = limitedLive[i]
      gun.rotation.y = t * 0.8 + i * 1.6
      gun.position.y = 2.7 + Math.sin(t * 1.6 + i) * 0.18
    }
  }
}
