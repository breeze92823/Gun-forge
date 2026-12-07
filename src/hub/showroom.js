import { CanvasTexture, CircleGeometry, CylinderGeometry, Group, Mesh, PlaneGeometry, SRGBColorSpace, TorusGeometry } from 'three'
import { HUB } from '../config.js'
import { label, solidBox, solidPole } from '../propkit.js'
import { block, brick, coloredParts, cyl } from './bricks.js'
import { beamMaterial, ringMaterial } from '../fx/shaders.js'
import { burst, createEmitter } from '../fx/particles.js'
import { gunMesh } from './guns.js'
import { addSpot } from './interact.js'
import { formatNum, GUNS, ownsGun, toast } from '../hud/hud.js'
import { set, spend, state } from '../state.js'
import * as sfx from '../audio/sfx.js'
import { BoxGeometry, ConeGeometry, SphereGeometry } from 'three'

// The weapon showroom along the east road to the DUNGEON gate: glowing pedestals
// with slowly turning guns (name, perk, Cash price), two big armoured statues, the
// FREE gun on a brick plinth, teleport pads and the merchant board over the gate.
// Everything is bought with Cash.
const PEDESTALS = [
  [24, -11], [36, -11], [48, -11], [30, 9], [44, 9],
]

export function buildShowroom(scene, root, equip) {
  const spinning = []
  HUB.showroom.forEach((item, i) => {
    const [x, z] = PEDESTALS[i]
    const glowCol = ['#ff4f5a', '#ff9a2a', '#5ff4ff', '#7fe8ff', '#c07bff'][i]
    cyl(root, 2.0, 0.35, x, 0, z, '#1d2140', 28)
    cyl(root, 1.75, 0.5, x, 0.35, z, '#272c55', 28)
    const band = new Mesh(new TorusGeometry(1.78, 0.07, 6, 40), brick(glowCol, { smooth: true, emissive: glowCol, emissiveIntensity: 2.2 }))
    band.rotation.x = Math.PI / 2
    band.position.set(x, 0.86, z)
    scene.add(band)
    const disc = new Mesh(new CircleGeometry(1.5, 32), ringMaterial(glowCol, 1.6, 0.7))
    disc.rotation.x = -Math.PI / 2
    disc.position.set(x, 0.88, z)
    scene.add(disc)
    const beam = new Mesh(new CylinderGeometry(1.3, 1.5, 5, 20, 1, true), beamMaterial(glowCol, 1.2, 0.3))
    beam.position.set(x, 3.4, z)
    scene.add(beam)
    const gun = gunMesh(item.gun, 2.8)
    gun.position.set(x, 2.6, z)
    scene.add(gun)
    spinning.push({ gun, i })
    createEmitter(scene, {
      boxes: [{ x, y: 2.4, z, sx: 1.2, sy: 1.2, sz: 1.2 }],
      count: 22, life: 2, velocity: [0, 0.6, 0], spread: [0.4, 0.4, 0.4], size: 0.3,
      color: [glowCol, '#ffffff'], intensity: 2.2, twinkle: 9, sprite: item.gun === 'candy' || item.gun === 'ice' ? 'flake' : 'sparkle', seed: 90 + i,
    })
    const t = label(`${item.name}\n${item.perk}\n${formatNum(item.price)} Cash\n${item.note}`, 3.1, {
      colors: [glowCol, '#9fd8ff', '#9cff3a', '#ffe680'],
      font: '700 64px Fredoka, sans-serif',
    })
    t.position.set(x, 6.6, z)
    scene.add(t)
    solidPole(2.0, 1.2, x, z)
    addSpot({
      x, z: z + (z < 0 ? 3 : -3), radius: 3.2, height: 3,
      text: () => (state.equipped === item.gun ? 'Equipped' : ownsGun(item.gun) ? 'Equip' : `Buy: ${formatNum(item.price)} Cash`),
      action: () => {
        if (state.equipped === item.gun) return
        if (!ownsGun(item.gun)) {
          if (!spend(item.price)) {
            sfx.denied()
            toast(`Need ${formatNum(item.price - state.cash)} more Cash`, 'bad')
            return
          }
          set('owned', { ...state.owned, [item.gun]: true })
          sfx.purchase()
          toast(`Bought ${item.name}! ${item.perk}`, 'good')
          burst(x, 2.6, z, { count: 50, speed: 7, up: 3, life: 1.1, gravity: 10, size: 0.35, color: [glowCol, '#ffffff', '#ffd21f'], intensity: 2.5 })
        }
        equip(item.gun)
      },
    })
  })

  // --- FREE gun plinth ---
  const fx = 15
  const fz = 11
  block(root, 3.6, 0.5, 3.6, fx, 0, fz, '#dfe6f5')
  block(root, 3.0, 1.6, 3.0, fx, 0.5, fz, '#eef3ff')
  block(root, 3.1, 0.25, 3.1, fx, 1.3, fz, '#ffd21f')
  block(root, 3.4, 0.3, 3.4, fx, 2.1, fz, '#dfe6f5')
  const freeGun = gunMesh(HUB.freeGun.gun, 3.2)
  freeGun.position.set(fx, 3.6, fz)
  scene.add(freeGun)
  spinning.push({ gun: freeGun, i: 9 })
  const freeRing = new Mesh(new CircleGeometry(2.4, 32), ringMaterial('#9cff3a', 1.6, 1))
  freeRing.rotation.x = -Math.PI / 2
  freeRing.position.set(fx, 2.45, fz)
  scene.add(freeRing)
  createEmitter(scene, {
    boxes: [{ x: fx, y: 3.4, z: fz, sx: 1.4, sy: 0.8, sz: 1.4 }],
    count: 26, life: 1.8, velocity: [0, 1.1, 0], spread: [0.4, 0.4, 0.4], size: 0.3,
    color: ['#9cff3a', '#ffffff', '#ffe680'], intensity: 2.4, twinkle: 9, sprite: 'sparkle', seed: 99,
  })
  const freeLbl = label(`FREE!\n${HUB.freeGun.name}`, 2.6, { colors: ['#c6ff3a', '#ffffff'], font: '700 80px Fredoka, sans-serif' })
  freeLbl.position.set(fx, 6.3, fz)
  scene.add(freeLbl)
  solidBox(1.8, 1.2, 1.8, fx, 1.2, fz)
  addSpot({
    x: fx - 3.2, z: fz, radius: 3.2, height: 3,
    text: () => (state.freeGun ? (state.equipped === HUB.freeGun.gun ? 'Equipped' : 'Equip') : 'Claim FREE'),
    action: () => {
      if (!state.freeGun) {
        set('freeGun', true)
        sfx.claim()
        toast(`You got the ${HUB.freeGun.name}! +50% Damage`, 'good', 3.2)
        burst(fx, 3.6, fz, { count: 80, speed: 9, up: 4, life: 1.4, gravity: 10, size: 0.4, color: ['#9cff3a', '#ffd21f', '#ff4f7a', '#ffffff'], intensity: 2.6 })
      }
      if (state.equipped !== HUB.freeGun.gun) equip(HUB.freeGun.gun)
    },
  })

  // --- Statues ---
  statue(scene, root, 60, 14, 'frostflame')
  statue(scene, root, 60, -18, 'nightwing')
  const st1 = label('Frostflame Titan\nSTRONGEST!\nSOLD OUT', 3.4, { colors: ['#ffb02e', '#ffe680', '#ffffff'] })
  st1.position.set(60, 13.4, 14)
  scene.add(st1)
  const st2 = label('Nightwing Knight\nLIMITED!\n22/500 LEFT', 3.4, { colors: ['#c07bff', '#ffe680', '#ff9ae0'] })
  st2.position.set(60, 13.4, -18)
  scene.add(st2)

  // --- Teleport pads along the road ---
  for (const [x, z] of [[20, 4.5], [33, -8], [52, 5], [41, -8.5]]) {
    const pad = new Mesh(new CircleGeometry(1.2, 28), ringMaterial(['#5ff4ff', '#ff9a2a', '#5ff4ff', '#7bffb0'][Math.abs(x) % 4], 1.8, 1.4))
    pad.rotation.x = -Math.PI / 2
    pad.position.set(x, 0.18, z)
    scene.add(pad)
    cyl(root, 1.35, 0.14, x, 0.0, z, '#1d2140', 24)
  }

  // --- Merchant board over the gate (live timer) ---
  const board = merchantBoard()
  board.mesh.position.set(HUB.bounds.maxX - 6.3, 20.5, -2)
  board.mesh.rotation.y = -Math.PI / 2
  scene.add(board.mesh)

  let boardT = 0
  return (dt, t) => {
    for (const { gun, i } of spinning) {
      gun.rotation.y = t * 0.9 + i
      gun.position.y = (i === 9 ? 3.6 : 2.6) + Math.sin(t * 1.5 + i) * 0.2
    }
    boardT -= dt
    if (boardT <= 0) {
      boardT = 1
      board.draw()
    }
  }
}

function merchantBoard() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 192
  const ctx = c.getContext('2d')
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  const mesh = new Mesh(new PlaneGeometry(14, 5.25), brick('#ffffff', { smooth: true, emissive: '#ffffff', emissiveIntensity: 0.25 }))
  mesh.material = mesh.material.clone()
  mesh.material.map = tex
  mesh.material.emissiveMap = tex
  const end = Date.now() + 11 * 60 * 1000
  const draw = () => {
    ctx.fillStyle = '#ffd21f'
    ctx.fillRect(0, 0, 512, 192)
    ctx.fillStyle = '#e3262e'
    ctx.fillRect(10, 10, 492, 172)
    ctx.font = '700 38px Fredoka, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 7
    ctx.strokeStyle = '#10142b'
    const txt = (s, x, y, col = '#fff') => {
      ctx.strokeText(s, x, y)
      ctx.fillStyle = col
      ctx.fillText(s, x, y)
    }
    txt('Bosses drop tickets!', 30, 60)
    txt('Merchant', 30, 132, '#ffe680')
    let left = Math.max(0, Math.round((end - Date.now()) / 1000))
    if (left === 0) left = 0
    const m = Math.floor(left / 60)
    const s = String(left % 60).padStart(2, '0')
    txt(`Back in ${m}:${s}`, 260, 132)
    tex.needsUpdate = true
  }
  draw()
  return { mesh, draw }
}

// A big armoured statue on a round pedestal (merged into one mesh + effects).
function statue(scene, root, x, z, kind) {
  const fire = kind === 'frostflame'
  const A = fire ? '#e0461a' : '#2a1a5a'
  const B = fire ? '#ffb02e' : '#ffcf3a'
  const C = fire ? '#7fe8ff' : '#7b3fff'
  cyl(root, 3.2, 0.6, x, 0, z, fire ? '#7a1020' : '#1d1240', 32)
  cyl(root, 2.8, 0.5, x, 0.6, z, fire ? '#ffcf3a' : '#5a2ab0', 32)
  const ring = new Mesh(new TorusGeometry(2.9, 0.08, 6, 48), brick(C, { smooth: true, emissive: C, emissiveIntensity: 2.4 }))
  ring.rotation.x = Math.PI / 2
  ring.position.set(x, 1.12, z)
  scene.add(ring)
  const parts = []
  const box = (w, h, d, px, py, pz, c, rz = 0, rx = 0) => {
    const g = new BoxGeometry(w, h, d)
    if (rx) g.rotateX(rx)
    if (rz) g.rotateZ(rz)
    g.translate(px, py, pz)
    parts.push([g, c])
  }
  // Legs, torso, pauldrons, helmet, sword.
  for (const s of [-1, 1]) {
    box(1.0, 2.6, 1.1, s * 0.75, 2.4, 0, A)
    box(1.15, 0.6, 1.3, s * 0.75, 1.3, 0.1, B)
    box(1.6, 0.9, 1.6, s * 1.9, 5.9, 0, B, s * 0.25)
    box(0.85, 2.4, 0.9, s * 2.05, 4.6, 0, A, s * 0.12)
  }
  box(2.8, 2.8, 1.6, 0, 5.0, 0, A)
  box(2.2, 0.6, 1.65, 0, 4.0, 0.02, B)
  box(1.0, 1.0, 0.2, 0, 5.4, 0.85, C)
  box(1.4, 1.5, 1.4, 0, 7.15, 0, A)
  box(1.0, 0.25, 0.1, 0, 7.15, 0.72, C)
  box(0.3, 1.2, 0.3, 0, 8.3, 0, B)
  box(0.25, 5.0, 0.12, 2.6, 6.2, 0.6, '#d9e2f0', 0, 0.2)
  box(1.0, 0.25, 0.3, 2.6, 3.9, 0.15, B)
  const g = new ConeGeometry(0.5, 1.4, 6)
  g.translate(0, 8.9, 0)
  parts.push([g, C])
  const s = new SphereGeometry(0.5, 10, 8)
  s.translate(-2.1, 3.3, 0.2)
  parts.push([s, B])
  const mesh = coloredParts(parts, { metalness: 0.35, roughness: 0.35, emissive: fire ? '#3a0800' : '#10002a', emissiveIntensity: 0.6 })
  mesh.position.set(x, 0, z)
  mesh.rotation.y = -Math.PI / 2
  scene.add(mesh)
  // Wings: crystal (frost) or bat (night), slightly translucent planes.
  const wingMat = brick(fire ? '#bff3ff' : '#4a2a9a', { smooth: true, emissive: fire ? '#5fd8ff' : '#3a10a0', emissiveIntensity: 0.8, opacity: 0.85 })
  wingMat.side = 2
  const wings = new Group()
  wings.position.set(x + 0.9, 5.6, z)
  wings.rotation.y = -Math.PI / 2
  scene.add(wings)
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const w = new Mesh(new PlaneGeometry(3.2 - k * 0.6, 1.1), wingMat)
      w.position.set(sd * (1.6 + k * 0.3), 0.9 - k * 0.6, -0.4)
      w.rotation.set(0, sd * 0.5, sd * (0.5 - k * 0.35))
      wings.add(w)
    }
  }
  createEmitter(scene, {
    boxes: [{ x, y: 5, z, sx: 1.6, sy: 2.5, sz: 1.6 }],
    count: fire ? 90 : 50, life: 1.4, velocity: [0, fire ? 2.6 : 1.2, 0], spread: [0.6, 0.5, 0.6],
    size: fire ? 0.55 : 0.4, grow: 0.3, color: fire ? ['#ff6a1a', '#ffb02e', '#7fe8ff'] : ['#c07bff', '#7b3fff', '#ffcf3a'],
    intensity: 2.6, twinkle: fire ? 0 : 6, seed: Math.round(z * 3),
  })
  solidPole(3.2, 9, x, z)
}

export const SHOWROOM_GUNS = GUNS
