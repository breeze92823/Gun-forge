import { BoxGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, Color } from 'three'
import { coloredParts } from '../hub/bricks.js'
import { objectThumb } from '../forge/models.js'
import { ARMOR, PETS } from '../config.js'

// Procedural pets and armor, brick-style: boxes merged into one vertex-coloured mesh. Pets are
// about 1 unit tall facing +Z (feet at y = 0); armor is sized for a head / torso of about 1 unit
// (meta/gear.js scales it onto the avatar's bones). Card pictures go through objectThumb.

const INK = '#1b1b24'
function parts() {
  const list = []
  const api = {
    list,
    box(w, h, d, x, y, z, c, rx = 0, rz = 0) {
      const g = new BoxGeometry(w, h, d)
      if (rx) g.rotateX(rx)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
    cone(r, h, x, y, z, c, rx = 0, rz = 0) {
      const g = new ConeGeometry(r, h, 6)
      if (rx) g.rotateX(rx)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      list.push([g, c])
      return api
    },
  }
  return api
}

export const PET = Object.fromEntries(PETS.list.map((p) => [p.id, p]))
const isBird = (d) => !!d.beak

// A pet: body, belly, head with eyes, legs, then the kind's ears / beak / tail / wings.
export function petMesh(def) {
  const p = parts()
  const b = def.body
  const bird = isBird(def)
  const legH = bird ? 0.14 : 0.24
  // Body and belly.
  p.box(0.86, 0.66, 0.9, 0, legH + 0.33, -0.05, b)
  p.box(0.62, 0.46, 0.08, 0, legH + 0.3, 0.42, def.belly)
  // Head.
  const hy = legH + 0.66 + 0.3
  p.box(0.78, 0.66, 0.72, 0, hy, 0.12, b)
  p.box(0.5, 0.24, 0.06, 0, hy - 0.16, 0.5, def.belly) // muzzle / cheeks
  // Eyes (dark with a white glint).
  for (const s of [-1, 1]) {
    p.box(0.13, 0.17, 0.04, s * 0.18, hy + 0.06, 0.49, INK)
    p.box(0.05, 0.06, 0.02, s * 0.18 + 0.03, hy + 0.11, 0.515, '#ffffff')
  }
  if (def.beak) p.box(0.18, 0.12, 0.2, 0, hy - 0.06, 0.56, def.beak)
  else p.box(0.12, 0.08, 0.06, 0, hy - 0.04, 0.53, INK) // nose
  // Legs.
  for (const sx of [-1, 1]) for (const sz of bird ? [0.05] : [-0.3, 0.25]) p.box(bird ? 0.14 : 0.2, legH, 0.2, sx * 0.24, legH / 2, sz, bird ? def.beak : b)
  // Ears.
  const top = hy + 0.33
  for (const s of [-1, 1]) {
    if (def.ears === 'flop') p.box(0.16, 0.36, 0.3, s * 0.45, hy + 0.05, 0.1, def.belly, 0, s * 0.25)
    else if (def.ears === 'point') p.cone(0.14, 0.3, s * 0.24, top + 0.12, 0.1, b)
    else if (def.ears === 'long') p.box(0.14, 0.52, 0.12, s * 0.17, top + 0.24, 0.08, b, 0, s * -0.12).box(0.07, 0.36, 0.02, s * 0.17, top + 0.24, 0.15, def.belly, 0, s * -0.12)
    else if (def.ears === 'round') p.box(0.2, 0.2, 0.14, s * 0.3, top + 0.06, 0.08, b)
    else if (def.ears === 'tuft') p.cone(0.1, 0.26, s * 0.27, top + 0.1, 0.06, b, 0, s * -0.4)
    else if (def.ears === 'horn') p.cone(0.08, 0.32, s * 0.22, top + 0.13, 0.02, '#fff1d0', -0.35)
  }
  if (def.tail) p.box(0.22, 0.22, 0.5, 0, legH + 0.5, -0.66, b, 0.5).box(0.16, 0.16, 0.14, 0, legH + 0.68, -0.88, def.belly, 0.5)
  else if (!bird) p.box(0.14, 0.14, 0.16, 0, legH + 0.5, -0.56, b)
  if (def.wings) for (const s of [-1, 1]) p.box(0.06, 0.42, 0.62, s * 0.5, legH + 0.6, -0.12, def.wings, 0, s * -0.5)
  const m = coloredParts(p.list, { roughness: 0.5 })
  const g = new Group()
  g.add(m)
  if (def.glow) {
    const halo = new Mesh(new BoxGeometry(0.66, 0.06, 0.66), new MeshBasicMaterial({ color: new Color(def.glow).multiplyScalar(2.2) }))
    halo.position.y = top + 0.32
    g.add(halo)
  }
  return g
}
export const petThumb = (id) => (PET[id] ? objectThumb(`pet:${id}`, () => petMesh(PET[id]), { yaw: 0.55, pitch: 0.18 }) : '')

// --- Armor ------------------------------------------------------------------------------------------
export const ARMOR_BY_ID = Object.fromEntries(ARMOR.map((a) => [a.id, a]))

// Helmet around a head of about 1 x 1 x 1 centred at the origin.
export function helmetMesh(def) {
  const p = parts()
  const c = def.color
  const t = def.trim
  p.box(1.16, 0.5, 1.16, 0, 0.36, 0, c) // dome
  p.box(1.0, 0.16, 1.0, 0, 0.66, 0, c)
  p.box(1.22, 0.14, 1.22, 0, 0.1, 0, t) // brow band
  for (const s of [-1, 1]) p.box(0.14, 0.62, 0.9, s * 0.58, -0.2, -0.02, c) // cheek guards
  p.box(1.16, 0.5, 0.14, 0, -0.06, -0.56, c) // back
  if (def.r >= 3) p.box(0.16, 0.5, 0.9, 0, 0.92, -0.05, t) // crest
  if (def.r >= 4) for (const s of [-1, 1]) p.box(0.08, 0.5, 0.36, s * 0.66, 0.34, -0.1, t, 0, s * -0.5) // fins
  if (def.r >= 5) for (let i = -2; i <= 2; i++) p.cone(0.09, 0.34, i * 0.22, 0.88, 0.42, t)
  return coloredParts(p.list, { roughness: 0.35, metalness: 0.45 })
}
// Chest plate around a torso of about 1.3 x 1.2 x 0.66 centred at the origin.
export function chestMesh(def) {
  const p = parts()
  const c = def.color
  const t = def.trim
  p.box(1.42, 1.1, 0.78, 0, 0.02, 0, c)
  p.box(0.9, 0.7, 0.08, 0, 0.1, 0.42, t) // breastplate
  p.box(0.55, 0.38, 0.06, 0, 0.12, 0.47, c)
  p.box(1.46, 0.16, 0.82, 0, -0.48, 0, t) // belt
  for (const s of [-1, 1]) p.box(0.5, 0.3, 0.86, s * 0.76, 0.5, 0, t) // pauldrons
  if (def.r >= 4) for (const s of [-1, 1]) p.box(0.12, 0.6, 0.06, s * 0.3, 0.05, 0.44, t)
  return coloredParts(p.list, { roughness: 0.35, metalness: 0.45 })
}
export const armorMesh = (def) => (def.slot === 'helmet' ? helmetMesh(def) : chestMesh(def))
export const armorThumb = (id) => (ARMOR_BY_ID[id] ? objectThumb(`armor:${id}`, () => armorMesh(ARMOR_BY_ID[id]), { yaw: 0.6, pitch: 0.25 }) : '')
