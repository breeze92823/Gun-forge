import { BoxGeometry, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry } from 'three'
import { coloredParts } from './bricks.js'
import { forgedMesh } from '../forge/models.js'
import { state } from '../state.js'

// Procedural toy-brick guns. Each is a list of coloured parts merged into ONE
// vertex-coloured mesh (one draw call). Barrel along +X, grip down, origin at the
// grip, sized in metres for the character's hand (~0.9 m long rifle).
// glow: the colour of the gun's emissive accent (energy cells, sights), or null.

function P() {
  const parts = []
  const api = {
    box(w, h, d, x, y, z, c, rz = 0) {
      const g = new BoxGeometry(w, h, d)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      parts.push([g, c])
      return api
    },
    // Cylinder along X.
    tube(r, len, x, y, z, c, seg = 10, r2 = r) {
      const g = new CylinderGeometry(r2, r, len, seg)
      g.rotateZ(-Math.PI / 2)
      g.translate(x, y, z)
      parts.push([g, c])
      return api
    },
    cone(r, len, x, y, z, c, dir = 1) {
      const g = new ConeGeometry(r, len, 10)
      g.rotateZ(-dir * Math.PI / 2)
      g.translate(x, y, z)
      parts.push([g, c])
      return api
    },
    ball(r, x, y, z, c) {
      const g = new SphereGeometry(r, 10, 8)
      g.translate(x, y, z)
      parts.push([g, c])
      return api
    },
    ring(r, t, x, y, z, c) {
      const g = new TorusGeometry(r, t, 6, 14)
      g.rotateY(Math.PI / 2)
      g.translate(x, y, z)
      parts.push([g, c])
      return api
    },
    parts,
  }
  return api
}

const BUILDERS = {
  // The player's starter blaster: chunky blue/grey pistol.
  starter(p) {
    p.box(0.42, 0.16, 0.12, 0.12, 0.12, 0, '#3f6fd8')
      .box(0.36, 0.06, 0.13, 0.12, 0.22, 0, '#2a3550')
      .tube(0.045, 0.22, 0.42, 0.13, 0, '#2a3550')
      .box(0.11, 0.24, 0.1, -0.02, -0.04, 0, '#2a3550', 0.18)
      .box(0.05, 0.05, 0.05, 0.28, 0.27, 0, '#7fe8ff')
      .box(0.08, 0.04, 0.14, 0.04, 0.02, 0, '#5f8ff0')
  },
  // Radish Blaster (the free gun): a fat pink-red radish tube with leafy fins.
  radish(p) {
    p.tube(0.13, 0.55, 0.25, 0.14, 0, '#ff4f7a', 12, 0.16)
      .cone(0.13, 0.22, 0.63, 0.14, 0, '#ffe0ea')
      .tube(0.03, 0.12, 0.8, 0.14, 0, '#ffffff')
      .box(0.08, 0.22, 0.08, 0.02, -0.04, 0, '#6b3a1f', 0.12)
      .box(0.22, 0.05, 0.05, -0.08, 0.22, 0.06, '#3fcf4a', 0.5)
      .box(0.24, 0.05, 0.05, -0.1, 0.18, -0.06, '#2fb83c', 0.3)
      .box(0.2, 0.05, 0.05, -0.08, 0.28, 0, '#56e060', 0.8)
      .box(0.1, 0.06, 0.06, 0.3, 0.32, 0, '#3fcf4a')
  },
  // Peppermint AR: white body with red stripes, green sight.
  candy(p) {
    p.box(0.6, 0.15, 0.1, 0.2, 0.14, 0, '#ffffff')
    for (let i = 0; i < 5; i++) p.box(0.04, 0.155, 0.105, -0.04 + i * 0.12, 0.14, 0, '#e8202f')
    p.tube(0.035, 0.36, 0.68, 0.16, 0, '#ffffff')
      .ring(0.045, 0.015, 0.6, 0.16, 0, '#e8202f')
      .ring(0.045, 0.015, 0.74, 0.16, 0, '#e8202f')
      .box(0.3, 0.12, 0.08, -0.25, 0.1, 0, '#ffffff')
      .box(0.06, 0.125, 0.085, -0.3, 0.1, 0, '#e8202f')
      .box(0.08, 0.22, 0.08, 0.02, -0.02, 0, '#e8202f', 0.2)
      .box(0.07, 0.2, 0.07, 0.24, 0.0, 0, '#ffffff', -0.15)
      .box(0.14, 0.05, 0.06, 0.2, 0.25, 0, '#2fc84a')
  },
  // Lava Launcher: black drum + glowing orange cells.
  magma(p) {
    p.tube(0.12, 0.5, 0.25, 0.15, 0, '#2b2326', 12)
      .tube(0.09, 0.2, 0.6, 0.15, 0, '#3c3034', 12)
      .ring(0.125, 0.03, 0.12, 0.15, 0, '#ff8a1a')
      .ring(0.125, 0.03, 0.34, 0.15, 0, '#ff8a1a')
      .box(0.1, 0.24, 0.09, 0.0, -0.04, 0, '#3c3034', 0.15)
      .box(0.28, 0.1, 0.08, -0.22, 0.12, 0, '#2b2326')
      .box(0.12, 0.06, 0.18, 0.3, 0.3, 0, '#ffb02e')
      .ball(0.06, 0.72, 0.15, 0, '#ffcf4a')
  },
  // Glacier Minigun: six blue barrels around a frosty core.
  ice(p) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      p.tube(0.025, 0.5, 0.5, 0.15 + Math.sin(a) * 0.06, Math.cos(a) * 0.06, '#bfefff')
    }
    p.tube(0.1, 0.3, 0.12, 0.15, 0, '#2c8fe0', 12)
      .ring(0.09, 0.02, 0.62, 0.15, 0, '#7fe8ff')
      .ring(0.09, 0.02, 0.4, 0.15, 0, '#7fe8ff')
      .box(0.09, 0.22, 0.08, -0.06, -0.04, 0, '#1d4f9a', 0.15)
      .box(0.2, 0.08, 0.16, -0.1, 0.28, 0, '#e9fbff')
      .cone(0.05, 0.14, -0.06, 0.38, 0.0, '#bfefff', -1)
  },
  // Aurora Rifle: sleek teal with crystal wings.
  aurora(p) {
    p.box(0.62, 0.12, 0.09, 0.2, 0.14, 0, '#1d3f7a')
      .box(0.5, 0.04, 0.1, 0.22, 0.21, 0, '#3fe0ff')
      .tube(0.03, 0.34, 0.66, 0.15, 0, '#bff3ff')
      .box(0.26, 0.11, 0.07, -0.24, 0.1, 0, '#1d3f7a')
      .box(0.08, 0.22, 0.08, 0.0, -0.02, 0, '#1d3f7a', 0.2)
      .box(0.26, 0.04, 0.02, 0.1, 0.3, 0.08, '#c8f6ff', 0.6)
      .box(0.26, 0.04, 0.02, 0.1, 0.3, -0.08, '#c8f6ff', 0.6)
      .box(0.2, 0.03, 0.02, 0.0, 0.32, 0.1, '#a8e8ff', 0.9)
      .box(0.2, 0.03, 0.02, 0.0, 0.32, -0.1, '#a8e8ff', 0.9)
  },
  // Nightwing: dark purple with gold trim.
  void(p) {
    p.box(0.64, 0.14, 0.1, 0.2, 0.14, 0, '#2a1450')
      .box(0.6, 0.03, 0.105, 0.2, 0.2, 0, '#ffcf3a')
      .tube(0.035, 0.36, 0.68, 0.15, 0, '#5a2ab0')
      .cone(0.06, 0.12, 0.9, 0.15, 0, '#c07bff')
      .box(0.3, 0.12, 0.08, -0.26, 0.1, 0, '#2a1450')
      .box(0.08, 0.24, 0.08, 0.0, -0.03, 0, '#3b1f6e', 0.2)
      .box(0.12, 0.2, 0.02, 0.06, 0.32, 0.07, '#7b3fff', -0.4)
      .box(0.12, 0.2, 0.02, 0.06, 0.32, -0.07, '#7b3fff', -0.4)
  },
  // Ember Viper (limited): purple with gold scales.
  viper(p) {
    p.box(0.66, 0.14, 0.1, 0.2, 0.14, 0, '#6a2bd6')
    for (let i = 0; i < 6; i++) p.box(0.05, 0.05, 0.11, -0.06 + i * 0.1, 0.2, 0, '#ffcf3a')
    p.tube(0.035, 0.4, 0.7, 0.15, 0, '#3a1580')
      .cone(0.05, 0.1, 0.94, 0.15, 0, '#ffcf3a')
      .box(0.3, 0.12, 0.08, -0.27, 0.1, 0, '#6a2bd6')
      .box(0.08, 0.24, 0.08, 0.0, -0.03, 0, '#3a1580', 0.2)
      .box(0.1, 0.12, 0.09, 0.3, 0.02, 0, '#ffcf3a')
  },
  // Crown Hornet (limited): gold and black stripes, stinger tip.
  hornet(p) {
    p.box(0.6, 0.15, 0.1, 0.2, 0.14, 0, '#ffc21a')
    for (let i = 0; i < 4; i++) p.box(0.05, 0.155, 0.105, 0.0 + i * 0.13, 0.14, 0, '#1b1b22')
    p.tube(0.03, 0.3, 0.64, 0.15, 0, '#1b1b22')
      .cone(0.05, 0.18, 0.88, 0.15, 0, '#ffe680')
      .box(0.28, 0.12, 0.08, -0.25, 0.1, 0, '#1b1b22')
      .box(0.08, 0.22, 0.08, 0.0, -0.02, 0, '#1b1b22', 0.2)
      .box(0.18, 0.02, 0.2, 0.1, 0.26, 0, '#bfe9ff')
  },
}

export const GUN_GLOW = { starter: '#7fe8ff', radish: null, candy: null, magma: '#ff8a1a', ice: '#7fe8ff', aurora: '#3fe0ff', void: '#c07bff', viper: '#ffcf3a', hornet: null }

export function gunMesh(kind = 'starter', scale = 1) {
  // Forged guns ('f-...') are built from their saved spec (forge/models.js).
  if (typeof kind === 'string' && kind.startsWith('f-')) {
    const spec = state.forged.find((g) => g.id === kind)
    if (spec) return forgedMesh(spec, scale)
    kind = 'starter'
  }
  const p = P()
  ;(BUILDERS[kind] ?? BUILDERS.starter)(p)
  const m = coloredParts(p.parts, { roughness: 0.35, metalness: 0.15 })
  m.scale.setScalar(scale)
  m.userData.muzzle = { starter: 0.55, radish: 0.88, candy: 0.88, magma: 0.78, ice: 0.76, aurora: 0.84, void: 0.98, viper: 1.0, hornet: 0.98 }[kind] ?? 0.6
  return m
}
