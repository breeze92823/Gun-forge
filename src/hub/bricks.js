import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  Vector2,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightToNormal, toTexture } from '../textures.js'

// The toy-brick building kit every hub piece is made of.
//  - One studded tile texture (albedo + normal), 2x2 studs per metre, painted once.
//    Every brick material shares it and is tinted by its colour, so the whole
//    hub reads as one consistent plastic-brick world.
//  - Box UVs are scaled to the box's size in metres, so studs keep the same
//    size on a 1 m crate and a 150 m floor (no stretching).
//  - Materials are cached per colour, so bake() can merge everything of one
//    colour in an area into a single draw call.

const STUD_PX = 64 // pixels per stud (texture is 2x2 studs = 1 m)
let studTex = null

function paintStuds() {
  const size = STUD_PX * 2
  const heights = new Float32Array(size * size)
  const albedo = document.createElement('canvas')
  albedo.width = albedo.height = size
  const ctx = albedo.getContext('2d')
  const img = ctx.createImageData(size, size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const lx = (x % STUD_PX) + 0.5 - STUD_PX / 2
      const ly = (y % STUD_PX) + 0.5 - STUD_PX / 2
      const r = Math.hypot(lx, ly) / STUD_PX // 0 at the stud centre
      // Raised stud with a soft bevel; a faint seam groove along each plate edge.
      const stud = r < 0.26 ? 1 : r < 0.31 ? 1 - (r - 0.26) / 0.05 : 0
      const ex = Math.min(x % STUD_PX, STUD_PX - 1 - (x % STUD_PX))
      const ey = Math.min(y % STUD_PX, STUD_PX - 1 - (y % STUD_PX))
      const seam = Math.min(ex, ey) < 1 ? -0.35 : 0
      heights[y * size + x] = stud * 0.9 + seam
      // Albedo: near-white so the material colour shows true; the stud lip catches
      // light on its top-left edge and shades on the bottom-right (baked AO).
      let v = 0.94
      if (r >= 0.24 && r < 0.34) {
        const lit = (-lx - ly) / (Math.hypot(lx, ly) + 1e-3)
        v += lit * 0.07
        if (r > 0.3) v -= 0.07 // contact shadow around the stud base
      } else if (r < 0.24) v = 0.98
      if (seam) v -= 0.06
      const i = (y * size + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v * 255))
      img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return { albedo, normal: heightToNormal(heights, size, 1.6) }
}

function studs() {
  if (!studTex) {
    const p = paintStuds()
    studTex = { map: toTexture(p.albedo, { srgb: true, anisotropy: 8 }), normal: toTexture(p.normal, { anisotropy: 8 }) }
  }
  return studTex
}

const cache = new Map()
// Studded plastic in `color`. opts: { emissive, emissiveIntensity, rough, smooth (no studs), transparent, opacity }
export function brick(color, opts = {}) {
  const key = `${color}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? ''}|${opts.smooth ? 1 : 0}|${opts.rough ?? ''}|${opts.opacity ?? ''}|${opts.metal ?? ''}`
  let m = cache.get(key)
  if (m) return m
  const t = studs()
  m = new MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.48,
    metalness: opts.metal ?? 0,
    map: opts.smooth ? null : t.map,
    normalMap: opts.smooth ? null : t.normal,
    normalScale: new Vector2(0.9, 0.9),
    emissive: new Color(opts.emissive ?? '#000000'),
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.opacity != null && opts.opacity < 1,
    opacity: opts.opacity ?? 1,
  })
  m.userData.tint = true // bake() may fold this colour into a vertex attribute
  cache.set(key, m)
  return m
}
export const smooth = (color, opts = {}) => brick(color, { ...opts, smooth: true })

// Box whose UVs are in metres (1 UV unit = 1 m = 2 studs) on every face.
export function boxGeo(w, h, d) {
  const g = new BoxGeometry(w, h, d)
  const uv = g.attributes.uv
  // Face order: +x, -x, +y, -y, +z, -z (4 vertices each).
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) {
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1])
    }
  }
  return g
}

// Box mapping in the parent's space: each face takes its UVs from the vertex
// position (top/bottom: x,z; sides: the horizontal axis + y). Bricks that touch or
// overlap then share one continuous stud grid, like plates snapped onto a baseplate,
// and coplanar overlaps (road crossings) draw identical pixels instead of flickering.
function boxMap(g, ox, oy, oz, rotY) {
  const pos = g.attributes.position
  const nor = g.attributes.normal
  const uv = g.attributes.uv
  const c = Math.cos(rotY)
  const s = Math.sin(rotY)
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i)
    const lz = pos.getZ(i)
    const x = ox + lx * c + lz * s
    const y = oy + pos.getY(i)
    const z = oz - lx * s + lz * c
    const nx = Math.abs(nor.getX(i) * c + nor.getZ(i) * s)
    const ny = Math.abs(nor.getY(i))
    if (ny > 0.5) uv.setXY(i, x, -z)
    else if (nx > 0.5) uv.setXY(i, z, y)
    else uv.setXY(i, x, y)
  }
}

// Cylinder with metre-scaled UVs (around x height).
export function cylGeo(rTop, rBottom, h, seg = 16) {
  const g = new CylinderGeometry(rTop, rBottom, h, seg)
  const uv = g.attributes.uv
  const around = Math.PI * (rTop + rBottom)
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, uv.getY(i) * h)
  return g
}

// Adds a box (centre x,y,z) to `parent`. y is the box's BOTTOM when `fromFloor` (default), so
// stacking reads like building with bricks.
export function block(parent, w, h, d, x, y, z, mat, { rotY = 0, fromFloor = true, shadow = true } = {}) {
  const cy = fromFloor ? y + h / 2 : y
  const g = new BoxGeometry(w, h, d)
  boxMap(g, x, cy, z, rotY)
  const m = new Mesh(g, typeof mat === 'string' ? brick(mat) : mat)
  m.position.set(x, cy, z)
  m.rotation.y = rotY
  m.castShadow = shadow
  m.receiveShadow = true
  parent.add(m)
  return m
}

export function cyl(parent, r, h, x, y, z, mat, seg = 20, rTop = r) {
  const m = new Mesh(cylGeo(rTop, r, h, seg), typeof mat === 'string' ? brick(mat) : mat)
  m.position.set(x, y + h / 2, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

// A disc rasterised on a 1 m grid (one box per row): the jagged "pixel circle" edge
// of brick-built round plazas. Returns the rows [z, x0, x1] for collision or reuse.
export function pixelDisc(parent, cx, cz, r, h, y, mat, step = 1) {
  const rows = []
  for (let z = -r; z < r; z += step) {
    const zc = z + step / 2
    const half = Math.sqrt(Math.max(0, r * r - zc * zc))
    const hw = Math.round(half / step) * step
    if (hw <= 0) continue
    block(parent, hw * 2, h, step, cx, y, cz + zc, mat, { shadow: false })
    rows.push([cz + zc, cx - hw, cx + hw])
  }
  return rows
}

// Vertex-coloured voxel art from rows of characters: `rows` top to bottom, `palette`
// maps a character to a colour ('.' or ' ' = empty). Built in the XY plane, `depth`
// voxels thick, centred on the origin, `size` metres per voxel. One geometry.
const _c = new Color()
export function voxelArt(rows, palette, size = 0.25, depth = 1, emissive = null) {
  const geos = []
  const H = rows.length
  const W = Math.max(...rows.map((r) => r.length))
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < rows[y].length; x++) {
      const ch = rows[y][x]
      const col = palette[ch]
      if (!col) continue
      for (let k = 0; k < depth; k++) {
        const g = new BoxGeometry(size, size, size)
        g.translate((x - W / 2 + 0.5) * size, (H - y - H / 2 - 0.5) * size, (k - depth / 2 + 0.5) * size)
        _c.set(col)
        const n = g.attributes.position.count
        const colors = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) colors.set([_c.r, _c.g, _c.b], i * 3)
        g.setAttribute('color', new Float32BufferAttribute(colors, 3))
        g.deleteAttribute('uv')
        geos.push(g)
      }
    }
  }
  const merged = mergeGeometries(geos)
  for (const g of geos) g.dispose()
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, emissive: emissive ?? '#000000', emissiveIntensity: emissive ? 0.35 : 0 })
  const m = new Mesh(merged, mat)
  m.castShadow = true
  return m
}

// Merge a list of [geometry, colour] parts into one vertex-coloured mesh (guns, creatures):
// one draw call per model however many parts it has.
export function coloredParts(parts, matOpts = {}) {
  const geos = []
  for (const [g, col] of parts) {
    const gg = g.index ? g.toNonIndexed() : g
    _c.set(col)
    const n = gg.attributes.position.count
    const colors = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) colors.set([_c.r, _c.g, _c.b], i * 3)
    gg.setAttribute('color', new Float32BufferAttribute(colors, 3))
    if (gg.attributes.uv) gg.deleteAttribute('uv')
    geos.push(gg)
  }
  const merged = mergeGeometries(geos)
  const mat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, ...matOpts })
  const m = new Mesh(merged, mat)
  m.castShadow = true
  return m
}

export const emptyGeo = () => new BufferGeometry()
