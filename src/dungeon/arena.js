import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, TorusGeometry } from 'three'
import { DUNGEON } from '../config.js'
import { bakeChunks } from '../bake.js'
import { label, solidBox } from '../propkit.js'
import { RAPIER, addFixed, world } from '../physics.js'
import { block, brick, smooth } from '../hub/bricks.js'
import { beamMaterial, ringMaterial } from '../fx/shaders.js'
import { createEmitter } from '../fx/particles.js'
import { makeSign } from './sign.js'

// The dungeon lane, built once far from the hub (DUNGEON.origin): DUNGEON.zones stages in a row.
// Each zone is a yard (tan studded baseplate, a path of tiles down the middle, brick walls with
// pillars, barrels, tyres, jeeps, fences) followed by its barrier room: a glowing translucent box
// (red while its stage is live or locked, green once cleared) with the stage sign on its face.
// Enemies wait inside and walk out. The first never-cleared room is solid (the lock collider);
// cleared rooms are walked through into the next yard. Every 5 zones the theme changes (colours
// + a named archway). Signs and room meshes near the player only are shown (pooled signs).
const O = DUNGEON.origin
const HW = DUNGEON.halfWidth
const H = DUNGEON.wallHeight
const SEG = DUNGEON.segment
const YARD = DUNGEON.yard
const ROOM = DUNGEON.room
const N = DUNGEON.zones
const BH = H - 2 // room height

// Zone geometry (local z). front: where the yard starts; face: the barrier room's front face.
export const zoneFront = (k) => DUNGEON.startZ - (k - 1) * SEG
export const zoneFace = (k) => zoneFront(k) - YARD
export const zoneBack = (k) => zoneFront(k) - SEG
export const LANE_END = zoneBack(N)
// The zone (1..N) a local z falls in; 0 = the entrance pad before zone 1.
export function zoneAt(z) {
  if (z > DUNGEON.startZ) return 1
  return Math.max(1, Math.min(N, Math.floor((DUNGEON.startZ - z) / SEG) + 1))
}
export const themeOf = (k) => DUNGEON.themes[Math.min(DUNGEON.themes.length - 1, Math.floor((k - 1) / 5))]
export const isBossStage = (k) => k % DUNGEON.bossEvery === 0

// Static collider in lane-local coordinates.
const solid = (hx, hy, hz, x, y, z) => solidBox(hx, hy, hz, O.x + x, y, O.z + z)

// Small seeded random, so the props sit in the same places every visit.
function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function fence(root, x0, z0, x1, z1, color) {
  const len = Math.hypot(x1 - x0, z1 - z0)
  const rot = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2
  const n = Math.max(1, Math.round(len / 2.6))
  for (let i = 0; i <= n; i++) {
    const k = i / n
    const x = x0 + (x1 - x0) * k
    const z = z0 + (z1 - z0) * k
    block(root, 0.5, 1.7, 0.5, x, 0, z, color)
    const cap = new Mesh(new CylinderGeometry(0.3, 0.3, 0.3, 12), smooth(color))
    cap.position.set(x, 1.85, z)
    root.add(cap)
  }
  const mx = (x0 + x1) / 2
  const mz = (z0 + z1) / 2
  for (const y of [0.55, 1.2]) block(root, len, 0.22, 0.18, mx, y, mz, color, { rotY: rot })
  solid(Math.abs(x1 - x0) / 2 + 0.3, 1, Math.abs(z1 - z0) / 2 + 0.3, mx, 1, mz)
}

function barrel(root, x, z, color) {
  const b = new Mesh(new CylinderGeometry(0.75, 0.75, 1.7, 18), brick(color))
  b.position.set(x, 0.85, z)
  b.castShadow = true
  root.add(b)
  const rim = new Color(color).multiplyScalar(0.7).getStyle()
  for (const y of [0.35, 1.35]) {
    const r = new Mesh(new TorusGeometry(0.76, 0.07, 6, 18).rotateX(Math.PI / 2), smooth(rim))
    r.position.set(x, y, z)
    root.add(r)
  }
  solid(0.75, 0.85, 0.75, x, 0.85, z)
}

function tyres(root, x, z, n = 3) {
  for (let i = 0; i < n; i++) {
    const t = new Mesh(new TorusGeometry(0.62, 0.3, 8, 18).rotateX(Math.PI / 2), smooth('#1c1f2a', { rough: 0.9 }))
    t.position.set(x, 0.3 + i * 0.58, z)
    t.castShadow = true
    root.add(t)
  }
  solid(0.9, n * 0.3, 0.9, x, n * 0.3, z)
}

function jeep(root, x, z, color) {
  const dark = new Color(color).multiplyScalar(0.7).getStyle()
  block(root, 3.6, 1.3, 6.4, x, 0.7, z, color)
  block(root, 3.4, 0.25, 6.2, x, 2.0, z, dark)
  block(root, 3.2, 1.2, 2.6, x, 2.2, z + 0.4, color) // cab
  block(root, 3.25, 0.7, 2.2, x, 2.45, z + 0.4, '#bfe6ff')
  block(root, 3.6, 0.5, 0.4, x, 0.9, z + 3.3, dark) // bumpers
  block(root, 3.6, 0.5, 0.4, x, 0.9, z - 3.3, dark)
  for (const dz of [-2.1, 2.1]) {
    for (const dx of [-1.8, 1.8]) {
      const w = new Mesh(new CylinderGeometry(0.75, 0.75, 0.55, 16).rotateZ(Math.PI / 2), smooth('#1c1f2a', { rough: 0.9 }))
      w.position.set(x + dx, 0.75, z + dz)
      w.castShadow = true
      root.add(w)
    }
  }
  solid(1.9, 1.7, 3.5, x, 1.7, z)
}

// Crystal cluster (frost / void themes) and a lava crack (magma), for theme flavour.
function crystals(root, x, z, color, r) {
  for (let i = 0; i < 4; i++) {
    const h = 1.4 + r() * 2.4
    block(root, 0.7, h, 0.7, x + (r() - 0.5) * 2, 0, z + (r() - 0.5) * 2, brick(color, { emissive: color, emissiveIntensity: 0.35 }), { rotY: r() * 3 })
  }
  solid(1.4, 1.4, 1.4, x, 1.4, z)
}

function buildZone(root, k) {
  const T = themeOf(k)
  const zf = zoneFront(k)
  const face = zoneFace(k)
  const zc = zf - SEG / 2
  const r = rng(k * 7919)
  // Ground + the tile path down the yard (and through the room).
  block(root, HW * 2 + 8, 0.4, SEG, 0, -0.4, zc, T.sand)
  const cols = [-4.2, -1.4, 1.4, 4.2]
  let row = 0
  for (let z = zf - 1.4; z > zoneBack(k) + 1; z -= 2.75, row++) {
    cols.forEach((x, i) => block(root, 2.6, 0.14, 2.6, x, 0, z, (row + i) % 2 ? T.tile : T.tile2, { shadow: false }))
  }
  // Walls with pillars every 8 m and a cap.
  const wallX = HW + 1
  for (const s of [-1, 1]) {
    block(root, 2, H, SEG, s * wallX, 0, zc, T.wall)
    block(root, 2.4, 0.8, SEG, s * wallX, H, zc, T.cap)
    block(root, 0.3, 1.2, SEG, s * (wallX - 1.1), 0, zc, T.wallDark) // skirting
    for (let z = zf - 4; z > zoneBack(k); z -= 8) block(root, 1.4, H + 1.6, 2.2, s * (wallX - 1.2), 0, z, T.pillar)
    // A few darker bricks for texture.
    for (let i = 0; i < 4; i++) block(root, 0.2, 1 + r() * 1.5, 1 + r() * 2, s * (wallX - 1.05), 2 + r() * (H - 5), zf - 3 - r() * (SEG - 6), T.wallDark, { shadow: false })
  }
  // Props on the yard's sides (off the tile path), seeded per zone.
  const sideZ = () => zf - 4 - r() * (YARD - 8)
  for (const s of [-1, 1]) {
    const pick = r()
    const z = sideZ()
    if (pick < 0.3) {
      barrel(root, s * (9.6 + r()), z, T.prop)
      barrel(root, s * (10.8 + r() * 0.5), z - 1.8, T.prop)
    } else if (pick < 0.5) tyres(root, s * 10.4, z, 2 + Math.floor(r() * 2))
    else if (pick < 0.72 && k % 3 !== 0) fence(root, s * 11.6, z + 3, s * 11.6, z - 5, '#eef2fb')
    else if (T.name === 'Frostbite Alley' || T.name === 'Void Rift' || T.name === 'Magma Depths') crystals(root, s * 9.8, z, T.pillar, r)
    else barrel(root, s * 10, z, T.prop)
  }
  if (k % 3 === 1) jeep(root, (r() < 0.5 ? -1 : 1) * 9, face + 7 + r() * 6, T.prop)
  // Theme archway at the start of every theme (zones 1, 6, 11, ...): two towers and a beam.
  if ((k - 1) % 5 === 0) {
    for (const s of [-1, 1]) block(root, 2.6, H + 3, 2.6, s * (HW - 1.4), 0, zf - 0.5, T.pillar)
    block(root, HW * 2, 1.6, 2.6, 0, H + 1.6, zf - 0.5, T.cap)
  }
}

export function buildArena(scene) {
  const root = new Group() // lane-local; baked in 64 m chunks, then placed at the origin
  for (let k = 1; k <= N; k++) buildZone(root, k)
  // Entrance pad + the walls closing both ends.
  const S = DUNGEON.startZ
  block(root, HW * 2 + 8, 0.4, 10, 0, -0.4, S + 3, themeOf(1).sand)
  block(root, HW * 2 + 4, H, 2, 0, 0, S + 6, themeOf(1).wall)
  block(root, HW * 2 + 4.8, 0.8, 2.4, 0, H, S + 6, themeOf(1).cap)
  for (const s of [-1, 1]) block(root, 2, H, 10, s * (HW + 1), 0, S + 1, themeOf(1).wall)
  block(root, HW * 2 + 4, H, 2, 0, 0, LANE_END - 1, themeOf(N).pillar)
  const baked = bakeChunks(root, 64, true)
  baked.position.set(O.x, 0, O.z)
  scene.add(baked)
  // Colliders: one ground slab, the side walls and the two end walls.
  const midZ = (S + 6 + LANE_END) / 2
  const halfZ = (S + 6 - LANE_END) / 2 + 2
  solid(HW + 4, 0.2, halfZ, 0, -0.2, midZ)
  solid(5.6, 0.07, halfZ, 0, 0.07, midZ) // the tile path's lip
  for (const s of [-1, 1]) solid(1, H / 2, halfZ, s * (HW + 1), H / 2, midZ)
  solid(HW + 2, H / 2, 1, 0, H / 2, S + 6)
  solid(HW + 2, H / 2, 1, 0, H / 2, LANE_END - 1)

  // Theme names over the archways.
  for (let t = 0; t < DUNGEON.themes.length; t++) {
    const k = t * 5 + 1
    if (k > N) break
    const l = label(DUNGEON.themes[t].name, 1.6, { color: '#ffffff', outline: '#10142b' })
    l.position.set(O.x, H + 4.2, O.z + zoneFront(k) - 0.5)
    scene.add(l)
  }

  // --- Barrier rooms: glowing translucent boxes, one per zone (only nearby ones shown) ---
  const RED = new Color('#ff1d2e')
  const BOSS = new Color('#ff1d7a')
  const GREEN = new Color('#2bff4a')
  const rooms = []
  const roomGeo = new BoxGeometry(HW * 2, BH, ROOM)
  const rimGeos = [[new BoxGeometry(HW * 2, 0.35, 0.35), 0, BH], [new BoxGeometry(0.35, BH, 0.35), -HW, BH / 2], [new BoxGeometry(0.35, BH, 0.35), HW, BH / 2]]
  for (let k = 1; k <= N; k++) {
    const mat = new MeshBasicMaterial({ color: RED, transparent: true, opacity: 0.5, depthWrite: false, side: DoubleSide, fog: false })
    const rim = new MeshBasicMaterial({ color: '#ff5a66', fog: false })
    const g = new Group()
    g.position.set(O.x, 0, O.z + zoneFace(k))
    const box = new Mesh(roomGeo, mat)
    box.position.set(0, BH / 2, -ROOM / 2)
    box.renderOrder = 1
    g.add(box)
    for (const [geo, x, y] of rimGeos) {
      const m = new Mesh(geo, rim)
      m.position.set(x, y, 0)
      g.add(m)
    }
    g.visible = false
    scene.add(g)
    rooms.push({ g, mat, rim, mode: '' })
  }
  const setRoom = (k, mode) => {
    const r = rooms[k - 1]
    if (!r || r.mode === mode) return
    r.mode = mode
    const c = mode === 'clear' ? GREEN : isBossStage(k) ? BOSS : RED
    r.mat.color.copy(c)
    r.rim.color.copy(c).lerp(new Color('#ffffff'), 0.3)
  }

  // The lock: a solid wall on the face of the first stage never cleared.
  let lock = null
  let lockStage = -1
  const setLock = (stage) => {
    if (stage === lockStage) return
    lockStage = stage
    if (lock) world.removeCollider(lock, true)
    lock = null
    if (stage >= 1 && stage <= N) lock = addFixed(RAPIER.ColliderDesc.cuboid(HW, BH / 2, 0.5), { x: O.x, y: BH / 2, z: O.z + zoneFace(stage) - 0.5 })
  }

  // Signs on the room faces: a small pool reassigned to the zones around the player.
  const signs = [0, 1, 2].map(() => {
    const s = makeSign(HW * 2 - 2, 8.5)
    s.mesh.visible = false
    scene.add(s.mesh)
    return { ...s, k: 0 }
  })
  // The sign for zone k (claims a free/far one); null if k is out of range.
  const signFor = (k, near) => {
    if (k < 1 || k > N) return null
    let s = signs.find((x) => x.k === k)
    if (!s) {
      s = signs.reduce((a, b) => (Math.abs(a.k - near) > Math.abs(b.k - near) ? a : b))
      s.k = k
      s.mesh.position.set(O.x, BH - 4.8, O.z + zoneFace(k) + 0.08)
      s.mesh.visible = true
    }
    return s
  }

  // --- Exit portal (shown in a cleared zone's yard) ---
  const P = DUNGEON.portal
  const portal = new Group()
  const pad = new Mesh(new CylinderGeometry(2.4, 2.6, 0.3, 28), smooth('#1f3f9a'))
  pad.position.y = 0.15
  pad.receiveShadow = true
  const disc = new Mesh(new CircleGeometry(2.2, 40).rotateX(-Math.PI / 2), ringMaterial('#4fe3ff', 2.2, 1.4))
  disc.position.y = 0.32
  const beam = new Mesh(new CylinderGeometry(2.1, 2.1, 7, 28, 1, true), beamMaterial('#7fe8ff', 1.6, 0.55))
  beam.position.y = 3.8
  portal.add(pad, disc, beam)
  scene.add(portal)
  const home = { x: O.x + P.x, z: O.z + zoneFront(1) - P.back }
  const sparkles = createEmitter(scene, {
    boxes: [{ x: home.x, y: 1.5, z: home.z, sx: 1.8, sy: 1.2, sz: 1.8 }],
    count: 60, life: 1.8, velocity: [0, 2.2, 0], spread: [0.2, 0.6, 0.2], size: 0.3, color: ['#bff3ff', '#4fe3ff', '#ffffff'], intensity: 2.4, sprite: 'sparkle', seed: 77,
  })
  const portalAt = { x: home.x, y: 0, z: home.z }
  const setPortal = (on, k = 1) => {
    portal.visible = on
    if (sparkles) sparkles.visible = on
    portalAt.z = O.z + zoneFront(k) - P.back
    portal.position.set(portalAt.x, 0, portalAt.z)
    if (sparkles) sparkles.position.z = portalAt.z - home.z
  }
  setPortal(false)

  // --- Win pads: one per zone (gold with a beam once armed, grey until then) ---
  const W = DUNGEON.winPad
  const baseGeo = new CylinderGeometry(1.8, 2, 0.3, 28)
  const discGeo = new CircleGeometry(1.65, 40).rotateX(-Math.PI / 2)
  const rayGeo = new CylinderGeometry(1.6, 1.6, 5, 28, 1, true)
  const looks = {
    ready: { base: smooth('#ffb41f'), disc: ringMaterial('#ffe45a', 2.2, 1.4) },
    idle: { base: smooth('#6a7188'), disc: ringMaterial('#c9d2ee', 1.2, 0.7) },
  }
  const rayMat = beamMaterial('#ffd84a', 1.6, 0.5)
  const winPads = []
  for (let k = 1; k <= N; k++) {
    const g = new Group()
    g.position.set(O.x + W.x, 0, O.z + zoneFace(k) + W.front)
    const base = new Mesh(baseGeo, looks.idle.base)
    base.position.y = 0.15
    base.receiveShadow = true
    const disc = new Mesh(discGeo, looks.idle.disc)
    disc.position.y = 0.32
    const ray = new Mesh(rayGeo, rayMat)
    ray.position.y = 2.8
    ray.visible = false
    g.add(base, disc, ray)
    g.visible = false
    scene.add(g)
    winPads.push({ g, base, disc, ray, tag: null, key: '' })
  }
  // The floating text and look of zone k's pad (repainted only when it changes).
  const setWinPad = (k, amount, ready) => {
    const p = winPads[k - 1]
    if (!p) return
    const key = `${amount}|${ready}`
    if (p.key === key) return
    p.key = key
    const look = ready ? looks.ready : looks.idle
    p.base.material = look.base
    p.disc.material = look.disc
    p.ray.visible = ready
    if (p.tag) {
      p.tag.removeFromParent()
      p.tag.material.map.dispose()
      p.tag.material.dispose()
    }
    p.tag = label(`WIN PAD
+${amount} Cash`, 1.7, { color: ready ? '#ffe45a' : '#ffffff', outline: '#10142b' })
    p.tag.position.y = 3.4
    p.tag.renderOrder = 3 // over the glowing room, which would otherwise tint it
    p.g.add(p.tag)
  }

  return {
    portal: portalAt,
    setWinPad,
    // World position of zone k's pad.
    winPadAt: (k) => winPads[k - 1].g.position,
    setPortal,
    setRoom,
    setLock,
    signFor,
    // Rooms near zone k are drawn (one behind, three ahead).
    showAround(k) {
      rooms.forEach((r, i) => (r.g.visible = i + 1 >= k - 1 && i + 1 <= k + 3))
      winPads.forEach((p, i) => (p.g.visible = rooms[i].g.visible))
    },
    update(dt, t) {
      beam.rotation.y = t * 0.6
      const o = 0.46 + Math.sin(t * 2.2) * 0.05
      for (const r of rooms) if (r.g.visible) r.mat.opacity = o
    },
  }
}

// Lane-local -> world.
export const toWorld = (x, z) => ({ x: O.x + x, z: O.z + z })
