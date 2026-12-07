import { CircleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import { label, solidBox } from '../propkit.js'
import { block, brick, cyl, smooth, voxelArt } from './bricks.js'
import { ringMaterial } from '../fx/shaders.js'
import { createEmitter } from '../fx/particles.js'
import { addSpot } from './interact.js'
import { openWindow, toast } from '../hud/hud.js'
import { state } from '../state.js'

// The row of market stalls west of the forge (facing east, toward the plaza):
// Pets, Enchant, Upgrade, Sell. Each is a timber booth with a striped awning in its
// colour, a counter with goods, a sign, a mat with an interaction ring, and a big
// voxel pixel-art icon floating above it (paw, moon orb, double arrow, coin).

// Adds a dark outline around every filled cell of pixel art (`o`).
function outlined(rows, fill = 'o') {
  const H = rows.length + 2
  const W = Math.max(...rows.map((r) => r.length)) + 2
  const grid = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => rows[y - 1]?.[x - 1] ?? '.'))
  const out = grid.map((r) => r.slice())
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (grid[y][x] !== '.') continue
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = grid[y + dy]?.[x + dx]
        if (c && c !== '.') out[y][x] = fill
      }
    }
  }
  return out.map((r) => r.join(''))
}

const PAW = outlined([
  '..yy.....yy..',
  '.yyyy...yyyy.',
  '.yyyy...yyyy.',
  '..yy.....yy..',
  'yy...yyy...yy',
  'yyy.yyyyy.yyy',
  '.y.yyyyyyy.y.',
  '...yyyyyyy...',
  '..yyyyyyyyy..',
  '..yyyyyyyyy..',
  '...yyy.yyy...',
])
const MOON = [
  '.....wwww....',
  '...wwwww.....',
  '..wwww.......',
  '.wwww....s...',
  '.www.........',
  'wwww.........',
  'wwww......s..',
  'wwww.........',
  '.www.........',
  '.wwww...s....',
  '..wwww.......',
  '...wwwww.....',
  '.....wwww....',
]
const ARROW = outlined([
  '.....gg.....',
  '....gggg....',
  '...gggggg...',
  '..gggggggg..',
  '.gggg..gggg.',
  'gggg....gggg',
  '.....gg.....',
  '....gggg....',
  '...gggggg...',
  '..gggggggg..',
  '.gggg..gggg.',
  'gggg....gggg',
])
const COIN = [
  '....rrrr....',
  '..rryyyyrr..',
  '.ryyyrryyyr.',
  '.ryyrrrrryr.',
  'ryyyrryyyyyr',
  'ryyyrrrryyyr',
  'ryyyyyyrryyr',
  'ryyyyyyrryyr',
  '.ryrrrrryyr.',
  '.ryyyrryyyr.',
  '..rryyyyrr..',
  '....rrrr....',
]

const STALLS = [
  { id: 'pets', name: 'Pets', color: '#3fcf4a', dark: '#1f8a2f', mat: '#ff5f86', text: '#ffe14a', icon: () => voxelArt(PAW, { y: '#ffd21f', o: '#e07a10' }, 0.3, 2, '#ffb000') },
  { id: 'enchant', name: 'Enchant', color: '#9a5ee6', dark: '#5a2ab0', mat: '#b06bff', text: '#c79bff', icon: moonOrb },
  { id: 'upgrade', name: 'Upgrade', color: '#3b8bff', dark: '#1f4fb0', mat: '#ff5f86', text: '#6fe05a', icon: () => voxelArt(ARROW, { g: '#3fe04a', o: '#127a1f' }, 0.3, 2, '#20c040') },
  { id: 'sell', name: 'Sell', color: '#ef3b3b', dark: '#a51c1c', mat: '#ff4a5a', text: '#ffd23a', icon: () => voxelArt(COIN, { y: '#ffd21f', r: '#e8202f' }, 0.32, 2, '#ffb000') },
]

function moonOrb() {
  const g = new Group()
  const moon = voxelArt(MOON, { w: '#f4e9ff', s: '#ffe680' }, 0.24, 2, '#c79bff')
  moon.position.x = -0.3
  g.add(moon)
  const orb = new Mesh(
    new SphereGeometry(2.0, 28, 20),
    new MeshStandardMaterial({ color: '#7b3fff', emissive: '#5a1fd6', emissiveIntensity: 0.6, transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.2, depthWrite: false }),
  )
  g.add(orb)
  return g
}

const WOOD = '#c98d4b'
const WOOD_D = '#9a6331'
const WOOD_L = '#ddb06e'

// Where each stall's interaction ring is (the tutorial points at the Upgrade stall).
export const STALL_SPOTS = {}

export function buildShops(scene, root) {
  const X = -45
  const Z0 = -14
  const step = 8.2
  const icons = []
  STALLS.forEach((s, i) => {
    const z = Z0 + (STALLS.length - 1 - i) * step
    const g = new Group()
    g.position.set(X, 0, z)
    g.rotation.y = Math.PI / 2 // face east
    root.add(g)
    // Deck, counter, back wall, posts.
    block(g, 7, 0.4, 5, 0, 0, -0.4, WOOD_D)
    block(g, 6.6, 0.15, 4.6, 0, 0.4, -0.4, WOOD_L)
    block(g, 6.2, 1.3, 1.2, 0, 0.55, 1.2, WOOD)
    block(g, 6.4, 0.25, 1.4, 0, 1.85, 1.2, WOOD_D)
    block(g, 5.6, 0.55, 0.15, 0, 0.9, 1.85, s.color)
    block(g, 6.2, 3.6, 0.4, 0, 0.55, -2.4, WOOD)
    for (const px of [-3.0, 3.0]) {
      block(g, 0.45, 4.4, 0.45, px, 0.55, 1.6, WOOD_D)
      block(g, 0.45, 4.6, 0.45, px, 0.55, -2.3, WOOD_D)
    }
    // Shelf + goods.
    block(g, 5.4, 0.2, 0.7, 0, 2.6, -2.0, WOOD_D)
    goods(g, s.id)
    // Striped awning: 9 slats sloping down toward the front, plus a scalloped edge.
    const slats = new Group()
    slats.position.set(0, 5.4, -0.4)
    slats.rotation.x = 0.32
    g.add(slats)
    for (let k = 0; k < 9; k++) {
      block(slats, 0.76, 0.28, 5.2, -3.04 + k * 0.76, 0, 0, k % 2 ? '#ffffff' : s.color)
    }
    for (let k = 0; k < 9; k++) block(slats, 0.76, 0.7, 0.25, -3.04 + k * 0.76, -0.55, 2.55, k % 2 ? '#ffffff' : s.color)
    // Roof beam + sign board.
    block(g, 7, 0.5, 0.5, 0, 4.9, 1.7, WOOD_D)
    block(g, 4.6, 1.1, 0.25, 0, 3.75, 1.95, '#6b3a1f')
    const sign = label(s.name, 1.7, { color: s.text, outline: "#2a1206" })
    sign.position.set(X + 2.6, 4.4, z)
    scene.add(sign)
    // Mat and ring in front.
    block(root, 5.4, 0.12, 4.6, X + 5.6, 0.1, z, s.mat, { shadow: false })
    const ring = new Mesh(new CircleGeometry(1.1, 28), ringMaterial('#ffffff', 1.3, 0.9))
    ring.rotation.x = -Math.PI / 2
    ring.position.set(X + 4.4, 0.25, z)
    scene.add(ring)
    // Pixel icon on a post above the roof.
    const icon = s.icon()
    icon.position.set(X - 0.6, 9.6, z)
    icon.rotation.y = Math.PI / 2
    scene.add(icon)
    icons.push(icon)
    block(root, 0.35, 2.2, 0.35, X - 0.9, 6.0, z, WOOD_D)
    solidBox(2.5, 3, 3.5, X - 0.4, 3, z)
    STALL_SPOTS[s.id] = { x: X + 4.4, y: 0, z }
    addSpot({
      x: X + 4.4, z, radius: 3.4, height: 3.2, text: s.name,
      action: () => {
        if (s.id === 'sell' && state.ores.length === 0 && state.forged.length === 0) toast('Nothing to sell yet: collect ore or forge a gun first!', 'bad')
        else openWindow(s.id)
      },
    })
  })
  // Sparkles drifting around the enchant orb.
  createEmitter(scene, {
    boxes: [{ x: X - 0.6, y: 9.6, z: Z0 + 2 * step, sx: 2, sy: 2, sz: 2 }],
    count: 40, life: 2.4, velocity: [0, 0.5, 0], spread: [0.4, 0.4, 0.4], size: 0.35,
    color: ['#e0c2ff', '#ffffff', '#b07bff'], intensity: 2.4, twinkle: 8, sprite: 'sparkle', seed: 70,
  })
  return (dt, t) => {
    for (let i = 0; i < icons.length; i++) {
      icons[i].position.y = 9.6 + Math.sin(t * 1.4 + i * 0.9) * 0.35
      icons[i].rotation.y = Math.PI / 2 + Math.sin(t * 0.8 + i) * 0.45
    }
  }
}

// Small props on each stall's counter and shelf.
function goods(g, id) {
  if (id === 'pets') {
    for (const [x, c] of [[-1.8, '#ffb3d1'], [0, '#9fe0ff'], [1.8, '#ffe08a']]) {
      block(g, 0.8, 0.8, 0.8, x, 2.0, 1.1, c)
      block(g, 0.14, 0.14, 0.05, x - 0.18, 2.55, 1.52, '#10142b')
      block(g, 0.14, 0.14, 0.05, x + 0.18, 2.55, 1.52, '#10142b')
      block(g, 0.2, 0.25, 0.2, x - 0.28, 2.8, 1.1, c)
      block(g, 0.2, 0.25, 0.2, x + 0.28, 2.8, 1.1, c)
    }
    for (let k = 0; k < 4; k++) block(g, 0.5, 0.6, 0.5, -1.8 + k * 1.2, 2.8, -2.0, '#a5d86a')
  } else if (id === 'enchant') {
    for (const [x, c] of [[-2, '#b06bff'], [-0.7, '#5ff4ff'], [0.7, '#ff6ad5'], [2, '#7bff9a']]) {
      const bottle = cyl(g, 0.28, 0.6, x, 2.0, 1.1, brick(c, { smooth: true, emissive: c, emissiveIntensity: 0.6 }), 12)
      bottle.castShadow = false
      cyl(g, 0.1, 0.25, x, 2.6, 1.1, '#e8e8f0', 8)
    }
    for (let k = 0; k < 5; k++) block(g, 0.6, 0.9 - (k % 2) * 0.2, 0.45, -2 + k, 2.8, -2.0, ['#6a2bd6', '#2a4fd6', '#d62b6a'][k % 3])
  } else if (id === 'upgrade') {
    for (const x of [-1.6, 1.6]) {
      const gear = new Mesh(new CylinderGeometry(0.6, 0.6, 0.25, 10), smooth('#9aa3b8', { metal: 0.6, rough: 0.35 }))
      gear.rotation.x = Math.PI / 2
      gear.position.set(x, 2.6, 1.1)
      g.add(gear)
    }
    block(g, 1.2, 0.5, 0.7, 0, 2.0, 1.1, '#ef3b3b')
    for (let k = 0; k < 5; k++) block(g, 0.25, 0.9, 0.25, -2 + k, 2.8, -2.0, '#3fe04a')
  } else {
    for (let k = 0; k < 4; k++) {
      for (let j = 0; j <= k % 3; j++) cyl(g, 0.32, 0.12, -1.8 + k * 1.2, 2.0 + j * 0.13, 1.1, '#ffd21f', 14)
    }
    block(g, 1.4, 0.9, 0.8, 0, 2.8, -2.0, '#7b4a1f')
    block(g, 1.2, 0.3, 0.6, 0, 3.7, -2.0, '#ffd21f')
  }
}
