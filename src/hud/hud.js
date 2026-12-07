import './hud.css'
import { Vector3 } from 'three'
import { ECONOMY, HUB, ORES, WORKSHOP } from '../config.js'
import { onKey } from '../input.js'
import { bagSize, buyUpgrade, onChange, set, spend, state, upgradeCost, xpNeeded } from '../state.js'
import { ICONS } from './icons.js'
import { shotDamage } from '../meta/bonus.js'
import * as sfx from '../audio/sfx.js'
import { isMuted, setDucked, toggleMuted } from '../audio/core.js'

// The game HUD, plain DOM over the canvas:
//  objective banner, FREE REWARD + menu grid (left), Cash / backpack / tokens,
//  damage + level bar + four Cash-priced damage upgrades (bottom), quests / sound /
//  settings (top right), toasts, floating damage numbers and a window shell.
// Sizes are in --u units (see hud.css) so everything scales with the screen.

const fmt = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : Math.floor(n).toLocaleString('en-US'))
export const formatNum = fmt

function el(tag, cls, html = '', parent = null) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  parent?.appendChild(e)
  return e
}

// Press feedback on pointerdown (instant on touch), then the action.
function tap(node, fn) {
  node.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    node.classList.add('press')
    sfx.uiClick()
    fn(e)
  })
  const up = () => node.classList.remove('press')
  node.addEventListener('pointerup', up)
  node.addEventListener('pointerleave', up)
  node.addEventListener('pointercancel', up)
}

let root = null
let toasts = null
let popLayer = null
let opts = {}

// Menu buttons: key badge (never P), colours, red notification dot.
const MENU = [
  { id: 'shop', label: 'Shop', key: 'M', c1: '#ff6b6b', c2: '#d62b3b' },
  { id: 'backpack', label: 'Backpack', key: 'C', c1: '#5aa8ff', c2: '#2a5fd0' },
  { id: 'index', label: 'Index', key: 'U', c1: '#4fd96a', c2: '#23974a' },
  { id: 'rebirth', label: 'Rebirth', key: 'B', c1: '#c07bff', c2: '#7a3fd6', badge: '%' },
  { id: 'daily', label: 'Daily', key: 'Z', c1: '#4fd96a', c2: '#1f8a3f', dot: true },
  { id: 'spin', label: 'Spin', key: 'T', c1: '#ffb33a', c2: '#e2721a', dot: true },
  { id: 'advent', label: 'Advent', key: 'K', c1: '#5a8bff', c2: '#2a3fb0', dot: true },
]

export function installHud(options = {}) {
  opts = options
  root = el('div', 'hud', '', document.body)

  // Objective (tutorial steps in the hub, the stage goal in the dungeon) + an optional sub-line.
  objective = el('div', 'hud-objective outline hide', '<span class="t"></span><span class="sub"></span>', root)
  counter = el('div', 'hud-counter outline hide', '', root)
  bannerEl = el('div', 'hud-banner outline', '', root)
  hurt = el('div', 'hud-hurt', '', root)
  cross = el('div', 'hud-cross', '<i></i>', root)

  // --- Left column ---
  const left = el('div', 'hud-left', '', root)
  const free = el('div', 'hud-free', 'FREE REWARD', left)
  tap(free, () => openWindow('daily'))
  const grid = el('div', 'hud-grid', '', left)
  for (const m of MENU) {
    const b = el('button', 'hud-btn', `${ICONS[m.id]}<span class="lbl outline">${m.label}</span><span class="key">${m.key}</span>`, grid)
    b.style.setProperty('--c1', m.c1)
    b.style.setProperty('--c2', m.c2)
    if (m.dot) el('span', 'dot', '!', b)
    tap(b, () => openWindow(m.id))
    // In the dungeon only Back (B) and Backpack (C) answer.
    onKey(`Key${m.key}`, () => {
      if (!inDungeon) return openWindow(m.id)
      if (m.key === 'B') opts.onBack?.()
      else if (m.key === 'C') openWindow('backpack')
    })
  }
  // Dungeon: Back + Backpack replace the menu grid.
  const dgrid = el('div', 'hud-grid hud-dgrid', '', left)
  for (const d of [
    { id: 'back', label: 'Back', key: 'B', c1: '#ff6b6b', c2: '#c8202e', fn: () => opts.onBack?.() },
    { id: 'backpack', label: 'Backpack', key: 'C', c1: '#5aa8ff', c2: '#2a5fd0', fn: () => openWindow('backpack') },
  ]) {
    const b = el('button', 'hud-btn', `${ICONS[d.id]}<span class="lbl outline">${d.label}</span><span class="key">${d.key}</span>`, dgrid)
    b.style.setProperty('--c1', d.c1)
    b.style.setProperty('--c2', d.c2)
    tap(b, d.fn)
  }
  const stats = el('div', 'hud-stats', '', left)
  const bp = el('div', 'hud-stat bp outline', `${ICONS.backpack}<span>0/4</span>`, stats)
  const cash = el('div', 'hud-stat outline', `${ICONS.cash}<span>0</span>`, stats)
  const tokens = el('div', 'hud-stat outline', `${ICONS.token}<span>0</span>`, stats)

  // --- Bottom bar ---
  const bottom = el('div', 'hud-bottom', '', root)
  const dmg = el('div', 'hud-damage', '', bottom)
  const level = el('div', 'hud-level', '<div class="fill"></div><div class="lv outline"></div><div class="xp outline"></div>', bottom)
  // Dungeon bottom: level, HP bar, a thin XP bar.
  const dbottom = el('div', 'hud-dbottom', `<div class="lv outline"></div><div class="hp">${ICONS.heart}<div class="fill"></div><span class="outline"></span></div><div class="xpbar"><div></div></div>`, bottom)
  hpFill = dbottom.querySelector('.hp .fill')
  hpText = dbottom.querySelector('.hp span')
  ammoEl = el('div', 'hud-ammo outline', `${ICONS.ammo}<span></span>`, root)
  ammoText = ammoEl.querySelector('span')
  const ups = el('div', 'hud-ups', '', bottom)
  const upBtns = ECONOMY.upgrades.map((u, i) => {
    const b = el('button', `hud-up ${u.color}`, `${ICONS.burst}<span class="add outline">+${u.add}</span><span class="cost outline">${ICONS.cash}<span></span></span>`, ups)
    tap(b, () => {
      if (buyUpgrade(i)) {
        sfx.purchase()
        popScreen(b, `+${u.add} Damage`, 'lvl')
      } else {
        sfx.denied()
        toast(`Need ${fmt(upgradeCost(i) - state.cash)} more Cash`, 'bad')
      }
    })
    return b
  })

  // --- Top right ---
  const tr = el('div', 'hud-tr', '', root)
  const cam = el('button', 'hud-sq cam', '<span class="outline">1ST</span>', tr)
  tap(cam, () => opts.onCam?.())
  camLabel = cam.querySelector('span')
  const quests = el('button', 'hud-sq', `${ICONS.quest}<span class="cnt outline">0/3</span>`, tr)
  tap(quests, () => openWindow('quests'))
  // Inside Boxity its own menu holds sound and graphics, so the game draws neither button.
  if (!opts.platformMenu) {
    const mute = el('button', 'hud-sq', isMuted() ? ICONS.muted : ICONS.sound, tr)
    tap(mute, () => {
      toggleMuted()
      mute.innerHTML = isMuted() ? ICONS.muted : ICONS.sound
    })
    const gear = el('button', 'hud-sq', ICONS.gear, tr)
    tap(gear, () => openWindow('settings'))
  }

  toasts = el('div', 'hud-toasts', '', root)
  popLayer = el('div', '', '', root)

  // --- Bind state ---
  let lastCash = state.cash
  let lastDmg = state.damage
  const bump = (node) => {
    node.classList.remove('bump')
    void node.offsetWidth
    node.classList.add('bump')
  }
  onChange((s) => {
    bp.querySelector('span').textContent = `${s.ores.length}/${bagSize()}`
    dbottom.querySelector('.lv').textContent = `Lv. ${s.level}`
    dbottom.querySelector('.xpbar div').style.width = `${Math.min(100, (s.xp / xpNeeded()) * 100)}%`
    cash.querySelector('span').textContent = fmt(s.cash)
    tokens.querySelector('span').textContent = fmt(s.tokens)
    dmg.textContent = `${fmt(shotDamage('fight'))} Damage`
    level.querySelector('.lv').textContent = `Lv. ${s.level}`
    level.querySelector('.xp').textContent = `${s.xp}/${xpNeeded()}`
    level.querySelector('.fill').style.width = `${Math.min(100, (s.xp / xpNeeded()) * 100)}%`
    upBtns.forEach((b, i) => {
      const c = upgradeCost(i)
      b.querySelector('.cost span').textContent = fmt(c)
      b.classList.toggle('poor', s.cash < c)
    })
    if (s.cash > lastCash) bump(cash)
    if (s.damage !== lastDmg) bump(dmg)
    lastCash = s.cash
    lastDmg = s.damage
  })
}

// --- Objective, dungeon HUD -------------------------------------------------------------------
let objective = null
let counter = null
let bannerEl = null
let hurt = null
let cross = null
let hpFill = null
let hpText = null
let ammoEl = null
let ammoText = null
let camLabel = null
let inDungeon = false

// text null = hidden. sub: a smaller second line ('' = none).
export function setObjective(text, sub = '') {
  if (!objective) return
  objective.classList.toggle('hide', !text)
  if (!text) return
  const t = objective.querySelector('.t')
  const s = objective.querySelector('.sub')
  if (t.textContent !== text) t.textContent = text
  if (s.textContent !== sub) s.textContent = sub
}

export function setDungeonHud(on) {
  inDungeon = on
  root?.classList.toggle('dgn', on)
  if (!on) {
    cross?.classList.remove('on')
    hurt?.classList.remove('flash')
  }
}

// The big "0/1 Enemy" line under the objective; null hides it.
export function setEnemyCounter(text) {
  if (!counter) return
  counter.classList.toggle('hide', !text)
  if (text && counter.textContent !== text) {
    counter.textContent = text
    counter.classList.remove('popin')
    void counter.offsetWidth
    counter.classList.add('popin')
  }
}

let lastHp = ''
export function setHp(hp, max) {
  const key = `${Math.ceil(hp)}/${max}`
  if (key === lastHp || !hpFill) return
  lastHp = key
  hpFill.style.width = `${Math.max(0, Math.min(100, (hp / max) * 100))}%`
  hpText.textContent = `${Math.ceil(hp)} / ${max}`
}

let lastAmmo = ''
export function setAmmo(n, mag, reloading) {
  const key = reloading ? 'r' : `${n}/${mag}`
  if (key === lastAmmo || !ammoText) return
  lastAmmo = key
  ammoText.textContent = reloading ? 'Reloading...' : `${n} / ${mag}`
  ammoEl.classList.toggle('low', !reloading && n <= Math.ceil(mag / 4))
}

export function setCrosshair(onTarget) {
  cross?.classList.toggle('on', onTarget)
}

export function setCameraLabel(firstPerson) {
  if (camLabel) camLabel.textContent = firstPerson ? '1ST' : '3RD'
}

export function hurtFlash() {
  if (!hurt) return
  hurt.classList.remove('flash')
  void hurt.offsetWidth
  hurt.classList.add('flash')
}

// A centre-screen bar (e.g. "Eliminated Shambler"). html: trusted markup only.
let bannerTimer = 0
export function banner(html, life = 2.8) {
  if (!bannerEl) return
  bannerEl.innerHTML = html
  bannerEl.classList.remove('show')
  void bannerEl.offsetWidth
  bannerEl.classList.add('show')
  clearTimeout(bannerTimer)
  bannerTimer = setTimeout(() => bannerEl.classList.remove('show'), life * 1000)
}

// --- Toasts --------------------------------------------------------------------------------
export function toast(text, kind = '', life = 2.6) {
  if (!toasts) return
  const t = el('div', `hud-toast outline ${kind}`, '', toasts)
  t.textContent = text
  t.style.setProperty('--life', `${life}s`)
  sfx.toastPop()
  setTimeout(() => t.remove(), (life + 0.5) * 1000)
  while (toasts.children.length > 3) toasts.firstChild.remove()
}

// --- Floating numbers (world-anchored) ------------------------------------------------------
const pops = [] // { node, pos, age, life, rise, dx }
const POOL = 28
const v = new Vector3()
export function popWorld(x, y, z, text, cls = '', life = 0.9) {
  if (!popLayer) return
  let p = pops.find((q) => q.age >= q.life)
  if (!p) {
    if (pops.length >= POOL) p = pops.reduce((a, b) => (a.age > b.age ? a : b))
    else {
      p = { node: el('div', 'pop outline', '', popLayer), pos: new Vector3(), age: 0, life: 1, dx: 0 }
      pops.push(p)
    }
  }
  p.node.className = `pop outline ${cls}`
  p.node.textContent = text
  p.pos.set(x, y, z)
  p.age = 0
  p.life = life
  p.dx = (Math.random() - 0.5) * 60
  p.node.style.display = ''
}

// A number that pops from a DOM element (bottom bar purchases).
function popScreen(node, text, cls) {
  const r = node.getBoundingClientRect()
  const d = el('div', `pop outline ${cls}`, '', popLayer)
  d.textContent = text
  d.style.transition = 'transform 0.9s cubic-bezier(0.2, 0.8, 0.3, 1), opacity 0.9s'
  d.style.transform = `translate(${r.left + r.width / 2}px, ${r.top}px) translate(-50%, -100%)`
  requestAnimationFrame(() => {
    d.style.transform = `translate(${r.left + r.width / 2}px, ${r.top - 70}px) translate(-50%, -100%) scale(1.2)`
    d.style.opacity = '0'
  })
  setTimeout(() => d.remove(), 1000)
}

export function updateHud(camera, dt) {
  const w = window.innerWidth
  const h = window.innerHeight
  for (const p of pops) {
    if (p.age >= p.life) continue
    p.age += dt
    const k = p.age / p.life
    if (k >= 1) {
      p.node.style.display = 'none'
      continue
    }
    v.copy(p.pos).project(camera)
    if (v.z > 1) {
      p.node.style.display = 'none'
      continue
    }
    p.node.style.display = ''
    const x = (v.x * 0.5 + 0.5) * w + p.dx * k
    const y = (-v.y * 0.5 + 0.5) * h - 90 * (1 - (1 - k) * (1 - k))
    const s = k < 0.15 ? 0.6 + (k / 0.15) * 0.7 : 1.3 - (k - 0.15) * 0.4
    p.node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(2)})`
    p.node.style.opacity = k > 0.7 ? ((1 - k) / 0.3).toFixed(2) : '1'
  }
}

// --- Guns (Shop) -------------------------------------------------------------------------------
export const GUNS = [
  { id: 'starter', name: 'Starter Blaster', perk: 'Base damage', price: 0, mult: 1 },
  { id: HUB.freeGun.gun, name: HUB.freeGun.name, perk: '+50% Damage', price: 0, mult: 1.5, free: true },
  ...HUB.showroom.map((s) => ({ id: s.gun, name: s.name, perk: s.perk, price: s.price, mult: 1 + (parseInt(s.perk.replace(/[^0-9]/g, ''), 10) || 100) / 100 })),
]
export function gunMultiplier(id) {
  // Forged guns ('f-...', forge/) carry their own multiplier.
  // A Workshop level (u) adds WORKSHOP.per each.
  if (typeof id === 'string' && id.startsWith('f-')) {
    const g = state.forged?.find((x) => x.id === id)
    return g ? g.m * (1 + WORKSHOP.per * (g.u ?? 0)) : 1
  }
  return GUNS.find((g) => g.id === id)?.mult ?? 1
}
export function ownsGun(id) {
  const g = GUNS.find((x) => x.id === id)
  if (!g) return false
  if (id === 'starter') return true
  if (g.free) return state.freeGun
  return !!state.owned[id]
}

// --- Windows ---------------------------------------------------------------------------------
// Other modules can own a window: registerWindow('backpack', { title, cls, render(body) }) (forge/).
const custom = new Map()
export function registerWindow(id, def) {
  custom.set(id, def)
}
let openWin = null
export function closeWindow() {
  if (!openWin) return
  openWin.remove()
  openWin = null
  setDucked(false)
}
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && openWin) closeWindow()
})

export function openWindow(id) {
  closeWindow()
  const back = el('div', 'win-back', '', document.body)
  const win = el('div', 'win', '', back)
  const title = el('h2', '', '', win)
  const x = el('button', 'x', '✕', win)
  const body = el('div', 'body', '', win)
  tap(x, closeWindow)
  back.addEventListener('pointerdown', (e) => {
    if (e.target === back) closeWindow()
  })
  openWin = back
  setDucked(true)
  const titles = { shop: 'Shop', backpack: 'Backpack', index: 'Index', rebirth: 'Rebirth', daily: 'Daily Reward', spin: 'Spin',advent: 'Advent Calendar', quests: 'Quests', settings: 'Settings' }
  title.textContent = titles[id] ?? id
  const def = custom.get(id)
  if (def) {
    title.textContent = def.title ?? title.textContent
    if (def.cls) win.classList.add(...def.cls.split(' '))
    def.render(body)
  } else if (id === 'shop') renderShop(body)
  else if (id === 'settings') renderSettings(body)
  else if (id === 'spin') body.innerHTML = '<div class="note">Walk to the big <b>Spin</b> wheel by the Winter Shop for a free spin!</div>'
  else if (id === 'backpack') renderBackpack(body)
  else body.innerHTML = '<div class="note">Coming with the next update!</div>'
}

function renderShop(body) {
  body.innerHTML = ''
  for (const g of GUNS) {
    const row = el('div', 'row', '', body)
    el('div', 'ico', ICONS.burst, row)
    const info = el('div', '', `<b class="outline">${g.name}</b><small>${g.perk}</small>`, row)
    info.style.minWidth = '0'
    const owned = ownsGun(g.id)
    const equipped = state.equipped === g.id
    const b = el('button', `buy ${equipped ? 'on' : owned ? 'owned' : ''}`, '', row)
    if (equipped) b.textContent = 'Equipped'
    else if (owned) b.textContent = 'Equip'
    else if (g.free) b.textContent = 'Claim at the FREE pedestal'
    else b.innerHTML = `${ICONS.cash}<span>${fmt(g.price)}</span>`
    if (g.free && !owned) b.disabled = true
    tap(b, () => {
      if (equipped || b.disabled) return
      if (!owned) {
        if (!spend(g.price)) {
          sfx.denied()
          toast(`Need ${fmt(g.price - state.cash)} more Cash`, 'bad')
          return
        }
        set('owned', { ...state.owned, [g.id]: true })
        sfx.purchase()
        toast(`Bought ${g.name}!`, 'good')
      }
      set('equipped', g.id)
      opts.onEquip?.(g.id)
      renderShop(body)
    })
  }
}

function renderBackpack(body) {
  const n = state.ores.length
  if (!n) {
    body.innerHTML = `<div class="note">Your backpack holds <b>${bagSize()}</b> ores. It's empty: clear a <b>Dungeon</b> stage to find one!</div>`
    return
  }
  body.innerHTML = `<div class="note">${n}/${bagSize()} ores. Bring them to the <b>Forge</b>.</div>`
  const counts = {}
  for (const id of state.ores) counts[id] = (counts[id] ?? 0) + 1
  for (const [id, count] of Object.entries(counts)) {
    const ore = ORES.find((o) => o.id === id)
    const row = el('div', 'row', '', body)
    const ico = el('div', 'ico', '', row)
    ico.style.background = `radial-gradient(circle at 40% 35%, ${ore?.glow ?? '#fff'}, ${ore?.color ?? '#888'} 60%, rgba(0,0,0,0.3))`
    el('div', '', `<b class="outline">${ore?.name ?? id}</b><small>Dungeon ore</small>`, row)
    el('div', 'outline', `x${count}`, row).style.fontSize = 'calc(var(--u) * 30)'
  }
}

function renderSettings(body) {
  body.innerHTML = ''
  const q = el('label', 'opt', '<span>Graphics</span>', body)
  const sel = el('select', '', ['Low', 'Medium', 'High', 'Ultra'].map((n) => `<option>${n}</option>`).join(''), q)
  sel.value = opts.getQuality?.() ?? 'High'
  sel.addEventListener('change', () => opts.setQuality?.(sel.value))
  const s = el('label', 'opt', '<span>Sound</span>', body)
  const m = el('button', 'buy', isMuted() ? 'Off' : 'On', s)
  tap(m, () => {
    toggleMuted()
    m.textContent = isMuted() ? 'Off' : 'On'
  })
  el('div', 'note', 'Move: WASD / joystick · Jump: Space · Sprint: Shift · Interact: E / tap the prompt · Camera: V · Day/Night: N · Dungeon: aim at an enemy to fire (or hold the mouse button) · Back: B', body)
}
