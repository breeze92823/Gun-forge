import {
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  SRGBColorSpace,
} from 'three'
import { HUB } from '../config.js'
import { bake } from '../bake.js'
import { label, neon, solidBox } from '../propkit.js'
import { block, brick, smooth } from './bricks.js'
import { flagMaterial, gateMaterial } from '../fx/shaders.js'
import { createEmitter } from '../fx/particles.js'
import { C, TERRACE } from './ground.js'

// The castle around the courtyard: white brick curtain walls with a blue band and
// yellow trim, crenellations, square towers every ~39 m with hanging banners and
// waving flags, sagging strings of coloured bulbs, and the DUNGEON gatehouse in the
// east wall. Static parts go into `root` (baked by the caller); flags, bulbs and the
// gate curtain are returned separately because they animate or glow.
const WALL = '#eef1fb'
const WALL_SHADE = '#d9deef'
export const GATE = { z0: -12, z1: 8 } // gap in the east wall for the dungeon gate

function bannerTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#e3262e'
  ctx.fillRect(0, 0, 128, 256)
  ctx.fillStyle = '#b8141c'
  ctx.fillRect(0, 0, 10, 256)
  ctx.fillRect(118, 0, 10, 256)
  ctx.fillStyle = '#ffcf2a'
  ctx.beginPath()
  ctx.moveTo(64, 70)
  ctx.lineTo(104, 120)
  ctx.lineTo(64, 170)
  ctx.lineTo(24, 120)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ff9a1a'
  ctx.beginPath()
  ctx.moveTo(64, 92)
  ctx.lineTo(86, 120)
  ctx.lineTo(64, 148)
  ctx.lineTo(42, 120)
  ctx.closePath()
  ctx.fill()
  // Swallowtail bottom.
  ctx.globalCompositeOperation = 'destination-out'
  ctx.beginPath()
  ctx.moveTo(0, 256)
  ctx.lineTo(64, 216)
  ctx.lineTo(128, 256)
  ctx.closePath()
  ctx.fill()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function flagTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 80
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#e8222b'
  ctx.fillRect(0, 0, 128, 80)
  ctx.fillStyle = '#ffd21f'
  ctx.fillRect(0, 34, 128, 12)
  ctx.fillRect(34, 0, 12, 80)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

export function buildCastle(scene, root) {
  const { minX, maxX, minZ, maxZ } = HUB.bounds
  const { height: H, thickness: T, towerEvery, towerSize: S, towerHeight: TH } = HUB.wall
  const banner = new PlaneGeometry(3.2, 6.4)
  const bannerMat = brick('#ffffff', { smooth: true }).clone() // own copy: it gets a texture
  bannerMat.map = bannerTexture()
  bannerMat.transparent = true
  bannerMat.alphaTest = 0.5
  const flagGeo = new PlaneGeometry(3, 1.9, 12, 3).translate(1.5, 0, 0)
  const flagMat = flagMaterial(flagTexture(), 0.32)
  const anim = new Group() // flags: baked into one mesh at the end (the wave runs in world space)
  const bulbs = [] // [x, y, z, colour]
  const torches = []

  // A wall segment along one side. `axis`: 'x' runs along X at z=c, 'z' along Z at x=c.
  // `inward`: +1/-1, the direction of the courtyard from the wall line.
  function wall(axis, c, a0, a1, inward, h) {
    const len = a1 - a0
    if (len <= 0.1) return
    const mid = (a0 + a1) / 2
    const wc = c - inward * (T / 2) // wall centre line (inner face at c)
    const put = (w, hh, d, along, y, off, mat) => {
      if (axis === 'x') block(root, w, hh, d, along, y, wc + off * inward, mat)
      else block(root, d, hh, w, wc + off * inward, y, along, mat)
    }
    put(len, h, T, mid, 0, 0, WALL)
    // Inner face details: plinth, blue band, yellow trim, top walkway lip.
    put(len, 1.2, 0.5, mid, 0, T / 2 + 0.25, WALL_SHADE)
    put(len, 1.1, 0.4, mid, h - 4.2, T / 2 + 0.2, C.trimBlue)
    put(len, 0.35, 0.55, mid, h - 3.1, T / 2 + 0.27, C.yellow)
    put(len, 0.5, 0.7, mid, h, T / 2 - 0.1, WALL_SHADE)
    // Crenellations on both edges of the wall walk.
    for (let a = a0 + 1.2; a < a1 - 0.8; a += 3.2) {
      put(1.6, 1.7, 1.2, a + 0.8, h, -T / 2 + 0.6, WALL)
      put(1.6, 1.1, 0.8, a + 0.8, h + 0.5, T / 2 - 0.4, WALL)
    }
    // Bulb string: a catenary-ish sag under the band.
    const n = Math.floor(len / 1.3)
    const palette = ['#ff3b3b', '#3bff6a', '#ffd23b', '#3b8bff', '#ffffff', '#ff5ce1']
    for (let i = 1; i < n; i++) {
      const t = i / n
      const along = a0 + t * len
      const y = h - 4.6 - Math.sin(t * Math.PI) * 1.1
      const off = c + inward * 0.6
      if (axis === 'x') bulbs.push([along, y, off, palette[i % palette.length]])
      else bulbs.push([off, y, along, palette[i % palette.length]])
    }
    // Collider.
    if (axis === 'x') solidBox(len / 2, h / 2 + 2, T / 2, mid, h / 2, wc)
    else solidBox(T / 2, h / 2 + 2, len / 2, wc, h / 2, mid)
  }

  // A square tower on the wall line; `face` = yaw that looks into the courtyard.
  function tower(x, z, face, h, withBanner = true) {
    block(root, S, h, S, x, 0, z, WALL)
    block(root, S + 0.6, 1.2, S + 0.6, x, 0, z, WALL_SHADE)
    // Corbelled top + merlons.
    block(root, S + 1.4, 1.4, S + 1.4, x, h - 0.4, z, WALL_SHADE)
    block(root, S + 1.6, 0.3, S + 1.6, x, h + 1.0, z, C.trimBlue)
    for (let i = 0; i < 4; i++) {
      for (let k = -2; k <= 2; k++) {
        const o = (k * (S + 1.6)) / 5
        const e = (S + 1.6) / 2 - 0.6
        const [mx, mz] = [[o, e], [o, -e], [e, o], [-e, o]][i]
        if (Math.abs(k) === 2 && i > 1) continue
        block(root, 1.3, 1.5, 1.3, x + mx, h + 1.3, z + mz, WALL)
      }
    }
    // Window slits, two rows, on the inner face.
    const fx = Math.sin(face)
    const fz = Math.cos(face)
    for (const y of [h * 0.55, h * 0.78]) {
      for (const s of [-1.8, 1.8]) {
        const px = x + fx * (S / 2 + 0.05) + fz * s
        const pz = z + fz * (S / 2 + 0.05) - fx * s
        block(root, Math.abs(fz) > 0.5 ? 0.9 : 0.3, 2.2, Math.abs(fz) > 0.5 ? 0.3 : 0.9, px, y, pz, '#27355e')
      }
    }
    if (withBanner) {
      const b = new Mesh(banner, bannerMat)
      b.position.set(x + fx * (S / 2 + 0.12), h * 0.38, z + fz * (S / 2 + 0.12))
      b.rotation.y = face
      root.add(b)
      // Banner rod.
      block(root, Math.abs(fz) > 0.5 ? 3.8 : 0.3, 0.3, Math.abs(fz) > 0.5 ? 0.3 : 3.8, x + fx * (S / 2 + 0.2), h * 0.38 + 3.2, z + fz * (S / 2 + 0.2), C.yellow)
    }
    // Flagpole and flag.
    const pole = new Mesh(new CylinderGeometry(0.12, 0.14, 6, 8), smooth('#d9dde8', { metal: 0.6, rough: 0.3 }))
    pole.position.set(x, h + 4.6, z)
    root.add(pole)
    const ball = new Mesh(new SphereGeometry(0.28, 12, 8), smooth('#ffd21f', { metal: 0.7, rough: 0.25 }))
    ball.position.set(x, h + 7.7, z)
    root.add(ball)
    const flag = new Mesh(flagGeo, flagMat)
    flag.position.set(x, h + 6.4, z)
    flag.rotation.y = face + Math.PI / 2 + (Math.random() - 0.5) * 0.4
    flag.castShadow = true
    anim.add(flag)
    solidBox(S / 2, h / 2, S / 2, x, h / 2, z)
  }

  // --- Walls with towers ---
  const southH = H
  const northH = H + TERRACE.height + 2
  const along = (a0, a1) => {
    const n = Math.max(1, Math.round((a1 - a0) / towerEvery))
    return Array.from({ length: n + 1 }, (_, i) => a0 + ((a1 - a0) * i) / n)
  }
  const xs = along(minX, maxX)
  const zs = along(minZ, maxZ)
  // South wall (z = maxZ, courtyard toward -z) and north wall (z = minZ).
  for (let i = 0; i < xs.length - 1; i++) {
    wall('x', maxZ, xs[i] + S / 2, xs[i + 1] - S / 2, -1, southH)
    wall('x', minZ, xs[i] + S / 2, xs[i + 1] - S / 2, 1, northH)
  }
  for (let i = 0; i < zs.length - 1; i++) {
    const a0 = zs[i] + S / 2
    const a1 = zs[i + 1] - S / 2
    const h = zs[i + 1] <= TERRACE.front + 2 ? northH : southH
    wall('z', minX, a0, a1, 1, h)
    // East wall, with the gate gap.
    if (a0 < GATE.z1 && a1 > GATE.z0) {
      wall('z', maxX, a0, GATE.z0 - 4, -1, h)
      wall('z', maxX, GATE.z1 + 4, a1, -1, h)
    } else wall('z', maxX, a0, a1, -1, h)
  }
  for (const x of xs) {
    tower(x, maxZ, Math.PI, TH)
    tower(x, minZ, 0, TH + TERRACE.height + 4)
  }
  for (const z of zs.slice(1, -1)) {
    const h = z <= TERRACE.front ? TH + TERRACE.height + 4 : TH
    tower(minX, z, Math.PI / 2, h)
    if (z > GATE.z0 - 6 && z < GATE.z1 + 6) continue
    tower(maxX, z, -Math.PI / 2, h)
  }

  // --- Dungeon gatehouse (east) ---
  const gx = maxX + T / 2
  const gz = (GATE.z0 + GATE.z1) / 2
  const gw = GATE.z1 - GATE.z0
  for (const z of [GATE.z0 - 4.5, GATE.z1 + 4.5]) {
    block(root, 10, H + 9, 9, gx, 0, z, WALL)
    block(root, 11, 1.4, 10, gx, H + 8.2, z, WALL_SHADE)
    for (const dz of [-3.4, 0, 3.4]) for (const dx of [-3.8, 3.8]) block(root, 1.4, 1.6, 1.4, gx + dx, H + 9.6, z + dz, WALL)
    // Red banners on the gate towers.
    const b = new Mesh(banner, bannerMat)
    b.scale.set(1.3, 1.3, 1)
    b.position.set(gx - 5.1, H * 0.62, z)
    b.rotation.y = -Math.PI / 2
    root.add(b)
    torches.push([gx - 5.6, 6.5, z + (z < gz ? 3.2 : -3.2)])
    solidBox(5, (H + 9) / 2, 4.5, gx, (H + 9) / 2, z)
  }
  // Arch over the gap, and the glowing curtain.
  block(root, 10, 5, gw + 1, gx, H + 1.5, gz, WALL)
  block(root, 10.6, 0.6, gw + 1.6, gx, H + 1.2, gz, C.trimBlue)
  const arch = new Shape()
  const ar = gw / 2
  const ah = H + 1.5 - ar
  arch.moveTo(-ar, 0)
  arch.lineTo(-ar, ah)
  arch.absarc(0, ah, ar, Math.PI, 0, true)
  arch.lineTo(ar, 0)
  arch.closePath()
  const curtainGeo = new ShapeGeometry(arch, 24)
  const pos = curtainGeo.attributes.position
  const uv = curtainGeo.attributes.uv
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + ar) / (2 * ar), pos.getY(i) / (ah + ar))
  const curtain = new Mesh(curtainGeo, gateMaterial('#ff2bd6', '#8a2bff'))
  curtain.position.set(gx - 2, 0.05, gz)
  curtain.rotation.y = -Math.PI / 2
  scene.add(curtain)
  // Stone frame around the arch.
  for (const s of [-1, 1]) block(root, 2, ah, 1.6, gx - 2.8, 0, gz + s * (ar + 0.8), '#c9cee3')
  solidBox(1, H / 2, gw / 2, gx + 1, H / 2, gz) // behind the curtain: walking into it enters the dungeon (dungeon.js)
  const sign = label('DUNGEON', 2.6, { color: '#7b8cff', outline: '#10123a', outlineWidth: 18 })
  sign.position.set(gx - 6.5, H + 6.5, gz)
  scene.add(sign)
  const signBoard = block(root, 0.6, 3.6, 15, gx - 5.6, H + 4.6, gz, '#1b1f4a')
  signBoard.castShadow = false
  block(root, 0.5, 4.2, 15.8, gx - 5.4, H + 4.3, gz, C.yellow)

  // Torches flanking the gate: brazier + fire particles.
  for (const [x, y, z] of torches) {
    block(root, 1.4, 0.5, 1.4, x, y - 0.6, z, '#3a3f58')
    block(root, 0.6, 1.2, 0.6, x + 0.5, y - 1.6, z, '#3a3f58')
    createEmitter(scene, {
      boxes: [{ x, y: y + 0.1, z, sx: 0.35, sy: 0.1, sz: 0.35 }],
      count: 70, life: 0.9, velocity: [0, 2.6, 0], spread: [0.4, 0.8, 0.4],
      size: 0.75, grow: 0.2, color: ['#ffb02e', '#ff6a1a', '#ffd86a'], intensity: 2.6, seed: Math.round(z * 7),
    })
  }

  // --- String lights: one instanced mesh, HDR-bright for bloom ---
  const bulbMat = neon('#ffffff', 2.4)
  const lights = new InstancedMesh(new SphereGeometry(0.17, 8, 6), bulbMat, bulbs.length)
  const m = new Matrix4()
  const col = new Color()
  bulbs.forEach(([x, y, z, c], i) => {
    lights.setMatrixAt(i, m.makeTranslation(x, y, z))
    lights.setColorAt(i, col.set(c))
  })
  lights.frustumCulled = false
  scene.add(lights)
  scene.add(bake(anim, true))
  // gate: the curtain's plane (x), centre (z) and half-width; dungeon.js walks the player in.
  return { curtain, gate: { x: gx - 2, z: gz, halfWidth: gw / 2 } }
}
