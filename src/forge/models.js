import {
  AmbientLight,
  Box3,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  OctahedronGeometry,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { coloredParts } from '../hub/bricks.js'
import { mulberry32 } from '../textures.js'
import { ORE, RARITIES } from './data.js'

// Procedural forged guns. A gun is built from its saved spec (type, rarity, ore, seed), so the same
// gun always looks the same: body in the ore's colour, trim in the rarity colour, glowing parts
// (an HDR child mesh, so bloom picks it up) from Rare up, fins from Legendary, crystals on Exotic.
// Same frame as hub/guns.js: barrel along +X, grip down, origin at the grip.

const DARK = '#1b2033'
const tmp = new Color()
const shade = (hex, k) => '#' + tmp.set(hex).multiplyScalar(k).getHexString()

function builder() {
  const parts = []
  const glow = []
  const api = {
    box(w, h, d, x, y, z, c, rz = 0, list = parts) {
      const g = new BoxGeometry(w, h, d)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
    tube(r, len, x, y, z, c, seg = 10, r2 = r, list = parts) {
      const g = new CylinderGeometry(r2, r, len, seg)
      g.rotateZ(-Math.PI / 2)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
    cone(r, len, x, y, z, c, list = parts) {
      const g = new ConeGeometry(r, len, 10)
      g.rotateZ(-Math.PI / 2)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
    gem(r, x, y, z, c, list = glow) {
      const g = new OctahedronGeometry(r)
      g.scale(1, 1.6, 1)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
    glowBox(w, h, d, x, y, z, rz = 0) {
      return api.box(w, h, d, x, y, z, '#fff', rz, glow)
    },
    parts,
    glow,
  }
  return api
}

// Each builder returns the muzzle x.
const SHAPES = {
  pistol(p, c, rnd) {
    const L = 0.4 + rnd() * 0.08
    p.box(L, 0.15, 0.12, 0.12, 0.12, 0, c.body)
      .box(L * 0.92, 0.06, 0.125, 0.12, 0.21, 0, c.dark)
      .tube(0.045, 0.16, 0.12 + L / 2 + 0.06, 0.13, 0, c.dark)
      .box(0.11, 0.25, 0.1, -0.02, -0.04, 0, c.dark, 0.2)
      .box(0.08, 0.07, 0.13, 0.22, 0.1, 0, c.trim)
      .box(0.06, 0.05, 0.13, -0.02, 0.0, 0, c.trim, 0.2)
      .box(0.04, 0.05, 0.05, 0.12 + L / 2 - 0.04, 0.26, 0, c.trim)
    if (c.glow) p.glowBox(L * 0.5, 0.025, 0.13, 0.12, 0.165, 0)
    return 0.12 + L / 2 + 0.16
  },
  smg(p, c, rnd) {
    const L = 0.5 + rnd() * 0.1
    p.box(L, 0.15, 0.11, 0.18, 0.13, 0, c.body)
      .box(L * 0.8, 0.05, 0.115, 0.16, 0.22, 0, c.dark)
      .tube(0.035, 0.2, 0.18 + L / 2 + 0.08, 0.13, 0, c.dark)
      .box(0.08, 0.26, 0.07, 0.26, -0.06, 0, c.trim, -0.12)
      .box(0.09, 0.22, 0.09, 0.0, -0.03, 0, c.dark, 0.2)
      .box(0.22, 0.05, 0.05, -0.2, 0.12, 0, c.dark)
      .box(0.05, 0.12, 0.08, -0.31, 0.09, 0, c.dark)
    if (c.glow) p.glowBox(0.05, 0.2, 0.075, 0.26, -0.05, 0, -0.12)
    return 0.18 + L / 2 + 0.18
  },
  rifle(p, c, rnd) {
    const L = 0.6 + rnd() * 0.1
    p.box(L, 0.14, 0.1, 0.2, 0.14, 0, c.body)
      .box(L * 0.7, 0.05, 0.105, 0.24, 0.22, 0, c.trim)
      .tube(0.032, 0.36, 0.2 + L / 2 + 0.16, 0.15, 0, c.dark)
      .box(0.3, 0.12, 0.08, -0.26, 0.1, 0, c.body)
      .box(0.07, 0.14, 0.085, -0.38, 0.08, 0, c.dark)
      .box(0.08, 0.22, 0.08, 0.0, -0.02, 0, c.dark, 0.2)
      .box(0.07, 0.2, 0.06, 0.2, -0.02, 0, c.dark, -0.1)
    if (rnd() > 0.4) p.tube(0.035, 0.2, 0.18, 0.28, 0, c.dark).box(0.04, 0.05, 0.04, 0.18, 0.23, 0, c.dark)
    if (c.glow) p.glowBox(L * 0.6, 0.02, 0.11, 0.24, 0.17, 0)
    return 0.2 + L / 2 + 0.34
  },
  shotgun(p, c, rnd) {
    const L = 0.55 + rnd() * 0.1
    p.tube(0.05, L, 0.32, 0.17, 0.03, c.dark)
      .tube(0.05, L, 0.32, 0.17, -0.03, c.dark)
      .box(0.34, 0.15, 0.13, 0.06, 0.13, 0, c.body)
      .box(0.2, 0.08, 0.14, 0.38, 0.08, 0, c.trim)
      .box(0.34, 0.14, 0.09, -0.27, 0.08, 0, c.body, 0.12)
      .box(0.09, 0.2, 0.09, -0.02, -0.03, 0, c.dark, 0.25)
    if (c.glow) p.glowBox(0.22, 0.03, 0.15, 0.38, 0.13, 0)
    return 0.32 + L / 2
  },
  sniper(p, c, rnd) {
    const L = 0.55 + rnd() * 0.1
    p.box(L, 0.13, 0.1, 0.18, 0.14, 0, c.body)
      .tube(0.028, 0.6, 0.18 + L / 2 + 0.28, 0.15, 0, c.dark)
      .tube(0.04, 0.08, 0.18 + L / 2 + 0.56, 0.15, 0, c.trim)
      .tube(0.05, 0.34, 0.2, 0.32, 0, c.dark, 12)
      .tube(0.055, 0.05, 0.05, 0.32, 0, c.trim, 12)
      .tube(0.055, 0.05, 0.36, 0.32, 0, c.trim, 12)
      .box(0.36, 0.14, 0.08, -0.3, 0.1, 0, c.body)
      .box(0.08, 0.22, 0.08, 0.0, -0.02, 0, c.dark, 0.2)
      .box(0.03, 0.18, 0.03, 0.5, 0.02, 0.04, c.dark, 0.4)
      .box(0.03, 0.18, 0.03, 0.5, 0.02, -0.04, c.dark, -0.4)
    if (c.glow) p.glowBox(0.02, 0.06, 0.06, 0.37, 0.32, 0)
    return 0.18 + L / 2 + 0.6
  },
  launcher(p, c, rnd) {
    const L = 0.7 + rnd() * 0.12
    p.tube(0.12, L, 0.25, 0.2, 0, c.body, 14)
      .tube(0.135, 0.06, 0.25 - L / 2, 0.2, 0, c.trim, 14)
      .tube(0.14, 0.08, 0.25 + L / 2, 0.2, 0, c.trim, 14)
    p.box(0.09, 0.24, 0.09, 0.0, -0.03, 0, c.dark, 0.15)
      .box(0.09, 0.2, 0.08, 0.3, 0.0, 0, c.dark, -0.1)
      .box(0.12, 0.08, 0.06, 0.12, 0.38, 0, c.dark)
    if (c.glow) p.tube(0.1, 0.02, 0.25 + L / 2 + 0.045, 0.2, 0, '#fff', 14, 0.1, p.glow)
    return 0.25 + L / 2 + 0.05
  },
}

function colours(spec) {
  const R = RARITIES[spec.r] ?? RARITIES[0]
  const ore = ORE[spec.o] ?? ORE.stone
  return {
    body: ore?.color ?? '#8f8aa3',
    dark: spec.r >= 5 ? shade(R.color, 0.28) : DARK,
    trim: R.color,
    glow: spec.r >= 2 ? R.glow : null,
  }
}

// The gun's mesh (one vertex-coloured mesh, plus an HDR child for the glowing parts).
export function forgedMesh(spec, scale = 1) {
  const rnd = mulberry32(spec.s ?? 1)
  const c = colours(spec)
  const p = builder()
  const muzzle = (SHAPES[spec.t] ?? SHAPES.pistol)(p, c, rnd)
  // Legendary+: swept fins; Exotic: crystals.
  if (spec.r >= 4) {
    p.box(0.18, 0.05, 0.02, 0.05, 0.3, 0.07, c.trim, 0.6).box(0.18, 0.05, 0.02, 0.05, 0.3, -0.07, c.trim, 0.6)
  }
  if (spec.r >= 6) {
    p.gem(0.05, 0.1, 0.36, 0, '#fff').gem(0.035, -0.04, 0.33, 0.06, '#fff').gem(0.035, -0.04, 0.33, -0.06, '#fff')
  }
  const m = coloredParts(p.parts, { roughness: 0.35, metalness: 0.2 })
  if (p.glow.length) {
    const geo = mergeGeometries(p.glow.map(([g]) => (g.index ? g.toNonIndexed() : g)).map((g) => {
      if (g.attributes.uv) g.deleteAttribute('uv')
      return g
    }))
    const glow = new Mesh(geo, new MeshBasicMaterial({ color: new Color(c.glow).multiplyScalar(2.6), toneMapped: true }))
    glow.name = 'glow'
    m.add(glow)
  }
  m.scale.setScalar(scale)
  m.userData.muzzle = muzzle
  m.userData.glow = c.glow ?? RARITIES[spec.r]?.color
  return m
}

// --- Thumbnails (backpack cards): one tiny offscreen renderer, cached data URLs -------------------
let thumbR = null
let thumbScene = null
let thumbCam = null
const thumbs = new Map()
function ensureThumbs() {
  if (thumbR) return
  thumbR = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  thumbR.setSize(160, 160, false)
  thumbR.outputColorSpace = SRGBColorSpace
  thumbR.toneMapping = NeutralToneMapping
  thumbScene = new Scene()
  thumbScene.add(new AmbientLight('#ffffff', 1.6))
  const sun = new DirectionalLight('#ffffff', 2.6)
  sun.position.set(1, 2, 3)
  thumbScene.add(sun)
  thumbCam = new PerspectiveCamera(30, 1, 0.05, 200)
}

// Any small model as a card picture (pets, armor, meta/models.js): make() builds it on a cache
// miss; it is framed by its bounding box, turned by yaw, and disposed after the shot.
const box = new Box3()
const ctr = new Vector3()
const ext = new Vector3()
export function objectThumb(key, make, { yaw = 0.55, pitch = 0.22, fill = 1 } = {}) {
  const hit = thumbs.get(key)
  if (hit) return hit
  try {
    ensureThumbs()
    const o = make()
    o.rotation.y = yaw
    o.updateMatrixWorld(true)
    box.setFromObject(o)
    box.getCenter(ctr)
    box.getSize(ext)
    o.position.sub(ctr)
    const size = Math.max(ext.x, ext.y, ext.z) / fill
    const d = size * 2.1
    thumbCam.position.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d)
    thumbCam.lookAt(0, 0, 0)
    thumbScene.add(o)
    thumbR.render(thumbScene, thumbCam)
    thumbScene.remove(o)
    o.traverse((m) => m.geometry?.dispose())
    const url = thumbR.domElement.toDataURL('image/png')
    thumbs.set(key, url)
    return url
  } catch {
    return ''
  }
}
export function gunThumb(spec) {
  const key = `${spec.id}|${spec.t}|${spec.r}|${spec.o}|${spec.s}`
  const hit = thumbs.get(key)
  if (hit) return hit
  try {
    ensureThumbs()
    const g = forgedMesh(spec, 1)
    g.rotation.set(0, 0, 0.62) // barrel up-right, like a card icon
    g.geometry.computeBoundingBox()
    const bb = g.geometry.boundingBox
    const cx = (bb.min.x + bb.max.x) / 2
    const cy = (bb.min.y + bb.max.y) / 2
    g.position.set(-(cx * Math.cos(0.62) - cy * Math.sin(0.62)), -(cx * Math.sin(0.62) + cy * Math.cos(0.62)), 0)
    const size = Math.max(bb.max.x - bb.min.x, 0.4)
    thumbCam.position.set(0.15, 0.1, size * 2.05)
    thumbCam.lookAt(0, 0, 0)
    thumbScene.add(g)
    thumbR.render(thumbScene, thumbCam)
    thumbScene.remove(g)
    g.geometry.dispose()
    const url = thumbR.domElement.toDataURL('image/png')
    thumbs.set(key, url)
    return url
  } catch {
    return ''
  }
}

// A live object (the player's avatar) as a portrait, without disposing it: it is borrowed from
// its parent for one render and put back unchanged (meta/backpack.js).
export function portrait(obj, { w = 240, h = 300, yaw = 0.35 } = {}) {
  if (!obj) return ''
  const parent = obj.parent
  const pos = obj.position.clone()
  const rot = obj.rotation.clone()
  try {
    ensureThumbs()
    parent?.remove(obj)
    obj.position.set(0, 0, 0)
    obj.rotation.set(0, yaw, 0)
    obj.updateMatrixWorld(true)
    box.setFromObject(obj)
    box.getCenter(ctr)
    box.getSize(ext)
    obj.position.sub(ctr)
    obj.updateMatrixWorld(true)
    thumbR.setSize(w, h, false)
    thumbCam.aspect = w / h
    thumbCam.fov = 30
    thumbCam.updateProjectionMatrix()
    const fit = Math.max(ext.y, (ext.x * h) / w) * 1.12
    const d = fit / 2 / Math.tan((thumbCam.fov * Math.PI) / 360)
    thumbCam.position.set(0, ext.y * 0.05, d)
    thumbCam.lookAt(0, 0, 0)
    thumbScene.add(obj)
    thumbR.render(thumbScene, thumbCam)
    thumbScene.remove(obj)
    return thumbR.domElement.toDataURL('image/png')
  } catch {
    return ''
  } finally {
    obj.position.copy(pos)
    obj.rotation.copy(rot)
    if (parent && obj.parent !== parent) parent.add(obj)
    if (thumbR) {
      thumbR.setSize(160, 160, false)
      thumbCam.aspect = 1
      thumbCam.updateProjectionMatrix()
    }
  }
}
