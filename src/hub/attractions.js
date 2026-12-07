import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { label, solidBox, solidPole } from '../propkit.js'
import { block, brick, coloredParts, cyl, smooth } from './bricks.js'
import { beamMaterial, portalMaterial, ringMaterial } from '../fx/shaders.js'
import { burst, createEmitter } from '../fx/particles.js'
import { addSpot } from './interact.js'
import { onServer } from '../net.js'
import { addCash, onChange, set, state } from '../state.js'
import { formatNum, openWindow, toast } from '../hud/hud.js'
import { addLoop } from '../audio/ambience.js'
import * as sfx from '../audio/sfx.js'
import { TERRACE } from './ground.js'
import { RAPIER, addFixed } from '../physics.js'
import { mulberry32 } from '../textures.js'
import { questStatus } from '../meta/quests.js'

// Everything else in the hub. Each builder adds its static bricks to `root` (baked)
// and returns an update function if it animates.
const T = TERRACE.height

function canvasTex(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  const draw = () => {
    paint(ctx, w, h)
    tex.needsUpdate = true
  }
  draw()
  return { tex, draw, ctx }
}

function outlinedText(ctx, s, x, y, size, fill = '#fff', stroke = '#10142b', align = 'left') {
  ctx.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = size * 0.18
  ctx.strokeStyle = stroke
  ctx.strokeText(s, x, y)
  ctx.fillStyle = fill
  ctx.fillText(s, x, y)
}

// A flat panel showing a canvas, lit a little so it reads in shade.
function panel(scene, tex, w, h, x, y, z, rotY, glow = 0.35) {
  const m = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: glow, roughness: 0.6 }))
  m.position.set(x, y, z)
  m.rotation.y = rotY
  scene.add(m)
  return m
}

// --- Worlds portal ------------------------------------------------------------------
function worldsPortal(scene, root) {
  const x = 48
  const z = 31
  const face = -Math.PI / 2 // looks west
  // Stepped round dais.
  for (const [r, h, c] of [[7.5, 0.5, '#1d2a6e'], [6.6, 1.0, '#ffd21f'], [6.2, 1.1, '#2a3a8e']]) cyl(root, r, h, x, 0, z, c, 32)
  // Ring of dark stone segments with crystals, standing up.
  const ring = new Group()
  ring.position.set(x, 7.6, z)
  ring.rotation.y = face
  scene.add(ring)
  const segs = 14
  const parts = []
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const g = new BoxGeometry(2.0, 1.6, 1.6)
    g.rotateZ(a)
    g.translate(Math.cos(a) * 6.0, Math.sin(a) * 6.0, 0)
    parts.push([g, i % 2 ? '#1f2a52' : '#28356a'])
    const c = new ConeGeometry(0.45, 1.6, 5)
    c.rotateZ(a - Math.PI / 2)
    c.translate(Math.cos(a) * 7.3, Math.sin(a) * 7.3, 0)
    parts.push([c, i % 3 === 0 ? '#5ff4ff' : i % 3 === 1 ? '#c07bff' : '#3fe08a'])
  }
  const frame = coloredParts(parts, { emissive: '#1a2a6a', emissiveIntensity: 0.35, roughness: 0.4 })
  ring.add(frame)
  const surf = new Mesh(new CircleGeometry(5.4, 48), portalMaterial('#6b3fff', '#3fe0ff', 1.6))
  ring.add(surf)
  // Gold base for the ring.
  block(root, 3.2, 1.6, 5.6, x, 2.1, z, '#ffd21f')
  const sign = label('WORLDS', 2.2, { color: '#f4f4f4', outline: '#1d2340' })
  sign.position.set(x - 3, 2.5, z - 8)
  scene.add(sign)
  block(root, 0.6, 2.4, 9, x - 2, 0, z - 8.2, '#ffd21f')
  createEmitter(scene, {
    boxes: [{ x: x - 0.3, y: 7.6, z, sx: 0.4, sy: 5, sz: 5 }],
    count: 70, life: 2.4, velocity: [0, 0, 0], spread: [0.6, 0.6, 0.6], swirl: 1.4, center: [x, 7.6, z],
    size: 0.35, color: ['#9b7bff', '#5ff4ff', '#ffffff'], intensity: 2.6, twinkle: 6, sprite: 'sparkle', seed: 300,
  })
  addLoop('portal', { x, z })
  addSpot({ x: x - 5, z, radius: 4.5, height: 4, text: 'Worlds', action: () => { sfx.portalWhoosh(); toast('New worlds unlock as you rebirth: coming soon!') } })
  solidPole(6.4, 1.5, x, z)
  solidBox(1.2, 8, 6.5, x, 8, z)
  return (dt, t) => (frame.rotation.z = t * 0.15)
}

// --- Raids booth: a red/white checkered tent --------------------------------------
function raidsBooth(scene, root) {
  const x = 50
  const z = 48
  block(root, 7, 0.4, 6, x, 0, z, '#6b3a1f')
  block(root, 6, 1.3, 1.0, x - 2, 0.4, z, '#c98d4b')
  for (const [px, pz] of [[-2.8, -2.6], [-2.8, 2.6], [2.8, -2.6], [2.8, 2.6]]) block(root, 0.4, 4, 0.4, x + px, 0.4, z + pz, '#9a6331')
  for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) block(root, 0.9, 0.35, 0.92, x - 3.15 + i * 0.9, 4.4 - Math.abs(j - 3) * 0.25, z - 2.76 + j * 0.92, (i + j) % 2 ? '#ffffff' : '#e8202f')
  const sign = label('Raids', 1.4, { color: '#ffd23a', outline: '#3a1206' })
  sign.position.set(x - 3.4, 5.6, z)
  scene.add(sign)
  addSpot({ x: x - 4.5, z, radius: 3, height: 3, text: 'Raids', action: () => openWindow('raids') })
  solidBox(3.5, 2, 3, x, 2, z)
}

// --- Leaderboards -----------------------------------------------------------------------
// The server's top players per saved stat (backend leaderboard.ts) and your own place on each.
const BOARDS = [
  { title: 'POWER', col: '#ff6a2a', key: 'damage', fmt: (n) => formatNum(n) },
  { title: 'FORGED', col: '#ffd21f', key: 'forges', fmt: (n) => formatNum(n) },
  { title: 'PLAYTIME', col: '#5aa8ff', key: 'playtime', fmt: (n) => `${(n / 3600).toFixed(1)}h` },
  { title: 'CASH', col: '#3fcf4a', key: 'cash', fmt: (n) => formatNum(n) },
]
let ranking = null // the last `leaderboard` message: { boards, ranks }
let boardsDirty = true
onServer('leaderboard', (m) => {
  ranking = m
  boardsDirty = true
})

function leaderboards(scene, root) {
  const z = 63
  // Blue/white stepped plinth.
  for (let i = 0; i < 3; i++) block(root, 56, 0.5, 4 - i, 30, i * 0.5, z + i * 0.6, i % 2 ? '#f4f8ff' : '#5aa8ff', { shadow: false })
  const draws = []
  BOARDS.forEach((b, i) => {
    const x = 9 + i * 14
    block(root, 11.6, 9.4, 0.8, x, 1.5, z + 0.6, '#1d2140')
    block(root, 12.2, 0.6, 1.2, x, 10.9, z + 0.6, b.col)
    block(root, 4, 1.2, 1.0, x, 11.4, z + 0.6, '#ffffff')
    const { tex, draw } = canvasTex(512, 420, (ctx, w, h) => {
      ctx.fillStyle = '#141a3a'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = b.col
      ctx.fillRect(0, 0, w, 64)
      outlinedText(ctx, b.title, w / 2, 34, 44, '#fff', '#10142b', 'center')
      outlinedText(ctx, 'TOP 10', w / 2, 80, 18, '#ffe680', '#10142b', 'center')
      const rows = ranking?.boards?.[b.key] ?? []
      if (!rows.length) outlinedText(ctx, ranking ? 'No scores yet' : 'Offline', w / 2, 220, 26, '#aab4e8', '#10142b', 'center')
      rows.slice(0, 10).forEach((row, k) => {
        const y = 108 + k * 27
        ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.1)'
        ctx.fillRect(12, y - 12, w - 24, 25)
        outlinedText(ctx, `${k + 1}`, 30, y, 19, k < 3 ? ['#ffd21f', '#d9dde8', '#e8945a'][k] : '#fff', '#10142b', 'center')
        outlinedText(ctx, String(row.name).slice(0, 20), 56, y, 19, '#fff')
        outlinedText(ctx, b.fmt(row.value), w - 24, y, 19, b.col, '#10142b', 'right')
      })
      ctx.fillStyle = 'rgba(255,215,0,0.18)'
      ctx.fillRect(12, h - 34, w - 24, 26)
      const rank = ranking?.ranks?.[b.key]
      outlinedText(ctx, rank ? `YOU  #${rank}` : 'YOU', 16, h - 21, 19, '#ffe680')
      outlinedText(ctx, b.fmt(state[b.key] ?? 0), w - 24, h - 21, 19, '#ffe680', '#10142b', 'right')
    })
    panel(scene, tex, 10.6, 8.7, x, 6.2, z + 0.15, Math.PI, 0.45)
    draws.push(draw)
    // A little champion statue on top.
    block(root, 1.0, 1.4, 0.7, x, 12.0, z + 0.6, b.col)
    block(root, 0.8, 0.8, 0.8, x, 13.4, z + 0.6, '#f2c79a')
  })
  solidBox(28, 6, 1, 30, 6, z + 0.6)
  let tAcc = 0
  onChange(() => (boardsDirty = true))
  return (dt) => {
    tAcc -= dt
    if (tAcc > 0 || !boardsDirty) return
    tAcc = 2
    boardsDirty = false
    for (const d of draws) d()
  }
}

// --- Fire vs Ice event -------------------------------------------------------------------
function dragon(fire) {
  const A = fire ? '#e0361a' : '#bfefff'
  const B = fire ? '#ffb02e' : '#5aa8ff'
  const C = fire ? '#5a0a08' : '#ffffff'
  const parts = []
  const box = (w, h, d, x, y, z, c, rx = 0, rz = 0) => {
    const g = new BoxGeometry(w, h, d)
    if (rx) g.rotateX(rx)
    if (rz) g.rotateZ(rz)
    g.translate(x, y, z)
    parts.push([g, c])
  }
  box(1.6, 1.4, 3.0, 0, 2.2, 0, A)
  box(1.3, 0.5, 2.6, 0, 1.55, 0.1, B)
  box(0.8, 2.0, 0.8, 0, 3.4, 1.4, A, -0.5)
  box(1.0, 0.9, 1.6, 0, 4.4, 2.2, A)
  box(0.8, 0.4, 0.9, 0, 4.15, 3.1, B)
  for (const s of [-1, 1]) {
    box(0.18, 0.18, 0.1, s * 0.3, 4.6, 3.0, fire ? '#ffe24a' : '#3fe0ff')
    box(0.2, 0.9, 0.2, s * 0.35, 5.1, 1.7, C, -0.5)
    box(0.5, 1.4, 0.6, s * 0.6, 1.0, 0.9, A)
    box(0.5, 1.4, 0.6, s * 0.6, 1.0, -0.9, A)
  }
  for (let i = 0; i < 5; i++) box(0.9 - i * 0.14, 0.7 - i * 0.1, 0.9, 0, 2.0 - i * 0.15, -1.8 - i * 0.8, A)
  for (let i = 0; i < 5; i++) box(0.12, 0.5, 0.4, 0, 3.0, 1.0 - i * 0.6, C)
  const body = coloredParts(parts, { emissive: fire ? '#3a0800' : '#0a2a4a', emissiveIntensity: 0.6, metalness: fire ? 0.1 : 0.3, roughness: 0.35 })
  const g = new Group()
  g.add(body)
  const wingMat = new MeshStandardMaterial({ color: fire ? '#ff6a1a' : '#9fe0ff', emissive: fire ? '#7a1a00' : '#3a8ac0', emissiveIntensity: 0.7, side: DoubleSide, transparent: !fire, opacity: fire ? 1 : 0.85 })
  for (const s of [-1, 1]) {
    const w = new Mesh(new PlaneGeometry(3.6, 2.2), wingMat)
    w.position.set(s * 2.4, 3.4, 0)
    w.rotation.set(-0.2, 0, s * 0.45)
    g.add(w)
  }
  return g
}

function fireIce(scene, root) {
  const x = 66
  const sides = [
    { z: 26, fire: true, title: 'FIRE', sub: 'Dragons of fire', a: '#ff8a1a', b: '#c4220e' },
    { z: 46, fire: false, title: 'ICE', sub: 'Dragons of ice', a: '#5aa8ff', b: '#1d3f9a' },
  ]
  const dragons = []
  for (const s of sides) {
    block(root, 3, 12, 12, x + 3, 0, s.z, s.fire ? '#7a2a10' : '#1d3f9a')
    block(root, 3.4, 0.8, 12.6, x + 3, 12, s.z, '#ffd21f')
    const { tex } = canvasTex(512, 512, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, s.a)
      g.addColorStop(1, s.b)
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = s.fire ? 'rgba(255,220,120,0.15)' : 'rgba(255,255,255,0.18)'
        ctx.beginPath()
        ctx.arc((i * 97) % w, (i * 53) % h, 6 + (i % 5) * 4, 0, Math.PI * 2)
        ctx.fill()
      }
      outlinedText(ctx, s.title, w / 2, 110, 120, '#fff', '#10142b', 'center')
      outlinedText(ctx, s.sub, w / 2, 200, 40, '#fff', '#10142b', 'center')
    })
    panel(scene, tex, 10.6, 10.6, x + 1.45, 6.2, s.z, -Math.PI / 2, 0.4)
    // Dragon on a round pedestal in front.
    cyl(root, 2.6, 1.2, x - 6, 0, s.z, s.fire ? '#3a1a10' : '#1d2a6e', 24)
    const d = dragon(s.fire)
    d.position.set(x - 6, 1.2, s.z)
    d.rotation.y = -Math.PI / 2
    scene.add(d)
    dragons.push(d)
    createEmitter(scene, {
      boxes: [{ x: x - 6, y: 3.5, z: s.z, sx: 2, sy: 1.5, sz: 2 }],
      count: 40, life: 1.6, velocity: [0, s.fire ? 2 : 0.8, 0], spread: [0.5, 0.4, 0.5], size: s.fire ? 0.5 : 0.35,
      color: s.fire ? ['#ff6a1a', '#ffb02e'] : ['#ffffff', '#bfefff'], intensity: 2.4, sprite: s.fire ? 'dot' : 'flake', twinkle: s.fire ? 0 : 4, seed: s.z,
    })
    solidPole(2.6, 4, x - 6, s.z)
  }
  // VS medallion + score bar between the panels.
  const vs = canvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#ffd21f'
    ctx.beginPath()
    ctx.arc(128, 128, 124, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#1d2140'
    ctx.beginPath()
    ctx.arc(128, 128, 104, 0, Math.PI * 2)
    ctx.fill()
    outlinedText(ctx, 'VS', 128, 132, 100, '#fff', '#10142b', 'center')
  })
  const vsMat = new MeshStandardMaterial({ map: vs.tex, transparent: true, emissive: '#ffffff', emissiveMap: vs.tex, emissiveIntensity: 0.3 })
  const vsm = new Mesh(new CircleGeometry(3.6, 40), vsMat)
  vsm.position.set(x + 1.6, 7.5, 36)
  vsm.rotation.y = -Math.PI / 2
  scene.add(vsm)
  block(root, 3, 12, 8, x + 3, 0, 36, '#272c55')
  const bar = canvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1d2140'
    ctx.fillRect(0, 0, w, h)
    const f = 0.74
    ctx.fillStyle = '#ff7a1a'
    ctx.fillRect(10, 54, (w - 20) * f, 30)
    ctx.fillStyle = '#5aa8ff'
    ctx.fillRect(10 + (w - 20) * f, 54, (w - 20) * (1 - f), 30)
    outlinedText(ctx, 'FIRE', 14, 30, 34, '#ffb02e')
    outlinedText(ctx, 'WINNING!', w / 2, 28, 22, '#ffe680', '#10142b', 'center')
    outlinedText(ctx, 'ICE', w - 14, 30, 34, '#9fd8ff', '#10142b', 'right')
    outlinedText(ctx, '74%  6,907', 14, 108, 26, '#fff')
    outlinedText(ctx, '2,422  26%', w - 14, 108, 26, '#fff', '#10142b', 'right')
  })
  const barMesh = panel(scene, bar.tex, 9, 2.25, x - 10, 1.9, 36, -Math.PI / 2 + 0.25, 0.4)
  barMesh.rotation.x = -0.5
  block(root, 3, 1.4, 9.4, x - 9.6, 0, 36, '#1d2140')
  solidBox(1.6, 6, 16, x + 3, 6, 36)
  return (dt, t) => {
    vsm.rotation.z = Math.sin(t * 1.5) * 0.08
    dragons.forEach((d, i) => (d.children[0].position.y = Math.sin(t * 1.2 + i * 2) * 0.12))
  }
}

// --- Spin wheel ------------------------------------------------------------------------------
const SEGMENTS = [
  { c: '#ef3b3b', cash: 50 }, { c: '#ffd21f', cash: 250 }, { c: '#3fcf4a', cash: 75 }, { c: '#2f8bff', cash: 500 },
  { c: '#9a5ee6', cash: 100 }, { c: '#ff7ac8', cash: 1000 }, { c: '#ff8a1a', cash: 150 }, { c: '#5ff4ff', cash: 300 },
]
const SPIN_COOLDOWN = 10 * 60 * 1000
function spinWheel(scene, root) {
  const x = -40
  const y = 7.5
  const z = 50
  // Stand.
  block(root, 6, 0.6, 3, x, 0, z, '#c98d4b')
  for (const s of [-1, 1]) block(root, 0.7, 7.2, 0.7, x + s * 2.2, 0.6, z - 0.6, '#9a6331')
  block(root, 5.2, 0.7, 0.9, x, 7.4, z - 0.6, '#9a6331')
  const { tex } = canvasTex(512, 512, (ctx, w) => {
    const n = SEGMENTS.length
    const r = w / 2
    SEGMENTS.forEach((s, i) => {
      ctx.fillStyle = s.c
      ctx.beginPath()
      ctx.moveTo(r, r)
      ctx.arc(r, r, r - 18, (i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2)
      ctx.closePath()
      ctx.fill()
      ctx.save()
      ctx.translate(r, r)
      ctx.rotate(((i + 0.5) / n) * Math.PI * 2)
      outlinedText(ctx, `$${s.cash}`, r * 0.6, 0, 40, '#fff', '#10142b', 'center')
      ctx.restore()
    })
    ctx.lineWidth = 18
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(r, r, r - 10, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      ctx.fillStyle = '#ffd21f'
      ctx.beginPath()
      ctx.arc(r + Math.cos(a) * (r - 10), r + Math.sin(a) * (r - 10), 12, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(r, r, 40, 0, Math.PI * 2)
    ctx.fill()
  })
  const wheel = new Mesh(new CircleGeometry(4, 48), new MeshStandardMaterial({ map: tex, roughness: 0.4, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.2 }))
  wheel.position.set(x, y, z)
  wheel.rotation.y = Math.PI / 2
  scene.add(wheel)
  const rim = new Mesh(new TorusGeometry(4.05, 0.25, 8, 48), smooth('#ffd21f', { metal: 0.5, rough: 0.3 }))
  rim.position.copy(wheel.position)
  rim.rotation.y = Math.PI / 2
  scene.add(rim)
  const back = cyl(root, 4.2, 0.4, x - 0.25, 0, z, '#9a6331', 40)
  back.rotation.z = Math.PI / 2
  back.position.set(x - 0.3, y, z)
  // Pointer at the top.
  const pointer = new Mesh(new ConeGeometry(0.5, 1.2, 3), smooth('#ffffff'))
  pointer.rotation.z = Math.PI
  pointer.position.set(x + 0.2, y + 4.5, z)
  scene.add(pointer)
  const s1 = label('Spin', 1.6, { color: '#ffd23a', outline: '#3a1206' })
  s1.position.set(x + 0.5, y + 6.8, z)
  scene.add(s1)
  const s2 = label('FREE SPIN!', 1.0, { color: '#ffffff', outline: '#e3262e', outlineWidth: 18 })
  s2.position.set(x + 0.5, y + 5.6, z)
  scene.add(s2)
  solidBox(3, 4, 1.5, x, 4, z)
  let vel = 0
  let angle = 0
  let lastSeg = 0
  let spinning = false
  const n = SEGMENTS.length
  // The Lucky Wheel window (meta/wheel.js) rolls on the server; this wheel spins along for show.
  addSpot({ x: x + 4, z, radius: 3.4, height: 3, text: 'Lucky Wheel', action: () => openWindow('spin') })
  return (dt) => {
    if (!spinning) {
      angle += dt * 0.15
      wheel.rotation.x = angle
      return
    }
    angle += vel * dt
    vel *= Math.pow(0.55, dt) // friction
    vel -= dt * 0.25
    wheel.rotation.x = angle
    const seg = Math.floor((angle / (Math.PI * 2)) * n)
    if (seg !== lastSeg) {
      lastSeg = seg
      sfx.spinTick(x, z)
      pointer.rotation.x = 0.35
    }
    pointer.rotation.x *= 0.85
    if (vel <= 0) {
      spinning = false
      // The pointer is at the top; work out which segment sits under it.
      const a = ((Math.PI / 2 + angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)
      const idx = Math.floor((a / (Math.PI * 2)) * n) % n
      const won = SEGMENTS[idx].cash
      addCash(won)
      sfx.claim()
      toast(`You won ${won} Cash!`, 'good')
      burst(x + 0.5, y, z, { count: 70, speed: 9, up: 3, life: 1.3, gravity: 10, size: 0.4, color: ['#ffd21f', '#ffffff', SEGMENTS[idx].c], intensity: 2.6 })
    }
  }
}

// --- Notice boards: quests + bounties ------------------------------------------------------
function boards(scene, root) {
  const updates = []
  // Quests board with a bouncing "Claim!" exclamation mark.
  {
    const x = -34
    const z = 27
    block(root, 7, 4.4, 0.5, x, 1.2, z, '#9a6331')
    block(root, 7.6, 0.5, 1.0, x, 5.6, z, '#6b3a1f')
    for (const s of [-1, 1]) block(root, 0.6, 6, 0.6, x + s * 3.4, 0, z, '#6b3a1f')
    for (let i = 0; i < 3; i++) block(root, 1.6, 2.2, 0.1, x - 2.2 + i * 2.2, 2.2, z + 0.3, '#f4e6c8')
    const q = label('Quests', 1.4, { color: '#ffd23a', outline: '#3a1206' })
    q.position.set(x, 7, z + 0.4)
    scene.add(q)
    const mark = new Group()
    const bar = new Mesh(new BoxGeometry(0.9, 2.4, 0.9), brick('#ffd21f', { emissive: '#ffb000', emissiveIntensity: 0.6 }))
    bar.position.y = 1.0
    const dot = new Mesh(new BoxGeometry(0.9, 0.9, 0.9), bar.material)
    dot.position.y = -0.9
    mark.add(bar, dot)
    mark.position.set(x, 10.5, z)
    scene.add(mark)
    const claim = label('Claim!', 1.1, { color: '#ffffff', outline: '#10142b' })
    claim.position.set(x, 13.2, z)
    scene.add(claim)
    solidBox(3.6, 3, 0.4, x, 3, z)
    addSpot({ x, z: z + 2.8, radius: 3, height: 3, text: 'Quests', action: () => openWindow('quests') })
    // The "!" and "Claim!" show only while a quest reward is waiting (meta/quests.js).
    let check = 0
    updates.push((dt, t) => {
      if ((check -= dt) <= 0) {
        check = 0.5
        mark.visible = claim.visible = questStatus().claim > 0
      }
      mark.position.y = 10.5 + Math.abs(Math.sin(t * 2.6)) * 0.7
      mark.rotation.y = Math.sin(t * 1.3) * 0.4
    })
  }
  // Bounties: wanted posters on a timber board with a little roof.
  {
    const x = -50
    const z = 24
    block(root, 8, 3.6, 0.5, x, 1.4, z, '#9a6331')
    for (const s of [-1, 1]) block(root, 0.6, 6, 0.6, x + s * 3.8, 0, z, '#6b3a1f')
    const roof = block(root, 9, 0.4, 2.2, x, 5.8, z + 0.3, '#e3262e')
    roof.rotation.x = 0.25
    block(root, 9.2, 0.3, 0.3, x, 5.5, z + 1.4, '#ffd21f')
    const poster = canvasTex(256, 320, (ctx, w, h) => {
      ctx.fillStyle = '#f4e2b8'
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = '#8a5a2b'
      ctx.lineWidth = 10
      ctx.strokeRect(5, 5, w - 10, h - 10)
      outlinedText(ctx, 'WANTED', w / 2, 44, 44, '#a51c1c', '#f4e2b8', 'center')
      ctx.fillStyle = '#c9a26a'
      ctx.fillRect(48, 80, 160, 150)
      ctx.fillStyle = '#5a3a1a'
      ctx.beginPath()
      ctx.arc(128, 150, 44, 0, Math.PI * 2)
      ctx.fill()
      outlinedText(ctx, '$5,000', w / 2, 270, 40, '#3a2410', '#f4e2b8', 'center')
    })
    for (let i = 0; i < 4; i++) panel(scene, poster.tex, 1.5, 1.9, x - 2.7 + i * 1.8, 3.4 + (i % 2) * 0.2, z + 0.27, 0, 0.15).rotation.z = (i - 1.5) * 0.06
    const b = label('Bounties', 1.5, { color: '#ffb12e', outline: '#3a1206' })
    b.position.set(x, 7.6, z + 0.5)
    scene.add(b)
    solidBox(4, 3, 0.4, x, 3, z)
    addSpot({ x, z: z + 2.8, radius: 3, height: 3, text: 'Bounties', action: () => openWindow('bounties') })
  }
  return (dt, t) => updates.forEach((u) => u(dt, t))
}

// --- Winter shop corner -------------------------------------------------------------------
function winterShop(scene, root) {
  const x = -17
  const z = 56
  // Wooden deck with a golden border.
  block(root, 18, 0.2, 13, x, 0, z, '#ffcf3a', { shadow: false })
  block(root, 17, 0.25, 12, x, 0, z, '#c98d4b', { shadow: false })
  // Booth: candy-cane posts, striped awning, snowy roof.
  const bx = x - 2
  const bz = z + 3
  block(root, 7, 1.4, 1.6, bx, 0.25, bz, '#f4f8ff')
  block(root, 7.2, 0.3, 1.8, bx, 1.65, bz, '#e3262e')
  for (const s of [-1, 1]) {
    for (let k = 0; k < 8; k++) block(root, 0.5, 0.5, 0.5, bx + s * 3.3, 0.25 + k * 0.5, bz - 0.4, k % 2 ? '#ffffff' : '#e3262e')
  }
  for (let k = 0; k < 10; k++) {
    const slat = block(root, 0.72, 0.25, 3.2, bx - 3.25 + k * 0.72, 4.5, bz - 0.4, k % 2 ? '#ffffff' : '#5aa8ff')
    slat.rotation.x = -0.25
  }
  block(root, 7.6, 0.5, 3.2, bx, 5.0, bz - 0.6, '#ffffff')
  const sign = label('WINTER SHOP', 1.0, { color: '#ffffff', outline: '#1d3f9a' })
  sign.position.set(bx, 6.2, bz - 0.5)
  scene.add(sign)
  // Gifts on the counter and piled up.
  const rand = mulberry32(77)
  const giftCols = [['#e3262e', '#ffd21f'], ['#2f8bff', '#ffffff'], ['#3fcf4a', '#e3262e'], ['#9a5ee6', '#ffd21f']]
  const gift = (gx, gy, gz, s) => {
    const [a, b] = giftCols[Math.floor(rand() * giftCols.length)]
    block(root, s, s, s, gx, gy, gz, a)
    block(root, s + 0.04, s + 0.04, s * 0.2, gx, gy - 0.02, gz, b)
    block(root, s * 0.2, s + 0.04, s + 0.04, gx, gy - 0.02, gz, b)
  }
  for (let i = 0; i < 4; i++) gift(bx - 2.5 + i * 1.6, 1.95, bz, 0.7)
  for (let i = 0; i < 9; i++) gift(x - 6 + (i % 3) * 1.4 + rand() * 0.3, 0.25 + Math.floor(i / 3) * 0.9, z - 3 + rand(), 1.0 + rand() * 0.3)
  // Gift meter board.
  const meter = canvasTex(512, 200, (ctx, w, h) => {
    ctx.fillStyle = '#1d3f9a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#e3262e'
    ctx.fillRect(0, 0, w, 16)
    outlinedText(ctx, 'GIFT METER', w / 2 + 30, 60, 50, '#ffffff', '#10142b', 'center')
    ctx.fillStyle = '#0d1a4a'
    ctx.fillRect(30, 110, w - 60, 56)
    ctx.fillStyle = '#5ff4ff'
    ctx.fillRect(34, 114, (w - 68) * 0.5, 48)
    outlinedText(ctx, '50%', w / 2, 140, 38, '#fff', '#10142b', 'center')
  })
  block(root, 7.6, 3.6, 0.5, x - 6.5, 0.2, z - 6, '#f4f8ff')
  panel(scene, meter.tex, 7, 2.7, x - 6.5, 2.2, z - 5.7, 0, 0.35)
  // The Advent Calendar house stands at the deck's east end (meta/advent.js).
  addSpot({ x: bx, z: bz - 2.6, radius: 3, height: 3, text: 'Winter Shop', action: () => openWindow('winter') })
  // Snowman.
  const sx = x - 7.4
  const sz = z + 4 // back-left corner: the Advent Calendar house stands at the back right
  const snow = smooth('#ffffff', { rough: 0.7 })
  for (const [r, yy] of [[1.3, 1.2], [0.95, 3.1], [0.7, 4.5]]) {
    const b = new Mesh(new SphereGeometry(r, 20, 14), snow)
    b.position.set(sx, yy, sz)
    b.castShadow = true
    root.add(b)
  }
  block(root, 1.1, 0.12, 1.1, sx, 5.05, sz, '#1b1b22')
  block(root, 0.7, 0.9, 0.7, sx, 5.1, sz, '#1b1b22')
  block(root, 0.72, 0.18, 0.72, sx, 5.25, sz, '#e3262e')
  const nose = new Mesh(new ConeGeometry(0.12, 0.6, 8), smooth('#ff8a1a'))
  nose.rotation.x = Math.PI / 2
  nose.position.set(sx, 4.5, sz + 0.85)
  root.add(nose)
  for (const s of [-1, 1]) block(root, 0.14, 0.14, 0.1, sx + s * 0.25, 4.7, sz + 0.62, '#1b1b22')
  block(root, 1.6, 0.3, 1.6, sx, 3.7, sz, '#e3262e')
  for (const s of [-1, 1]) {
    const arm = block(root, 1.6, 0.12, 0.12, sx + s * 1.3, 3.4, sz, '#6b3a1f')
    arm.rotation.z = s * 0.5
  }
  solidPole(1.4, 5, sx, sz)
  solidBox(3.8, 1.5, 1.2, bx, 1.5, bz)
  // Candy canes along the deck edge.
  for (let i = 0; i < 6; i++) candyCane(root, x - 8 + i * 3.2, z - 6.6)
  const winter = label('Winter Shop', 1.2, { color: '#bfe6ff', outline: '#1d3f9a' })
  winter.position.set(x - 6.5, 5.2, z - 6)
  scene.add(winter)
}

function candyCane(root, x, z) {
  for (let k = 0; k < 6; k++) block(root, 0.35, 0.4, 0.35, x, k * 0.4, z, k % 2 ? '#ffffff' : '#e3262e')
  block(root, 0.35, 0.35, 0.35, x + 0.3, 2.4, z, '#ffffff')
  block(root, 0.35, 0.4, 0.35, x + 0.6, 2.2, z, '#e3262e')
}

// --- Workshop -------------------------------------------------------------------------------
function workshop(scene, root) {
  const x = -60
  const z = 44
  block(root, 12, 0.3, 8, x, 0, z, '#9a6331', { shadow: false })
  block(root, 7, 1.4, 2.2, x, 0.3, z - 1, '#c98d4b')
  block(root, 7.4, 0.3, 2.6, x, 1.7, z - 1, '#8a5a2b')
  for (let k = 0; k < 8; k++) {
    const slat = block(root, 0.9, 0.25, 3.6, x - 3.15 + k * 0.9, 4.6, z - 1.6, k % 2 ? '#ffffff' : '#ffd21f')
    slat.rotation.x = -0.28
  }
  for (const s of [-1, 1]) block(root, 0.45, 4.6, 0.45, x + s * 3.4, 0.3, z - 2.8, '#6b3a1f')
  const sign = label('WORKSHOP', 0.9, { color: '#ffffff', outline: '#3a1206' })
  sign.position.set(x, 5.4, z + 0.4)
  scene.add(sign)
  const big = label('Workshop', 1.6, { color: '#ffb12e', outline: '#3a1206' })
  big.position.set(x, 8, z - 1)
  scene.add(big)
  // Red tool chest with drawers.
  block(root, 2.2, 2.6, 1.4, x + 5.5, 0.3, z - 2, '#e3262e')
  for (let k = 0; k < 4; k++) block(root, 1.8, 0.1, 0.05, x + 5.5, 0.8 + k * 0.55, z - 1.28, '#ffffff')
  // Big gear sign.
  const gear = new Group()
  gear.position.set(x - 5.5, 3.2, z - 2)
  scene.add(gear)
  const gm = smooth('#ffd21f', { metal: 0.4, rough: 0.35 })
  const hub = new Mesh(new CylinderGeometry(1.2, 1.2, 0.5, 16), gm)
  hub.rotation.x = Math.PI / 2
  gear.add(hub)
  for (let k = 0; k < 8; k++) {
    const tooth = new Mesh(new BoxGeometry(0.5, 0.6, 0.5), gm)
    const a = (k / 8) * Math.PI * 2
    tooth.position.set(Math.cos(a) * 1.35, Math.sin(a) * 1.35, 0)
    tooth.rotation.z = a
    gear.add(tooth)
  }
  block(root, 3.4, 3.6, 0.4, x - 5.5, 0.3, z - 2.4, '#2f6be0')
  // Tools on the bench.
  block(root, 1.4, 0.2, 0.3, x - 1.5, 1.95, z - 1, '#9aa3b8')
  block(root, 0.3, 0.5, 0.3, x - 2.2, 2.0, z - 1, '#6b3a1f')
  block(root, 1.0, 0.6, 0.6, x + 1.5, 1.95, z - 1, '#5a3fd6')
  solidBox(3.6, 1.2, 1.3, x, 1.2, z - 1)
  addSpot({ x, z: z + 1.6, radius: 3, height: 3, text: 'Workshop', action: () => openWindow('workshop') })
  return (dt, t) => (gear.rotation.z = t * 0.6)
}

// --- Trading hub (locked) ---------------------------------------------------------------------
function tradingHub(scene, root) {
  const x = -68
  const z = 8
  // Raised dais with a ramp from the east.
  block(root, 12, 2.4, 14, x, 0, z, '#dcd7f7')
  block(root, 12.4, 0.3, 14.4, x, 2.4, z, '#ffffff')
  for (let i = 0; i < 6; i++) block(root, 1, 0.4 * (i + 1), 8, x + 9.5 - i, 0, z, i % 2 ? '#f4f8ff' : '#5aa8ff')
  solidBox(6, 1.2, 7, x, 1.2, z)
  const ramp = Math.atan2(2.4, 6)
  // Ramp collider.
  addFixed(RAPIER.ColliderDesc.cuboid(3.3, 0.2, 4), { x: x + 7, y: 1.0, z }, { x: 0, y: 0, z: Math.sin(-ramp / 2), w: Math.cos(ramp / 2) })
  // Icy portal frame with chains and a padlock.
  const p = new Group()
  p.position.set(x - 2, 2.7, z)
  p.rotation.y = Math.PI / 2
  scene.add(p)
  const frame = new Mesh(new TorusGeometry(4, 0.7, 10, 32), brick('#bfe6ff', { smooth: true, emissive: '#5fd8ff', emissiveIntensity: 0.4 }))
  frame.position.y = 4.4
  p.add(frame)
  const surf = new Mesh(new CircleGeometry(3.4, 40), portalMaterial('#3f7bff', '#bff3ff', 1.1))
  surf.position.y = 4.4
  p.add(surf)
  const chainMat = smooth('#3b3f4c', { metal: 0.7, rough: 0.35 })
  for (const s of [-1, 1]) {
    for (let k = 0; k < 9; k++) {
      const link = new Mesh(new TorusGeometry(0.26, 0.08, 6, 12), chainMat)
      link.position.set(s * (-3.6 + k * 0.8), 7.8 - k * 0.78, 0.4)
      link.rotation.set(k % 2 ? Math.PI / 2 : 0, 0, s * -0.78)
      p.add(link)
    }
  }
  const lock = new Mesh(new BoxGeometry(1.6, 1.3, 0.6), smooth('#ffd21f', { metal: 0.6, rough: 0.3 }))
  lock.position.set(0, 4.2, 0.7)
  p.add(lock)
  const shackle = new Mesh(new TorusGeometry(0.5, 0.15, 8, 16, Math.PI), lock.material)
  shackle.position.set(0, 4.85, 0.7)
  p.add(shackle)
  // Ice crystals around it.
  for (let k = 0; k < 7; k++) {
    const c = new Mesh(new ConeGeometry(0.5, 2.4, 5), brick('#e9fbff', { smooth: true, emissive: '#9fe8ff', emissiveIntensity: 0.5 }))
    const a = (k / 6) * Math.PI
    c.position.set(Math.cos(a) * 5, 4.4 + Math.sin(a) * 5, -0.3)
    c.rotation.z = a - Math.PI / 2
    p.add(c)
  }
  const sign = label('LOCKED\nRebirth 5', 1.6, { colors: ['#ff4a4a', '#ffffff'] })
  sign.position.set(x + 1, 4.2, z)
  scene.add(sign)
  const t = label('TRADING HUB', 1.0, { color: '#ffffff', outline: '#1d3f9a' })
  t.position.set(x + 1, 2.9, z)
  scene.add(t)
  solidBox(0.8, 5, 4.5, x - 2, 7, z)
  addSpot({ x: x + 2.5, y: 2.4, z, radius: 3.5, height: 3, text: 'Locked: Rebirth 5', action: () => toast('The Trading Hub opens at Rebirth 5', 'bad') })
}

// --- World boss rift + the dark spire (on the terrace) ------------------------------------
function bossRift(scene, root) {
  const x = -54
  const z = -74
  // Jagged dark rocks.
  const rand = mulberry32(11)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const r = 9 + rand() * 3
    const h = 6 + rand() * 12
    const b = block(root, 3 + rand() * 2, h, 3 + rand() * 2, x + Math.cos(a) * r, T, z + Math.sin(a) * r * 0.6 - 3, i % 2 ? '#2a2f45' : '#363c58')
    b.rotation.y = rand() * Math.PI
    if (Math.sin(a) > 0.3) b.scale.y = 0.4 // keep the front low
  }
  block(root, 4, 1.2, 1.4, x + 8, T + 16, z - 6, '#ffd21f')
  // Green swirl portal.
  const surf = new Mesh(new CircleGeometry(6, 48), portalMaterial('#1fbf3a', '#9cff3a', 1.5, '#e9ffd0'))
  surf.position.set(x, T + 8, z - 2)
  scene.add(surf)
  const frame = new Mesh(new TorusGeometry(6.2, 0.6, 8, 40), brick('#2a2f45', { smooth: true, emissive: '#3fff6a', emissiveIntensity: 0.25 }))
  frame.position.copy(surf.position)
  scene.add(frame)
  createEmitter(scene, {
    boxes: [{ x, y: T + 8, z: z - 1.5, sx: 5, sy: 5, sz: 0.4 }],
    count: 60, life: 2, velocity: [0, 0, 1], spread: [0.6, 0.6, 0.6], size: 0.4,
    color: ['#9cff3a', '#3fff6a', '#ffffff'], intensity: 2.4, twinkle: 5, seed: 404,
  })
  // Timer board.
  let left = 9 * 60 + 12
  const board = canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffd21f'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1d2140'
    ctx.fillRect(8, 8, w - 16, h - 16)
    outlinedText(ctx, 'WORLD BOSS', w / 2, 38, 28, '#ffe680', '#10142b', 'center')
    outlinedText(ctx, `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, w / 2, 86, 44, '#ffffff', '#10142b', 'center')
  })
  block(root, 7.4, 4, 0.5, x + 9, T, z + 6, '#1d2140')
  panel(scene, board.tex, 6.6, 3.3, x + 9, T + 2.3, z + 6.3, 0, 0.5)
  addLoop('rift', { x, z })
  addSpot({ x, y: T, z: z + 5, radius: 5, height: 4, text: 'World Boss', action: () => toast(`The World Boss awakens in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`) })
  solidBox(10, 10, 5, x, T + 10, z - 4)
  let acc = 0
  return (dt, t) => {
    surf.rotation.z = -t * 0.3
    acc += dt
    if (acc >= 1) {
      acc = 0
      left = left > 0 ? left - 1 : 15 * 60
      board.draw()
    }
  }
}

function spire(scene, root) {
  const x = -22
  const z = -88
  const D = '#1b1640'
  const N = '#7b3fff'
  for (let i = 0; i < 6; i++) block(root, 12 - i * 1.6, 7, 12 - i * 1.6, x, T + i * 7, z, i % 2 ? '#241d55' : D)
  for (let i = 0; i < 6; i++) {
    for (const s of [-1, 1]) block(root, 0.8, 3.4, 0.3, x + s * 1.6, T + 2 + i * 7, z + (12 - i * 1.6) / 2 + 0.1, brick(N, { smooth: true, emissive: N, emissiveIntensity: 2.2 }))
    block(root, 13 - i * 1.6, 0.4, 13 - i * 1.6, x, T + 7 + i * 7 - 0.2, z, N === '' ? D : '#3a2a8a')
  }
  const tip = new Mesh(new ConeGeometry(2.4, 9, 4), brick(D, { smooth: true }))
  tip.position.set(x, T + 46.5, z)
  tip.rotation.y = Math.PI / 4
  root.add(tip)
  // Big round window + arched door.
  const win = new Mesh(new CircleGeometry(2.4, 32), portalMaterial('#3a10a0', '#c07bff', 1.4))
  win.position.set(x, T + 17, z + 4.45)
  scene.add(win)
  block(root, 4, 6, 0.4, x, T, z + 6.1, brick('#ff2bd6', { smooth: true, emissive: '#c010a0', emissiveIntensity: 1.6 }))
  const t = label('Obsidian Spire', 1.5, { color: '#ff6ad5', outline: '#1b0a3a' })
  t.position.set(x, T + 26, z + 6)
  scene.add(t)
  solidBox(6, 25, 6, x, T + 25, z)
  return (dt, tt) => (win.rotation.z = tt * 0.5)
}

// --- The new egg --------------------------------------------------------------------------
function egg(scene, root) {
  const x = 52
  const z = -34
  cyl(root, 2.6, 0.6, x, 0, z, '#2a1a5a', 28)
  cyl(root, 2.2, 0.3, x, 0.6, z, '#7b3fff', 28)
  const g = new Group()
  g.position.set(x, 3.4, z)
  scene.add(g)
  const shell = new Mesh(new SphereGeometry(1.8, 24, 18), new MeshStandardMaterial({ color: '#3a1a8a', emissive: '#2a0a7a', emissiveIntensity: 0.5, roughness: 0.25 }))
  shell.scale.y = 1.3
  g.add(shell)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const sp = new Mesh(new ConeGeometry(0.35, 1.3, 5), brick('#5ff4ff', { smooth: true, emissive: '#3fe0ff', emissiveIntensity: 1.6 }))
    const yy = (i % 3) * 0.9 - 0.9
    sp.position.set(Math.cos(a) * 1.7, yy, Math.sin(a) * 1.7)
    sp.lookAt(Math.cos(a) * 5, yy * 2, Math.sin(a) * 5)
    sp.rotateX(Math.PI / 2)
    g.add(sp)
  }
  const beam = new Mesh(new CylinderGeometry(2, 2, 8, 20, 1, true), beamMaterial('#9b7bff', 1.4, 0.35))
  beam.position.set(x, 4.6, z)
  scene.add(beam)
  const t = label('NEW!\nNebula Egg\nNew pets inside!', 3, { colors: ['#ffd23a', '#5ff4ff', '#ffffff'] })
  t.position.set(x, 8.6, z)
  scene.add(t)
  createEmitter(scene, {
    boxes: [{ x, y: 3.4, z, sx: 2.4, sy: 2.4, sz: 2.4 }],
    count: 40, life: 2.2, velocity: [0, 0.5, 0], spread: [0.4, 0.4, 0.4], swirl: 1.2, center: [x, 0, z],
    size: 0.35, color: ['#5ff4ff', '#c07bff', '#ffffff'], intensity: 2.6, twinkle: 7, sprite: 'sparkle', seed: 808,
  })
  solidPole(2.6, 6, x, z)
  addSpot({ x: x - 3.6, z, radius: 3, height: 3, text: 'Hatch Eggs', action: () => openWindow('pets') }) // meta/pets.js egg shop
  return (dt, tt) => {
    g.rotation.y = tt * 0.6
    g.position.y = 3.4 + Math.sin(tt * 1.4) * 0.25
  }
}

// --- Scenery: voxel pines, snow drifts, flowers -------------------------------------------
function scenery(scene, root) {
  const rand = mulberry32(2025)
  const pine = (x, y, z, s = 1) => {
    block(root, 0.9 * s, 2 * s, 0.9 * s, x, y, z, '#7a4a22')
    for (let i = 0; i < 4; i++) {
      const w = (4.6 - i * 1.05) * s
      block(root, w, 1.3 * s, w, x, y + (1.6 + i * 1.25) * s, z, i % 2 ? '#2fae3a' : '#3fcf4a')
      block(root, w * 0.8, 0.25 * s, w * 0.8, x, y + (1.6 + i * 1.25 + 1.3) * s, z, '#ffffff')
    }
    block(root, 0.7 * s, 0.7 * s, 0.7 * s, x, y + 7 * s, z, '#ffd21f')
    solidPole(1.0 * s, 6 * s, x, z)
  }
  const spots = [
    [-70, 0, 62], [-70, 0, 28], [70, 0, 62], [70, 0, 22], [-8, 0, 66], [8, 0, 66],
    [-70, T, -60], [70, T, -60], [-34, T, -92], [34, T, -92], [44, T, -86], [-6, T, -90],
    [60, 0, -46], [-60, 0, -46], [-36, 0, 64], [-72, 0, -30],
  ]
  for (const [x, y, z] of spots) pine(x, y, z, 0.8 + rand() * 0.5)
  // Snow drifts against the walls.
  for (let i = 0; i < 24; i++) {
    const side = i % 4
    const t = rand() * 2 - 1
    const x = side < 2 ? t * 70 : side === 2 ? -75 : 75
    const z = side === 0 ? 67 : side === 1 ? -50 + rand() * 5 : t * 50 + 10
    block(root, 2 + rand() * 3, 0.5 + rand() * 0.6, 2 + rand() * 3, x, 0, z, '#f6faff', { shadow: false })
  }
  // Little voxel flowers on the grass.
  for (let i = 0; i < 40; i++) {
    const x = (rand() * 2 - 1) * 70
    const z = -46 + rand() * 110
    if (Math.abs(x) < 20 && z > -20 && z < 18) continue
    if (Math.abs(z - (-2)) < 6 || Math.abs(x) < 5) continue
    block(root, 0.12, 0.5, 0.12, x, 0, z, '#2fae3a', { shadow: false })
    block(root, 0.45, 0.3, 0.45, x, 0.5, z, ['#ff4f7a', '#ffd21f', '#c07bff', '#ffffff'][i % 4], { shadow: false })
  }
}

export function buildAttractions(scene, root) {
  const ups = [
    worldsPortal(scene, root),
    leaderboards(scene, root),
    fireIce(scene, root),
    spinWheel(scene, root),
    boards(scene, root),
    workshop(scene, root),
    bossRift(scene, root),
    spire(scene, root),
    egg(scene, root),
  ]
  raidsBooth(scene, root)
  winterShop(scene, root)
  tradingHub(scene, root)
  scenery(scene, root)
  return (dt, t) => {
    for (const u of ups) u?.(dt, t)
  }
}
