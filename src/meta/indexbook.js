import { ARMOR, AURAS, DUNGEON, FORGE, INDEX, ORES, PETS } from '../config.js'
import { onChange, set, state } from '../state.js'
import { formatNum, GUNS, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { gunThumb, objectThumb } from '../forge/models.js'
import { gunMesh } from '../hub/guns.js'
import { oreIcon } from '../forge/backpack.js'
import { RARITIES, TYPES } from '../forge/data.js'
import { makeEnemy } from '../dungeon/enemy.js'
import { el, tap } from '../shop/ui.js'
import { grant, info } from './rewards.js'
import { indexBonus, monstersFound } from './bonus.js'
import { armorThumb, petThumb } from './models.js'
import { auraIcon, ICON } from './icons.js'

// The Index: everything you can find, as silhouettes until you do. A discovered card says
// "TAP! +N XP": tapping it (or CLAIM ALL) banks the XP. XP fills Index levels; each level has a
// reward to claim (bag slots, +Damage %, +Luck %, armor, an aura, an egg) and the claimed ones
// add up to the Index Bonus. Monsters (dungeon stages) have their own track: the share discovered
// is +Boss Damage and pays milestone rewards.
// Discovery is remembered in state.seen (selling a gun keeps it discovered).

const ORE_RANK = Object.fromEntries(ORES.map((o, i) => [o.id, i]))
const ORE_FOR_RARITY = ['stone', 'copper', 'iron', 'frost', 'gold', 'void', 'void']
const RANKS = ['Rookie', 'Seeker', 'Collector', 'Curator', 'Archivist', 'Historian', 'Scholar', 'Sage', 'Loremaster', 'Chronicler', 'Legend', 'Mythkeeper', 'Omniscient']

// Every Index entry by tab: { key, name, r (rarity tier), art () => html }.
const TYPE_IDS = Object.keys(TYPES)
const shopArt = (id) => () => `<img alt="" src="${objectThumb(`gun:${id}`, () => {
  const m = gunMesh(id, 1)
  m.rotation.z = 0.62
  return m
}, { yaw: 0, pitch: 0 })}">`
export const ENTRIES = {
  weapons: [
    ...GUNS.map((g) => ({ key: `g-${g.id}`, name: g.name, r: g.id === 'starter' ? 0 : Math.min(5, Math.round(Math.log2(g.mult) * 1.6) + 1), art: shopArt(g.id) })),
    ...RARITIES.flatMap((R, r) => TYPE_IDS.map((t) => ({ key: `w-${t}-${r}`, name: `${R.name} ${TYPES[t].name}`, r, art: () => `<img alt="" src="${gunThumb({ id: `f-ix-${t}${r}`, t, r, o: ORE_FOR_RARITY[r], s: 300 + r * 7 + TYPE_IDS.indexOf(t) })}">` }))),
  ].sort((a, b) => a.r - b.r),
  armor: ARMOR.map((a) => ({ key: `a-${a.id}`, name: a.name, r: a.r, art: () => `<img alt="" src="${armorThumb(a.id)}">` })).sort((a, b) => a.r - b.r),
  ores: ORES.map((o, i) => ({ key: `o-${o.id}`, name: o.name, r: o.r ?? Math.min(6, i), art: () => oreIcon(o.color) })),
  auras: AURAS.map((a, i) => ({ key: `u-${a.id}`, name: a.name, r: Math.min(6, 2 + i), art: () => auraIcon(a.colors) })),
  pets: [...PETS.list].sort((a, b) => a.r - b.r).map((p) => ({ key: `p-${p.id}`, name: p.name, r: p.r, art: () => `<img alt="" src="${petThumb(p.id)}">` })),
}
const TABS = [
  ['weapons', 'Weapons', ICON.weapon],
  ['armor', 'Armor', ICON.armor],
  ['ores', 'Ores', ICON.ores],
  ['auras', 'Auras', ICON.auras],
  ['pets', 'Pets', ICON.pets],
  ['monsters', 'Monsters', ICON.monsters],
]
const ALL = Object.values(ENTRIES).flat()
const BY_KEY = new Map(ALL.map((e) => [e.key, e]))
export const xpOf = (key) => INDEX.xp[BY_KEY.get(key)?.r ?? 0] ?? 10

// --- Discovery -----------------------------------------------------------------------------------------
function discoveredNow() {
  const keys = new Set()
  keys.add('g-starter')
  for (const g of GUNS) if (g.id !== 'starter' && (g.free ? state.freeGun : state.owned[g.id])) keys.add(`g-${g.id}`)
  for (const g of state.forged) keys.add(`w-${g.t}-${g.r}`)
  for (const id of state.armor) keys.add(`a-${id}`)
  for (const id of state.ores) keys.add(`o-${id}`)
  for (const g of state.forged) if (ORE_RANK[g.o] !== undefined) keys.add(`o-${g.o}`)
  for (const id of state.auras) keys.add(`u-${id}`)
  for (const p of state.pets) keys.add(`p-${p.k}`)
  return keys
}
function watch() {
  const seen = new Set(state.seen)
  let added = 0
  for (const k of discoveredNow()) {
    if (seen.has(k) || !BY_KEY.has(k)) continue
    seen.add(k)
    added++
  }
  if (added) set('seen', [...seen])
}

// Totals: XP banked, level reached, next threshold.
export function view() {
  const xp = state.idxClaimed.reduce((n, k) => n + (BY_KEY.has(k) ? xpOf(k) : 0), 0)
  let level = 0
  while (level < INDEX.levels.length && xp >= INDEX.levels[level]) level++
  const prev = level ? INDEX.levels[level - 1] : 0
  const next = INDEX.levels[level] ?? null
  return { xp, level, prev, next, rank: RANKS[Math.min(RANKS.length - 1, level)] }
}
export const unclaimed = () => state.seen.filter((k) => BY_KEY.has(k) && !state.idxClaimed.includes(k))
// Anything waiting (XP to tap, a level reward, a monster milestone): the Index button's dot.
export function pending() {
  if (unclaimed().length) return true
  if (state.idxLevel < view().level) return true
  const m = INDEX.monsterRewards[state.monClaimed]
  return !!m && monstersFound() / INDEX.monsters >= m.at
}

function claimKeys(keys) {
  if (!keys.length) return 0
  const xp = keys.reduce((n, k) => n + xpOf(k), 0)
  const before = view().level
  set('idxClaimed', [...state.idxClaimed, ...keys])
  shopSfx.claim(false)
  const after = view().level
  if (after > before) {
    hubSfx.levelUp()
    toast(`Index Level ${after}! Claim your reward`, 'good', 3)
  }
  return xp
}

function claimLevel() {
  const v = view()
  if (state.idxLevel >= v.level) return
  const r = INDEX.rewards[state.idxLevel]
  set('idxLevel', state.idxLevel + 1)
  if (['armor', 'aura', 'item'].includes(r.kind)) grant(r, 'index')
  shopSfx.fanfare()
  toast(`Index reward: ${rewardText(r)}`, 'good', 3)
}
function rewardText(r) {
  if (r.kind === 'bag') return `+${r.n} Bag Slot${r.n > 1 ? 's' : ''}`
  if (r.kind === 'dmgPct') return `+${Math.round(r.n * 100)}% Damage`
  if (r.kind === 'luckPct') return `+${Math.round(r.n * 100)}% Luck`
  return info(r).name
}
function rewardArt(r) {
  if (r.kind === 'bag') return ICON.bag
  if (r.kind === 'dmgPct') return ICON.burst
  if (r.kind === 'luckPct') return ICON.clover
  return info(r).art
}

// --- Monsters ----------------------------------------------------------------------------------------------
const KINDS = DUNGEON.enemy.kinds
const isBoss = (s) => s % DUNGEON.bossEvery === 0
export const monsterName = (s) => `${KINDS[(s - 1) % KINDS.length].name}${isBoss(s) ? ' King' : ''}`
const monsterArt = (s) => objectThumb(`mon:${s}`, () => {
  const e = makeEnemy(KINDS[(s - 1) % KINDS.length], 1)
  e.group.traverse((o) => {
    if (o.isSprite) o.visible = false
  })
  return e.group
}, { yaw: 0.35, pitch: 0.1 })

// --- Window ---------------------------------------------------------------------------------------------
let tab = 'weapons'
let pick = 1 // selected monster stage
function render(body) {
  body.innerHTML = ''
  const win = body.closest('.win')
  const seen = new Set(state.seen)
  const claimed = new Set(state.idxClaimed)
  // Title: "Index n/total" + CLAIM ALL.
  const h2 = win?.querySelector('h2')
  if (h2) {
    const list = tab === 'monsters' ? null : ENTRIES[tab]
    const found = list ? list.filter((e) => seen.has(e.key)).length : monstersFound()
    const total = list ? list.length : INDEX.monsters
    h2.innerHTML = `Index <span class="ix-count">${found}/${total}</span>`
    const all = el('button', 'fbtn green outline ix-all', 'CLAIM ALL', h2)
    all.disabled = !unclaimed().length
    tap(all, () => {
      const xp = claimKeys(unclaimed())
      if (xp) toast(`+${xp} Index XP`, 'good')
      render(body)
    })
  }
  const wrap = el('div', 'ix-wrap', '', body)
  const side = el('div', 'ix-side', '', wrap)
  const main = el('div', 'ix-main', '', wrap)
  const tabs = el('div', 'meta-tabs', '', main)
  for (const [id, name, icon] of TABS) {
    const b = el('button', `meta-tab ${tab === id ? 'on' : ''}`, `${icon}<span class="outline">${name}</span>`, tabs)
    tap(b, () => {
      tab = id
      render(body)
    })
  }
  if (tab === 'monsters') return renderMonsters(side, main, body)

  // Left: level, XP bar, the next level's reward, the Index Bonus.
  const v = view()
  const lvl = el('div', 'ix-card', '', side)
  const pct = v.next ? Math.min(100, ((v.xp - v.prev) / (v.next - v.prev)) * 100) : 100
  const nextR = INDEX.rewards[state.idxLevel]
  const ready = state.idxLevel < v.level
  lvl.innerHTML = `<div class="ix-lv outline">LEVEL ${v.level}</div><div class="ix-rank outline">${v.rank.toUpperCase()}</div>
    <div class="ix-bar"><i style="width:${pct}%"></i><span class="outline">${v.next ? `${v.xp - v.prev}/${v.next - v.prev} XP` : 'MAX'}</span></div>
    ${nextR ? `<div class="ix-rl outline">LEVEL ${state.idxLevel + 1} REWARD</div><div class="ix-ra">${rewardArt(nextR)}</div><div class="ix-rt outline">${rewardText(nextR).toUpperCase()}</div>` : '<div class="ix-rl outline">ALL REWARDS CLAIMED</div>'}`
  if (nextR) {
    const b = el('button', `fbtn outline ix-claim ${ready ? 'green' : 'locked'}`, ready ? 'CLAIM' : 'LOCKED', lvl)
    b.disabled = !ready
    tap(b, () => {
      claimLevel()
      render(body)
    })
  }
  const ib = indexBonus()
  el('div', 'ix-card ix-bonus', `<div class="ix-bt outline">INDEX BONUS</div><div class="ix-b">${ICON.burst}<span class="outline">+${Math.round(ib.dmg * 100)}% DAMAGE</span></div><div class="ix-b">${ICON.clover}<span class="outline">+${Math.round(ib.luck * 100)}% LUCK</span></div><div class="ix-b">${ICON.bag}<span class="outline">+${ib.bag} BAG SLOTS</span></div>`, side)

  // Right: the cards.
  const grid = el('div', 'ix-grid', '', main)
  for (const e of ENTRIES[tab]) {
    const found = seen.has(e.key)
    const done = claimed.has(e.key)
    const R = RARITIES[e.r]
    const c = el('button', `ix-cell r${e.r} ${found ? 'found' : 'hidden'} ${found && !done ? 'tapme' : ''}`, '', grid)
    c.style.setProperty('--rc', R.color)
    c.innerHTML = `<div class="ix-pic">${e.art()}</div><span class="ix-xp ${found && !done ? 'go' : ''}">${found && !done ? 'TAP! ' : ''}+${xpOf(e.key)} XP</span><b class="outline">${found ? e.name : '???'}</b><small class="outline" style="color:${R.color}">${R.name}</small>`
    tap(c, () => {
      if (!found) return hubSfx.denied()
      if (done) return toast(`${e.name} (${R.name})`, '', 1.6)
      const xp = claimKeys([e.key])
      toast(`+${xp} Index XP`, 'good', 1.4)
      render(body)
    }, false)
  }
}

function renderMonsters(side, main, body) {
  const found = monstersFound()
  const share = found / INDEX.monsters
  const m = INDEX.monsterRewards[state.monClaimed]
  const ready = !!m && share >= m.at
  const card = el('div', 'ix-card', '', side)
  card.innerHTML = `<div class="ix-lv outline">${Math.round(share * 100)}%</div><div class="ix-rank outline">+${Math.round(share * 100 * INDEX.bossPer)}% BOSS DAMAGE</div>
    <div class="ix-bar"><i style="width:${share * 100}%"></i><span class="outline">${found}/${INDEX.monsters}</span></div>
    ${m ? `<div class="ix-rl outline">${Math.round(m.at * 100)}% REWARD</div><div class="ix-ra">${info(m.reward).art}</div><div class="ix-rt outline">${info(m.reward).amount} ${info(m.reward).name}</div>` : '<div class="ix-rl outline">ALL REWARDS CLAIMED</div>'}`
  if (m) {
    const b = el('button', `fbtn outline ix-claim ${ready ? 'green' : 'locked'}`, ready ? 'CLAIM' : 'LOCKED', card)
    b.disabled = !ready
    tap(b, () => {
      set('monClaimed', state.monClaimed + 1)
      const t = grant(m.reward, 'monsters')
      shopSfx.fanfare()
      toast(`Monster reward: ${t}`, 'good', 3)
      render(body)
    })
  }
  const s = pick
  const n = state.kills[s] ?? 0
  el('div', 'ix-card ix-mon', `<div class="ix-mn outline">${n ? monsterName(s) : '???'}</div><div class="ix-ml outline">DEFEATED</div><div class="ix-mv outline">⚔ ${formatNum(n)}</div><div class="ix-ml outline">FOUND IN</div><div class="ix-mv outline">World 1, Stage ${s}</div>`, side)

  const worlds = el('div', 'ix-worlds', '', main)
  ;['World 1', 'World 2', 'World 3', 'World 4', 'World 5', 'Events'].forEach((w, i) => {
    const b = el('button', `meta-sub ${i === 0 ? 'on' : 'locked'}`, `<span class="outline">${w}</span>`, worlds)
    if (i) tap(b, () => toast(`${w}: coming soon!`, '', 1.6))
  })
  const grid = el('div', 'ix-grid mon', '', main)
  for (let st = 1; st <= INDEX.monsters; st++) {
    const k = state.kills[st] ?? 0
    const boss = isBoss(st)
    const c = el('button', `ix-cell mon ${boss ? 'boss' : ''} ${k ? 'found' : 'hidden'} ${st === pick ? 'sel' : ''}`, '', grid)
    c.innerHTML = `<div class="ix-pic"><img alt="" src="${monsterArt(st)}"></div>${k ? `<span class="ix-n outline">x${formatNum(k)}</span>` : ''}<b class="outline">${k ? monsterName(st) : '???'}</b><small class="outline">${boss ? 'BOSS' : `Stage ${st}`}</small>`
    tap(c, () => {
      pick = st
      render(body)
    }, false)
  }
}

// The Index button's red dot.
function dotLoop() {
  const btn = [...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Index'))
  let dot = btn?.querySelector('.dot')
  if (btn && !dot) dot = el('span', 'dot', '!', btn)
  if (dot) dot.style.display = pending() ? '' : 'none'
  setTimeout(dotLoop, 2000)
}

export function installIndex() {
  registerWindow('index', { title: 'Index', cls: 'win-forge win-meta win-index', render })
  onChange(watch)
  setTimeout(dotLoop, 1500)
}
export { FORGE }
