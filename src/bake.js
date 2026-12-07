import { Color, Float32BufferAttribute, Group, Matrix4, Mesh, Vector3 } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// --- Baking: one mesh per material ------------------------------------------------
// Props are built from many small meshes; merging the ones that share a look keeps
// a set piece to a handful of draw calls (mobile).
//
// Tintable materials (userData.tint, set by hub/bricks.js brick()) go one step
// further: materials that differ ONLY in colour are merged into one, with the colour
// moved into a per-vertex attribute. The whole brick castle then costs one draw call
// per finish (studded, smooth, glowing...) instead of one per colour.
const matKey = (m) => [m.type, m.color?.getHexString(), m.emissive?.getHexString(), m.vertexColors, m.side, m.flatShading, m.transparent, m.opacity, m.blending, m.map?.uuid, m.roughness, m.metalness, m.userData.k].join('|')
const tintKey = (m) => ['tint', m.emissive?.getHexString(), m.emissiveIntensity, m.side, m.transparent, m.opacity, m.map?.uuid, m.normalMap?.uuid, m.roughness, m.metalness, m.alphaTest].join('|')
const tintMats = new Map() // tintKey -> shared white vertex-colour material

function tintMaterial(m, key) {
  let t = tintMats.get(key)
  if (!t) {
    t = m.clone()
    t.color = new Color(1, 1, 1)
    t.vertexColors = true
    t.userData = {}
    tintMats.set(key, t)
  }
  return t
}

// Bakes `root` in square chunks of `cell` metres (by each mesh's world position), so
// the camera and the sun's shadow pass can cull whole chunks out of view. One huge
// merged mesh is always drawn in full, shadow map included.
const _p = new Vector3()
export function bakeChunks(root, cell = 48, castShadow = false) {
  root.updateMatrixWorld(true)
  const cells = new Map()
  const meshes = []
  root.traverse((o) => {
    if (o.isMesh) meshes.push(o)
  })
  for (const o of meshes) {
    o.getWorldPosition(_p)
    const key = `${Math.floor(_p.x / cell)},${Math.floor(_p.z / cell)}`
    let g = cells.get(key)
    if (!g) cells.set(key, (g = new Group()))
    const m = new Mesh(o.geometry, o.material)
    o.matrixWorld.decompose(m.position, m.quaternion, m.scale)
    g.add(m)
  }
  const out = new Group()
  for (const g of cells.values()) out.add(bake(g, castShadow))
  return out
}

const rel = new Matrix4()
export function bake(root, castShadow = false) {
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const groups = new Map() // key -> { mat, geos }
  const out = new Group()
  root.traverse((o) => {
    if (!o.isMesh) return
    rel.multiplyMatrices(inv, o.matrixWorld)
    if (Array.isArray(o.material) || o.material.isShaderMaterial) {
      // Multi-material or a custom shader (its look is not in matKey): kept as is.
      const m = new Mesh(o.geometry.clone().applyMatrix4(rel), o.material)
      out.add(m)
      return
    }
    const src = o.material
    let geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(rel)
    let key
    let mat = src
    if (src.userData.tint && !src.vertexColors) {
      key = tintKey(src)
      mat = tintMaterial(src, key)
      const c = src.color
      const n = geo.attributes.position.count
      const colors = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
      geo.setAttribute('color', new Float32BufferAttribute(colors, 3))
    } else key = matKey(src)
    let e = groups.get(key)
    if (!e) groups.set(key, (e = { mat, geos: [] }))
    e.geos.push(geo)
  })
  for (const { mat, geos } of groups.values()) {
    const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]))
    for (const g of geos) {
      for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n)
      g.morphAttributes = {}
      g.clearGroups()
    }
    const merged = mergeGeometries(geos)
    for (const g of geos) g.dispose()
    if (merged) out.add(new Mesh(merged, mat))
  }
  out.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = castShadow
      o.receiveShadow = true
    }
  })
  return out
}
