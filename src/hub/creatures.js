import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
} from 'three'
import { coloredParts } from './bricks.js'
import { iceMaterial } from '../fx/shaders.js'
import { createEmitter } from '../fx/particles.js'

// The training dummies, one builder per kind. Each returns
//   { group, mats (flashed white on a hit), height (aim point), idle(t), extra? }
// Static parts are merged into one vertex-coloured mesh per creature (one draw call);
// only the parts that move on their own (lids, eyes, cloud bolts) are separate.

function parts() {
  const list = []
  const add = (geo, col, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    geo.scale(sx, sy, sz)
    if (rx) geo.rotateX(rx)
    if (ry) geo.rotateY(ry)
    if (rz) geo.rotateZ(rz)
    geo.translate(x, y, z)
    list.push([geo, col])
  }
  return {
    list,
    box: (w, h, d, x, y, z, c, rx, ry, rz) => add(new BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz),
    ball: (r, x, y, z, c, sx = 1, sy = 1, sz = 1, seg = 16) => add(new SphereGeometry(r, seg, Math.max(8, seg * 0.7)), c, x, y, z, 0, 0, 0, sx, sy, sz),
    cyl: (r1, r2, h, x, y, z, c, rx = 0, rz = 0, seg = 14) => add(new CylinderGeometry(r1, r2, h, seg), c, x, y, z, rx, 0, rz),
    cone: (r, h, x, y, z, c, rx = 0, rz = 0, seg = 10) => add(new ConeGeometry(r, h, seg), c, x, y, z, rx, 0, rz),
    torus: (r, t, x, y, z, c, rx = 0) => add(new TorusGeometry(r, t, 8, 20), c, x, y, z, rx),
    mesh: (opts) => coloredParts(list, opts),
  }
}

// Cartoon eyes on a +z face: white sclera, black pupil, a white glint.
function eyes(p, x, y, z, r, gap, angry = false, iris = '#10142b') {
  for (const s of [-1, 1]) {
    p.ball(r, x + s * gap, y, z, '#ffffff', 1, 1, 0.55)
    p.ball(r * 0.55, x + s * gap, y - r * 0.1, z + r * 0.42, iris, 1, 1, 0.5)
    p.ball(r * 0.18, x + s * gap + r * 0.2, y + r * 0.15, z + r * 0.62, '#ffffff', 1, 1, 0.4)
    if (angry) p.box(r * 2.2, r * 0.4, r * 0.4, x + s * gap, y + r * 1.05, z + r * 0.3, '#10142b', 0, 0, s * 0.45)
  }
}

function targetTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const ctx = c.getContext('2d')
  const rings = ['#e8202f', '#ffffff', '#e8202f', '#ffffff', '#e8202f']
  rings.forEach((col, i) => {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(128, 128, 126 - i * 25, 0, Math.PI * 2)
    ctx.fill()
  })
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const BUILD = {
  target() {
    const g = new Group()
    const p = parts()
    p.cyl(0.12, 0.14, 2.6, 0, 1.3, 0, '#3b3f4c')
    p.cyl(0.9, 1.0, 0.25, 0, 0.12, 0, '#3b3f4c', 0, 0, 16)
    p.cyl(1.4, 1.4, 0.2, 0, 2.9, -0.12, '#f4f4f4', Math.PI / 2, 0, 28)
    const m = p.mesh()
    g.add(m)
    const face = new Mesh(new CircleGeometry(1.3, 32), new MeshStandardMaterial({ map: targetTexture(), roughness: 0.6 }))
    face.position.set(0, 2.9, 0.0)
    g.add(face)
    return { group: g, mats: [m.material, face.material], height: 2.9, idle: () => {} }
  },
  scarecrow() {
    const g = new Group()
    const p = parts()
    p.cyl(0.14, 0.16, 3.4, 0, 1.7, -0.2, '#7a4a22')
    p.box(3.4, 0.24, 0.24, 0, 2.7, -0.2, '#7a4a22')
    p.box(1.3, 1.5, 0.8, 0, 2.2, 0, '#d9b36a')
    p.box(1.34, 0.18, 0.84, 0, 1.6, 0, '#8a5a2b')
    p.box(1.1, 0.4, 0.5, -1.2, 2.7, 0, '#c99a52')
    p.box(1.1, 0.4, 0.5, 1.2, 2.7, 0, '#c99a52')
    p.cyl(0.42, 0.42, 0.06, 0, 2.25, 0.42, '#ffffff', Math.PI / 2, 0, 20)
    p.cyl(0.3, 0.3, 0.07, 0, 2.25, 0.43, '#e8202f', Math.PI / 2, 0, 20)
    p.cyl(0.14, 0.14, 0.08, 0, 2.25, 0.44, '#ffffff', Math.PI / 2, 0, 16)
    p.ball(0.62, 0, 3.45, 0, '#e6c88a')
    for (const s of [-1, 1]) {
      p.box(0.32, 0.08, 0.08, s * 0.24, 3.55, 0.56, '#10142b', 0, 0, 0.8)
      p.box(0.32, 0.08, 0.08, s * 0.24, 3.55, 0.56, '#10142b', 0, 0, -0.8)
    }
    p.box(0.5, 0.06, 0.06, 0, 3.22, 0.58, '#10142b')
    p.cyl(1.0, 1.0, 0.08, 0, 3.95, 0, '#e8c24a', 0, 0, 20)
    p.cone(0.5, 0.8, 0, 4.35, 0, '#e8c24a')
    for (let i = 0; i < 6; i++) p.box(0.06, 0.35, 0.06, -0.5 + i * 0.2, 1.3, 0.25, '#f0d27a', 0, 0, (i - 2.5) * 0.15)
    const m = p.mesh()
    g.add(m)
    return { group: g, mats: [m.material], height: 2.6, idle: (t) => (m.rotation.z = Math.sin(t * 1.3) * 0.03) }
  },
  jelly() {
    const g = new Group()
    const p = parts()
    p.ball(1.7, 0, 1.25, 0, '#9a4fe6', 1, 0.75, 1, 24)
    p.ball(1.2, 0, 1.9, 0, '#b77bff', 0.9, 0.5, 0.9, 18)
    eyes(p, 0, 1.5, 1.35, 0.36, 0.55)
    p.ball(0.18, 0, 1.0, 1.6, '#5a1f9a', 1.6, 0.6, 0.6)
    p.cyl(0.75, 0.62, 0.45, 0, 2.55, 0, '#ffcf3a', 0, 0, 12)
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2
      p.cone(0.16, 0.45, Math.sin(a) * 0.62, 2.95, Math.cos(a) * 0.62, '#ffcf3a')
      p.ball(0.09, Math.sin(a) * 0.7, 2.6, Math.cos(a) * 0.7, i % 2 ? '#e8202f' : '#3fe0ff')
    }
    const body = p.mesh({ roughness: 0.2 })
    g.add(body)
    const puddle = new Mesh(new CircleGeometry(2.4, 24), new MeshStandardMaterial({ color: '#c06bff', roughness: 0.15, transparent: true, opacity: 0.7 }))
    puddle.rotation.x = -Math.PI / 2
    puddle.position.y = 0.03
    g.add(puddle)
    return {
      group: g, mats: [body.material], height: 1.6,
      idle: (t) => {
        const s = Math.sin(t * 3.2)
        body.scale.set(1 + s * 0.05, 1 - s * 0.06, 1 + s * 0.05)
      },
    }
  },
  frost() {
    const g = new Group()
    const p = parts()
    p.box(1.0, 1.1, 0.7, 0, 1.0, 0, '#5bbf4a')
    p.box(1.05, 0.3, 0.75, 0, 0.55, 0, '#6b3a1f')
    p.ball(0.62, 0, 2.0, 0, '#6fd85a')
    for (const s of [-1, 1]) {
      p.cone(0.18, 0.7, s * 0.75, 2.15, 0, '#6fd85a', 0, -s * 1.3)
      p.box(0.3, 0.9, 0.3, s * 0.68, 1.05, 0, '#5bbf4a', 0, 0, s * 0.4)
      p.box(0.32, 0.5, 0.32, s * 0.25, 0.25, 0, '#3f8a30')
    }
    eyes(p, 0, 2.1, 0.5, 0.17, 0.24, true, '#e8202f')
    p.box(0.4, 0.08, 0.05, 0, 1.78, 0.58, '#10142b')
    const m = p.mesh()
    g.add(m)
    const ice = new Mesh(new BoxGeometry(2.8, 3.4, 2.4), iceMaterial('#bfefff'))
    ice.position.y = 1.7
    ice.renderOrder = 5
    g.add(ice)
    const frost = new Mesh(new BoxGeometry(3.0, 0.3, 2.6), new MeshStandardMaterial({ color: '#e9fbff', roughness: 0.3 }))
    frost.position.y = 0.15
    g.add(frost)
    return { group: g, mats: [m.material], height: 1.8, idle: (t) => (m.rotation.y = Math.sin(t * 0.7) * 0.15), emit: { color: ['#dff6ff', '#ffffff'], y: 3.4, kind: 'frost' } }
  },
  magma() {
    const g = new Group()
    const p = parts()
    p.ball(1.35, 0, 2.1, 0, '#d8251c', 1, 1, 1, 20)
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2
      const b = (i % 3) * 0.6 - 0.6
      p.cone(0.28, 0.8, Math.cos(a) * 1.35 * Math.cos(b), 2.1 + Math.sin(b) * 1.35, Math.sin(a) * 1.35 * Math.cos(b), '#5a0a08', Math.sin(a) * 1.57, -Math.cos(a) * 1.57 * Math.cos(b))
    }
    eyes(p, 0, 2.35, 1.1, 0.3, 0.45, true, '#ffcf3a')
    p.box(0.9, 0.22, 0.2, 0, 1.75, 1.25, '#3a0503')
    for (let i = 0; i < 4; i++) p.cone(0.08, 0.2, -0.3 + i * 0.2, 1.84, 1.33, '#ffffff', Math.PI, 0)
    const m = p.mesh({ emissive: '#5a0a00', emissiveIntensity: 0.5 })
    g.add(m)
    const ring = new Mesh(new TorusGeometry(1.9, 0.07, 6, 40), new MeshStandardMaterial({ color: '#ffb02e', emissive: '#ff7a1a', emissiveIntensity: 2.5 }))
    ring.position.y = 2.1
    g.add(ring)
    return {
      group: g, mats: [m.material], height: 2.1,
      idle: (t) => {
        m.position.y = Math.sin(t * 2) * 0.15
        ring.rotation.x = Math.PI / 2 + Math.sin(t) * 0.4
        ring.rotation.y = t * 1.2
      },
      emit: { color: ['#ff6a1a', '#ffb02e', '#ffd86a'], y: 2.1, kind: 'fire' },
    }
  },
  skull() {
    const g = new Group()
    const p = parts()
    p.ball(1.25, 0, 2.6, 0, '#f2f4f8', 1, 0.95, 1, 18)
    p.box(1.6, 0.8, 1.4, 0, 1.6, 0.15, '#e6e9f0')
    for (const s of [-1, 1]) p.ball(0.36, s * 0.45, 2.55, 1.05, '#0d1a2a', 1, 1.15, 0.5)
    p.cone(0.18, 0.3, 0, 2.05, 1.2, '#0d1a2a', Math.PI, 0, 3)
    for (let i = 0; i < 5; i++) p.box(0.22, 0.32, 0.12, -0.5 + i * 0.25, 1.55, 0.87, '#ffffff')
    p.box(1.4, 0.08, 0.1, 0, 1.38, 0.86, '#0d1a2a')
    const m = p.mesh()
    g.add(m)
    const glowMat = new MeshStandardMaterial({ color: '#5ff4ff', emissive: '#3fe0ff', emissiveIntensity: 3 })
    for (const s of [-1, 1]) {
      const e = new Mesh(new SphereGeometry(0.16, 10, 8), glowMat)
      e.position.set(s * 0.45, 2.55, 1.2)
      g.add(e)
    }
    return { group: g, mats: [m.material], height: 2.3, idle: (t) => (g.children[0].rotation.y = Math.sin(t * 0.9) * 0.2), emit: { color: ['#5ff4ff', '#bff9ff'], y: 2.6, kind: 'wisp' } }
  },
  storm() {
    const g = new Group()
    const p = parts()
    for (const [x, y, z, r] of [[0, 2.6, 0, 1.3], [-1.2, 2.3, 0.1, 0.95], [1.2, 2.3, 0.1, 1.0], [-0.6, 3.3, -0.2, 0.9], [0.7, 3.2, -0.2, 0.85], [0, 2.1, 0.4, 0.9]]) p.ball(r, x, y, z, '#e8ecf6', 1, 0.85, 1, 16)
    eyes(p, 0, 2.6, 1.15, 0.24, 0.42, true)
    p.box(0.5, 0.08, 0.08, 0, 2.15, 1.28, '#10142b')
    const m = p.mesh()
    g.add(m)
    const bolt = new Group()
    const boltMat = new MeshStandardMaterial({ color: '#fff36a', emissive: '#ffe600', emissiveIntensity: 3 })
    for (const [x, y, rz] of [[0.1, 1.2, 0.4], [-0.15, 0.6, -0.4], [0.08, 0.05, 0.4]]) {
      const s = new Mesh(new BoxGeometry(0.18, 0.7, 0.1), boltMat)
      s.position.set(x, y, 0.3)
      s.rotation.z = rz
      bolt.add(s)
    }
    g.add(bolt)
    return {
      group: g, mats: [m.material], height: 2.6,
      idle: (t) => {
        m.position.y = Math.sin(t * 1.5) * 0.2
        bolt.visible = Math.sin(t * 7.3) > 0.6 && Math.sin(t * 2.1) > 0
      },
    }
  },
  pumpkin() {
    const g = new Group()
    const p = parts()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      p.ball(0.95, Math.cos(a) * 0.55, 1.6, Math.sin(a) * 0.55, i % 2 ? '#ff8a1a' : '#f07510', 0.75, 1, 0.75, 14)
    }
    p.cyl(0.14, 0.2, 0.6, 0, 2.7, 0, '#3f7a2a')
    p.box(0.9, 0.08, 0.5, 0.45, 2.55, 0, '#4fae3a', 0, 0, -0.4)
    // Carved face (glowing inside).
    for (const s of [-1, 1]) p.cone(0.26, 0.4, s * 0.42, 1.85, 1.1, '#ffe24a', Math.PI / 2, 0, 3)
    p.box(1.0, 0.24, 0.1, 0, 1.25, 1.18, '#ffe24a')
    for (let i = 0; i < 3; i++) p.box(0.16, 0.12, 0.12, -0.32 + i * 0.32, 1.42, 1.18, '#ffe24a')
    const m = p.mesh({ emissive: '#2a0a00', emissiveIntensity: 0.3 })
    g.add(m)
    return { group: g, mats: [m.material], height: 1.7, idle: (t) => (m.rotation.y = Math.sin(t * 1.1) * 0.12), emit: { color: ['#b06bff', '#ff8a1a'], y: 2.2, kind: 'wisp' } }
  },
  mimic() {
    const g = new Group()
    const p = parts()
    p.box(3, 1.6, 2.2, 0, 0.8, 0, '#a5662b')
    p.box(3.1, 0.25, 2.3, 0, 0.2, 0, '#ffcf3a')
    for (const s of [-1, 1]) p.box(0.25, 1.6, 2.3, s * 1.4, 0.8, 0, '#ffcf3a')
    for (let i = 0; i < 7; i++) p.cone(0.14, 0.4, -1.2 + i * 0.4, 1.75, 1.0, '#ffffff', 0, 0, 3)
    p.box(1.2, 0.2, 1.4, 0, 1.55, 0.2, '#e8406a')
    const m = p.mesh()
    g.add(m)
    const lid = new Group()
    lid.position.set(0, 1.6, -1.1)
    g.add(lid)
    const lp = parts()
    lp.box(3, 0.9, 2.2, 0, 0.45, 1.1, '#b8742f')
    lp.box(3.1, 0.25, 2.3, 0, 0.9, 1.1, '#ffcf3a')
    for (let i = 0; i < 7; i++) lp.cone(0.14, 0.4, -1.2 + i * 0.4, -0.15, 2.1, '#ffffff', Math.PI, 0, 3)
    eyes(lp, 0, 0.6, 2.25, 0.3, 0.6, true, '#e8202f')
    const lm = lp.mesh()
    lid.add(lm)
    return {
      group: g, mats: [m.material, lm.material], height: 1.4,
      idle: (t) => (lid.rotation.x = -0.25 - Math.max(0, Math.sin(t * 2.4)) * 0.45),
      emit: { color: ['#ffe680', '#ffffff'], y: 2.2, kind: 'sparkle' },
    }
  },
  eye() {
    const g = new Group()
    const p = parts()
    p.ball(1.6, 0, 0, 0, '#f6f2ff', 1, 1, 1, 24)
    p.ball(0.85, 0, 0, 1.15, '#8a2be2', 1, 1, 0.45)
    p.ball(0.42, 0, 0, 1.45, '#10142b', 1, 1, 0.4)
    p.ball(0.15, 0.25, 0.25, 1.6, '#ffffff', 1, 1, 0.4)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      p.cone(0.18, 0.9, Math.cos(a) * 1.55, Math.sin(a) * 1.55, -0.6, '#5a2ab0', 0, a - Math.PI / 2)
    }
    const m = p.mesh({ roughness: 0.25 })
    m.position.y = 3
    g.add(m)
    return { group: g, mats: [m.material], height: 3, idle: (t) => { m.position.y = 3 + Math.sin(t * 1.3) * 0.3; m.rotation.y = Math.sin(t * 0.7) * 0.4; m.rotation.x = Math.sin(t * 0.5) * 0.2 }, emit: { color: ['#d6b3ff', '#ff6ad5'], y: 3, kind: 'sparkle' } }
  },
  shroom() {
    const g = new Group()
    const p = parts()
    p.cyl(0.7, 0.9, 2.2, 0, 1.1, 0, '#f4e9d8', 0, 0, 16)
    eyes(p, 0, 1.5, 0.75, 0.2, 0.3)
    p.ball(2.0, 0, 2.6, 0, '#ff4f9a', 1, 0.6, 1, 22)
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      p.ball(0.28, Math.cos(a) * 1.3, 3.15, Math.sin(a) * 1.3, '#ffffff', 1, 0.5, 1)
    }
    p.ball(0.35, 0, 3.75, 0, '#ffffff', 1, 0.5, 1)
    const m = p.mesh({ emissive: '#5a0a3a', emissiveIntensity: 0.4 })
    g.add(m)
    return { group: g, mats: [m.material], height: 2, idle: (t) => (m.scale.y = 1 + Math.sin(t * 2.2) * 0.04), emit: { color: ['#7bffb0', '#ff9ae0'], y: 2.8, kind: 'spore' } }
  },
  saucer() {
    const g = new Group()
    const p = parts()
    p.cyl(2.2, 1.4, 0.5, 0, 3.2, 0, '#a8b2c8', 0, 0, 24)
    p.cyl(1.4, 2.2, 0.35, 0, 2.78, 0, '#7d879e', 0, 0, 24)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      p.ball(0.16, Math.cos(a) * 1.85, 3.15, Math.sin(a) * 1.85, i % 2 ? '#3fff8a' : '#fff36a')
    }
    p.ball(0.55, 0, 3.75, 0, '#3fcf4a')
    eyes(p, 0, 3.8, 0.4, 0.15, 0.2)
    const m = p.mesh({ metalness: 0.4, roughness: 0.3 })
    g.add(m)
    const dome = new Mesh(new SphereGeometry(1.05, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new MeshStandardMaterial({ color: '#9ff7ff', transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }))
    dome.position.y = 3.42
    g.add(dome)
    const beam = new Mesh(new ConeGeometry(1.6, 2.6, 24, 1, true), new MeshStandardMaterial({ color: '#7bffb0', emissive: '#3fff8a', emissiveIntensity: 1.2, transparent: true, opacity: 0.22, depthWrite: false }))
    beam.position.y = 1.4
    g.add(beam)
    return { group: g, mats: [m.material], height: 3.2, idle: (t) => { g.children[0].rotation.y = t * 1.5; g.children[0].position.y = Math.sin(t * 1.6) * 0.2; dome.position.y = 3.42 + g.children[0].position.y } }
  },
  golem() {
    const g = new Group()
    const p = parts()
    const gold = '#ffc21a'
    const dark = '#c98a10'
    p.box(2.6, 2.2, 1.6, 0, 3.2, 0, gold)
    p.box(1.8, 1.4, 1.4, 0, 4.9, 0, gold)
    p.box(2.0, 0.3, 1.5, 0, 5.7, 0, dark)
    p.box(2.8, 0.5, 1.8, 0, 2.0, 0, dark)
    for (const s of [-1, 1]) {
      p.box(0.9, 2.6, 0.9, s * 1.85, 3.0, 0, gold)
      p.box(1.1, 0.8, 1.1, s * 1.85, 1.5, 0, dark)
      p.box(1.0, 1.9, 1.0, s * 0.65, 0.95, 0, gold)
      p.box(0.34, 0.24, 0.1, s * 0.4, 5.0, 0.72, '#5ff4ff')
    }
    p.box(1.2, 0.5, 0.2, 0, 3.4, 0.82, '#e8202f')
    const m = p.mesh({ metalness: 0.65, roughness: 0.28 })
    g.add(m)
    return { group: g, mats: [m.material], height: 3.4, idle: (t) => (m.rotation.y = Math.sin(t * 0.4) * 0.08), emit: { color: ['#ffe680', '#ffffff'], y: 3.5, kind: 'sparkle' } }
  },
}

export function buildCreature(kind, scene, x, y, z) {
  const c = (BUILD[kind] ?? BUILD.target)()
  c.group.position.set(x, y, z)
  c.group.traverse((o) => {
    if (o.isMesh) o.castShadow = true
  })
  scene.add(c.group)
  if (c.emit) {
    const e = c.emit
    const cfg = {
      fire: { count: 60, life: 1.2, velocity: [0, 2.6, 0], spread: [0.8, 0.6, 0.8], size: 0.5, grow: 0.3, intensity: 2.8 },
      frost: { count: 30, life: 2.6, velocity: [0, 0.6, 0], spread: [0.6, 0.3, 0.6], size: 0.3, intensity: 1.6, sprite: 'flake', twinkle: 3 },
      wisp: { count: 26, life: 2.2, velocity: [0, 1.0, 0], spread: [0.5, 0.4, 0.5], size: 0.35, grow: 0.4, intensity: 2.4 },
      sparkle: { count: 24, life: 2.0, velocity: [0, 0.8, 0], spread: [0.6, 0.5, 0.6], size: 0.35, intensity: 2.4, sprite: 'sparkle', twinkle: 8 },
      spore: { count: 36, life: 3.2, velocity: [0, 0.7, 0], spread: [0.7, 0.3, 0.7], size: 0.25, intensity: 2.2, twinkle: 5 },
    }[e.kind]
    createEmitter(scene, { boxes: [{ x, y: y + e.y, z, sx: 1.2, sy: 0.6, sz: 1.2 }], color: e.color, seed: Math.round(x * 13 + z), ...cfg })
  }
  return c
}
