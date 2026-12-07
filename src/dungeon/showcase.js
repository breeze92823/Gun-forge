import { BoxGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import { DUNGEON, ORES } from '../config.js'
import { state } from '../state.js'
import { label } from '../propkit.js'
import { formatNum } from '../hud/hud.js'
import { burst } from '../fx/particles.js'
import { makeEnemy } from './enemy.js'
import { themeOf, toWorld, zoneFace } from './arena.js'

// Lane motivation, Phase 2 (anticipation; feel and information only, no rewards):
//  - preview: the next boss as a dark silhouette in the first locked yard, with its best drop;
//  - zoneReveal(): the title card the first time a player reaches a new theme;
//  - bossIntro() / bossBar: the boss name card and a top HP bar split in thirds;
//  - crownPop(): a gold crown flying off a beaten boss;
//  - createShelf(): the hub's Boss Crown shelf next to the DUNGEON gate (lit = beaten once).
const N = DUNGEON.zones
const EVERY = DUNGEON.bossEvery
const KINDS = DUNGEON.enemy.kinds
export const bossOf = (k) => `${KINDS[(k - 1) % KINDS.length].name} King`
export const bossScale = (k) => DUNGEON.bossScale + (k / EVERY - 1) * 0.08
// The boss stage the player is heading for next (strictly after their highest stage).
export const nextBoss = () => Math.ceil((state.stage + 1) / EVERY) * EVERY
const beaten = (k) => (state.kills?.[k] ?? 0) > 0

// --- DOM -----------------------------------------------------------------------------------------
const CSS = `
.zs { position: fixed; inset: 0; pointer-events: none; z-index: 22; font-family: 'Fredoka', 'Arial Black', system-ui, sans-serif; --u: clamp(0.5px, 0.118vmin, 1.2px); color: #fff; }
.zs-card { position: absolute; left: 50%; top: 40%; transform: translate(-50%, -50%); text-align: center; opacity: 0; white-space: nowrap; }
.zs-card small { display: block; font-size: calc(var(--u) * 30); font-weight: 700; letter-spacing: 0.3em; color: var(--c, #ffd21f); }
.zs-card b { display: block; font-size: calc(var(--u) * 78); font-weight: 700; line-height: 1.05; }
.zs-card span { display: block; font-size: calc(var(--u) * 28); font-weight: 700; opacity: 0.9; }
.zs-card i { display: block; height: calc(var(--u) * 6); margin: calc(var(--u) * 10) auto; width: 0; background: var(--c, #ffd21f); border-radius: 4px; box-shadow: 0 0 calc(var(--u) * 18) var(--c, #ffd21f); }
.zs-card.show { animation: zs-card 3.4s cubic-bezier(0.2, 0.9, 0.3, 1) forwards; }
.zs-card.show i { animation: zs-line 3.4s ease-out forwards; }
.zs-card.boss b { color: #ff5a6a; }
@keyframes zs-card { 0% { opacity: 0; transform: translate(-50%, -50%) scale(1.35); letter-spacing: 0.25em; } 14% { opacity: 1; transform: translate(-50%, -50%) scale(1); letter-spacing: 0.02em; } 80% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -54%) scale(0.98); } }
@keyframes zs-line { 0% { width: 0; } 25% { width: 80%; } 100% { width: 80%; } }
.zs-boss { position: absolute; left: 50%; top: 27%; transform: translateX(-50%); width: min(70vw, calc(var(--u) * 560)); text-align: center; display: none; }
.zs-boss.on { display: block; }
.zs-boss b { display: block; font-size: calc(var(--u) * 30); font-weight: 700; color: #ffd0d4; margin-bottom: calc(var(--u) * 6); }
.zs-boss .bar { position: relative; height: calc(var(--u) * 26); border: calc(var(--u) * 4) solid #10142b; border-radius: calc(var(--u) * 12); background: #3a0a14; overflow: hidden; }
.zs-boss .bar em { position: absolute; left: 0; top: 0; bottom: 0; width: 100%; background: linear-gradient(#ff5a6a, #c8102e); transition: width 0.15s ease-out; }
.zs-boss .bar u { position: absolute; top: 0; bottom: 0; width: calc(var(--u) * 4); background: #10142b; }
.zs-boss.hit .bar { animation: zs-hit 0.5s ease-out; }
@keyframes zs-hit { 0% { box-shadow: 0 0 calc(var(--u) * 30) #ffd21f; transform: scale(1.06); } 100% { box-shadow: none; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .zs-card.show { animation-duration: 2.4s; } }
`
let layer = null
let card = null
let boss = null
let bossFill = null
function dom() {
  if (layer) return
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  layer = document.createElement('div')
  layer.className = 'zs'
  card = document.createElement('div')
  card.className = 'zs-card outline'
  boss = document.createElement('div')
  boss.className = 'zs-boss outline'
  boss.innerHTML = '<b></b><div class="bar"><em></em><u style="left:33.3%"></u><u style="left:66.6%"></u></div>'
  bossFill = boss.querySelector('em')
  layer.append(card, boss)
  document.body.appendChild(layer)
}
function showCard(cls, color, small, big, sub) {
  dom()
  card.className = `zs-card outline ${cls}`
  card.style.setProperty('--c', color)
  card.innerHTML = '<small></small><b></b><i></i><span></span>'
  card.querySelector('small').textContent = small
  card.querySelector('b').textContent = big
  card.querySelector('span').textContent = sub
  void card.offsetWidth
  card.classList.add('show')
}

// Theme t (0-based) reached for the first time.
export function zoneReveal(t) {
  const T = DUNGEON.themes[t]
  const first = t * 5 + 1
  showCard('', T.pillar, `ZONE ${t + 1}`, T.name.toUpperCase(), `Stages ${first}–${Math.min(N, first + 4)}`)
}
// A theme counts as new until the player has a kill in one of its stages.
export function themeIsNew(k) {
  const first = Math.floor((k - 1) / 5) * 5 + 1
  for (let s = first; s < first + 5; s++) if (beaten(s)) return false
  return true
}

export function bossIntro(k) {
  showCard('boss', '#ff3b5a', `STAGE ${k}  ·  BOSS`, bossOf(k), beaten(k) ? 'Beaten before. Again!' : 'First encounter')
}

// The boss HP bar: show(name) / set(0..1) -> the third it is in (0, 1, 2) / hide().
export const bossBar = {
  third: 0,
  show(name) {
    dom()
    boss.querySelector('b').textContent = name
    bossFill.style.width = '100%'
    boss.classList.add('on')
    this.third = 0
  },
  set(frac) {
    if (!boss) return 0
    bossFill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`
    const third = frac > 2 / 3 ? 0 : frac > 1 / 3 ? 1 : 2
    if (third > this.third) {
      this.third = third
      boss.classList.remove('hit')
      void boss.offsetWidth
      boss.classList.add('hit')
      return third
    }
    return 0
  },
  hide() {
    boss?.classList.remove('on')
  },
}

// --- 3D -------------------------------------------------------------------------------------------
const gold = new MeshStandardMaterial({ color: '#ffc21a', emissive: '#6a4400', roughness: 0.35, metalness: 0.4 })
const gem = new MeshStandardMaterial({ color: '#ff2a4a', emissive: '#ff2a4a', emissiveIntensity: 0.8 })
const dim = new MeshStandardMaterial({ color: '#3a3f58', emissive: '#10142b', roughness: 0.8, transparent: true, opacity: 0.55 })
const cube = new BoxGeometry(1, 1, 1)
function crown(lit, s = 1) {
  const g = new Group()
  const m = lit ? gold : dim
  const add = (w, h, d, x, y, z, mat = m) => {
    const b = new Mesh(cube, mat)
    b.scale.set(w * s, h * s, d * s)
    b.position.set(x * s, y * s, z * s)
    b.castShadow = lit
    g.add(b)
  }
  add(1.05, 0.28, 1.05, 0, 0.14, 0)
  for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4], [0, 0.45], [0, -0.45]]) add(0.2, 0.32, 0.2, x, 0.44, z)
  if (lit) add(0.22, 0.22, 0.1, 0, 0.16, 0.53, gem)
  return g
}

// Crowns flying up off beaten bosses: up, spin, shrink away.
const flying = []
export function crownPop(scene, x, y, z) {
  const c = crown(true, 1.6)
  c.position.set(x, y, z)
  scene.add(c)
  flying.push({ c, t: 0, y })
  burst(x, y, z, { count: 60, speed: 7, up: 6, spread: 1, life: 1.2, gravity: 6, size: 0.3, color: ['#ffd21f', '#fff1a0', '#ffffff'], intensity: 3.2, sprite: 'sparkle' })
}
function updateCrowns(dt) {
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i]
    f.t += dt
    const k = f.t / 1.8
    f.c.position.y = f.y + Math.sin(Math.min(1, k) * Math.PI * 0.5) * 4
    f.c.rotation.y += dt * (4 + k * 6)
    f.c.scale.setScalar(k < 0.75 ? 1 : Math.max(0.001, (1 - k) / 0.25))
    if (k >= 1) {
      f.c.removeFromParent()
      flying.splice(i, 1)
    }
  }
}

// The next boss, waiting as a silhouette in the first yard past the player's highest stage.
export function createPreview(scene) {
  const SIL = { name: '', skin: '#2a2140', shirt: '#1a1430', pants: '#120e22', face: 'grin' }
  let fig = null
  let tags = []
  let key = ''
  function clear() {
    fig?.dispose()
    fig = null
    for (const t of tags) {
      t.removeFromParent()
      t.material.map?.dispose()
      t.material.dispose()
    }
    tags = []
  }
  function build(B, zone) {
    clear()
    fig = makeEnemy(SIL, 1, { boss: true, scale: bossScale(B) })
    fig.group.traverse((o) => o.isSprite && (o.visible = false)) // no HP bar
    const w = toWorld(0, zoneFace(zone) + 5)
    fig.group.position.set(w.x, 0, w.z)
    scene.add(fig.group)
    const ore = ORES[Math.min(ORES.length - 1, DUNGEON.oreTier(B) + 1)]
    const top = fig.group.position.y + 3.25 * 0.8 * bossScale(B) + 2.2
    const name = label(`NEXT BOSS: STAGE ${B}\n${bossOf(B)}`, 3.4, { color: '#ffb0bc', outline: '#10142b' })
    name.position.set(w.x, top + 1.8, w.z)
    const drop = label(`Drops ${ore.name}\n${ore.pow > 1 ? `Forges guns up to ×${ore.pow} power` : `Worth $${formatNum(ore.value)} each`}`, 2.6, { color: ore.glow, outline: '#10142b' })
    drop.position.set(w.x, 1.6, w.z + 3.2)
    for (const t of [name, drop]) {
      t.renderOrder = 3
      scene.add(t)
    }
    tags = [name, drop]
  }
  return {
    // on: the player is in the dungeon. Rebuilds when the target boss changes.
    update(dt, on) {
      updateCrowns(dt)
      const B = nextBoss()
      const zone = state.stage + 1
      const want = on && B <= N && zone <= N ? `${B}|${zone}` : ''
      if (want !== key) {
        key = want
        if (want) build(B, zone)
        else clear()
      }
      if (fig) fig.animate(dt, 0)
    },
  }
}

// The hub shelf: one pedestal per boss stage beside the DUNGEON gate (gate = { x, z, halfWidth }).
export function createShelf(scene, gate) {
  const bosses = []
  for (let k = EVERY; k <= N; k += EVERY) bosses.push(k)
  const root = new Group()
  root.position.set(gate.x - 5.5, 0, gate.z + 11.8)
  scene.add(root)
  const stone = new MeshStandardMaterial({ color: '#2a2f4a', roughness: 0.8 })
  const trims = bosses.map((k) => new MeshStandardMaterial({ color: themeOf(k).pillar, roughness: 0.6 }))
  const slots = bosses.map((k, i) => {
    const g = new Group()
    g.position.set(0, 0, i * 2.05)
    const base = new Mesh(cube, stone)
    base.scale.set(1.8, 1.3, 1.8)
    base.position.y = 0.65
    base.castShadow = base.receiveShadow = true
    const trim = new Mesh(cube, trims[i])
    trim.scale.set(1.95, 0.18, 1.95)
    trim.position.y = 1.36
    g.add(base, trim)
    root.add(g)
    return { k, g, lit: null, c: null, tag: null }
  })
  let head = null
  let count = null
  let t = 0
  function refresh() {
    let n = 0
    for (const s of slots) {
      const lit = beaten(s.k)
      if (lit) n++
      if (lit === s.lit) continue
      s.lit = lit
      s.c?.removeFromParent()
      s.c = crown(lit, 0.9)
      s.c.position.y = 1.5
      s.c.rotation.y = -Math.PI / 2
      s.g.add(s.c)
      if (s.tag) {
        s.tag.removeFromParent()
        s.tag.material.map?.dispose()
        s.tag.material.dispose()
      }
      s.tag = label(lit ? `Stage ${s.k}\n${bossOf(s.k)}` : `Stage ${s.k}\n???`, 0.75, { color: lit ? '#ffffff' : '#9aa3c8', outline: '#10142b' })
      s.tag.position.y = 3.2
      s.g.add(s.tag)
    }
    if (n !== count) {
      count = n
      if (head) {
        head.removeFromParent()
        head.material.map?.dispose()
        head.material.dispose()
      }
      head = label(`BOSS CROWNS ${n}/${slots.length}`, 1.3, { color: '#ffd21f', outline: '#10142b' })
      head.position.set(0, 4.6, (slots.length - 1) * 1.025)
      root.add(head)
    }
  }
  refresh()
  return {
    update(dt, time) {
      t += dt
      if (t > 1) {
        t = 0
        refresh()
      }
      for (const s of slots) if (s.c && s.lit) s.c.rotation.y = time * 0.8 + s.k
    },
  }
}
