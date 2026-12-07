import { BOOSTS, ECONOMY, HUB, INDEX, TUTORIAL_DONE } from './config.js'

// The player's progress: Cash, damage, level/XP, purchases, dungeon stage, backpack ores and
// the tutorial. Where it is saved (the server, or this browser for guests) is net.js's job:
// it calls snapshot() to save and hydrate() to load. Every price is in Cash; there is no
// premium currency.
const fresh = () => ({
  cash: ECONOMY.startCash,
  damage: ECONOMY.startDamage,
  level: 1,
  xp: 0,
  rebirths: 0,
  tokens: 0, // rebirth tokens (earned, never bought)
  ores: [], // backpack: ore ids from the dungeon (ORES), at most ECONOMY.backpackSize
  bought: ECONOMY.upgrades.map(() => 0), // purchases per bottom-bar upgrade
  lanes: HUB.lanes.list.map((l) => l.cost === 0), // unlocked training lanes
  freeGun: false,
  equipped: 'starter',
  owned: {}, // gun id -> true (bought with Cash)
  boosts: Object.fromEntries(BOOSTS.map((b) => [b.id, 0])), // Upgrade stall levels (shop/upgrades.js)
  dailyLocal: { day: 0, last: -1, claimed: [] }, // Daily Rewards without a server (shop/daily.js)
  forged: [], // guns made at the Forge (forge/data.js: { id 'f-…', t, r, o, n, m, q, v, s, l })
  lastSpin: 0, // ms timestamp of the last free spin
  playtime: 0, // s played with the game visible (leaderboard)
  forges: 0, // guns ever made at the Forge (leaderboard)
  stage: 1, // highest dungeon stage unlocked
  tutorial: 0, // tutorial steps completed (TUTORIAL_DONE = finished)
  // --- meta/ systems ---
  items: {}, // ITEMS id -> count (potions, eggs)
  buffs: {}, // potion id -> epoch ms it runs out (meta/items.js)
  armor: [], // owned ARMOR ids
  helmet: '', // equipped armor ids ('' = none)
  chest: '',
  showHelmet: true, // armor drawn on the avatar
  showChest: true,
  auras: [], // owned AURAS ids
  aura: '', // equipped aura ('' = none)
  pets: [], // { id 'p-…', k: PETS.list id, e: equipped, l: locked }
  title: 'rookie', // equipped TITLES id
  seen: [], // Index keys discovered ('w-rifle-3', 'o-stone', 'a-…', 'u-…', 'p-…', 'g-…')
  idxClaimed: [], // Index keys whose XP was tapped
  idxLevel: 0, // Index level rewards claimed
  monClaimed: 0, // Index monster milestones claimed
  kills: {}, // dungeon stage -> enemies defeated there
  trainGun: '', // the Train loadout's gun ('' = the Fight gun, state.equipped)
  gun2: '', // the second Fight slot (opens at REBIRTH.secondGun)
  autoRebirth: false, // Auto Rebirth switched on
  autoOwned: false, // Auto Rebirth bought (Cash)
  lastSeen: 0, // epoch ms (minute precision) of the last save: offline training
  spinDeal: -1, // UTC day the Lucky Wheel's daily deal was used
  adventLocal: { year: 0, opened: [], gifts: [] }, // Advent Calendar without a server (guests)
  // Quests (meta/quests.js): d/w = the UTC day / week the counters belong to, dn/wn = counters per
  // kind, dc = daily quests claimed (indexes; 9 = the all-done bonus), ws = weekly steps claimed.
  quests: { d: '', dn: {}, dc: [], w: '', wn: {}, ws: 0 },
})
export const state = fresh()

const listeners = new Set()
export function onChange(fn) {
  listeners.add(fn)
  fn(state)
}
function changed() {
  for (const fn of listeners) fn(state)
}

// --- Save format (the backend's PlayerDoc fields) ----------------------------------------
export function snapshot() {
  return {
    cash: state.cash,
    damage: state.damage,
    level: state.level,
    xp: state.xp,
    rebirths: state.rebirths,
    tokens: state.tokens,
    ores: [...state.ores],
    upgrades: [...state.bought],
    lanes: state.lanes.flatMap((on, i) => (on ? [i] : [])),
    freeGun: state.freeGun,
    guns: Object.keys(state.owned).filter((k) => state.owned[k]),
    gun: state.equipped,
    forged: state.forged.map((g) => ({ ...g })),
    boosts: { ...state.boosts },
    dailyLocal: { ...state.dailyLocal, claimed: [...state.dailyLocal.claimed] },
    lastSpin: state.lastSpin,
    // Minute precision, so an idle player is not re-saved every few seconds.
    playtime: Math.floor(state.playtime / 60) * 60,
    forges: state.forges,
    stage: state.stage,
    tutorial: state.tutorial,
    items: { ...state.items },
    buffs: { ...state.buffs },
    armor: [...state.armor],
    helmet: state.helmet,
    chest: state.chest,
    showHelmet: state.showHelmet,
    showChest: state.showChest,
    auras: [...state.auras],
    aura: state.aura,
    companions: state.pets.map((p) => ({ ...p })), // 'pets' is an older shape on the server
    title: state.title,
    seen: [...state.seen],
    idxClaimed: [...state.idxClaimed],
    idxLevel: state.idxLevel,
    monClaimed: state.monClaimed,
    kills: { ...state.kills },
    trainGun: state.trainGun,
    gun2: state.gun2,
    autoRebirth: state.autoRebirth,
    autoOwned: state.autoOwned,
    // Minute precision, so an idle player is not re-saved every few seconds.
    lastSeen: Math.floor(Date.now() / 60000) * 60000,
    spinDeal: state.spinDeal,
    quests: { ...state.quests, dn: { ...state.quests.dn }, dc: [...state.quests.dc], wn: { ...state.quests.wn } },
    adventLocal: { ...state.adventLocal, opened: [...state.adventLocal.opened], gifts: [...state.adventLocal.gifts] },
  }
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v, d = '') => (typeof v === 'string' ? v.slice(0, 40) : d)
const strList = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && x.length <= 40))] : [])
const intList = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => Number.isInteger(x)))] : [])
// { key: number } with finite, non-negative values.
function numMap(v, int = true) {
  const out = {}
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out
  for (const [k, n] of Object.entries(v)) if (typeof n === 'number' && Number.isFinite(n) && n > 0) out[k] = int ? Math.floor(n) : n
  return out
}
function petsFrom(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  return list.filter((p) => p && typeof p.id === 'string' && typeof p.k === 'string' && !seen.has(p.id) && seen.add(p.id)).map((p) => ({ id: p.id, k: p.k, e: p.e === true, l: p.l === true }))
}
// Forged guns from a save: well-formed entries only, unique ids.
// Workshop level (u), Enchant perks (e: [{ k: perk id, v: value, t: tier }]) and Enchant rolls
// (ec) of a forged gun: only present once used, so older saves stay the same shape.
export function gunExtras(g) {
  const out = {}
  const u = Math.floor(num(g?.u, 0))
  if (u > 0) out.u = Math.min(100, u)
  if (Array.isArray(g?.e) && g.e.length) {
    out.e = g.e
      .filter((p) => p && typeof p.k === 'string' && Number.isFinite(p.v))
      .slice(0, 4)
      .map((p) => ({ k: p.k, v: Math.max(0, Math.min(10, p.v)), t: Math.max(0, Math.min(9, Math.floor(num(p.t, 0)))) }))
  }
  const ec = Math.floor(num(g?.ec, 0))
  if (ec > 0) out.ec = Math.min(1e6, ec)
  return out
}

function forgedFrom(list) {
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const g of list) {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.startsWith('f-') || seen.has(g.id)) continue
    seen.add(g.id)
    out.push({
      id: g.id,
      t: typeof g.t === 'string' ? g.t : 'pistol',
      r: Math.max(0, Math.min(6, Math.floor(num(g.r, 0)))),
      o: typeof g.o === 'string' ? g.o : 'stone',
      n: typeof g.n === 'string' ? g.n.slice(0, 40) : 'Forged Gun',
      m: Math.max(1, num(g.m, 1)),
      q: Math.max(0, Math.min(5, Math.floor(num(g.q, 1)))),
      v: Math.max(0, num(g.v, 0)),
      s: Math.floor(num(g.s, 1)),
      l: g.l === true,
      ...gunExtras(g),
    })
  }
  return out
}
// Replaces the whole state with a save (null = a fresh player). Missing fields take their
// fresh value, so an old or partial save still loads.
export function hydrate(doc) {
  const f = fresh()
  const d = doc && typeof doc === 'object' ? doc : {}
  state.cash = num(d.cash, f.cash)
  state.damage = num(d.damage, f.damage)
  state.level = Math.max(1, Math.floor(num(d.level, f.level)))
  state.xp = num(d.xp, f.xp)
  state.rebirths = num(d.rebirths, f.rebirths)
  state.tokens = num(d.tokens, f.tokens)
  state.boosts = Object.fromEntries(BOOSTS.map((b) => [b.id, Math.max(0, Math.min(b.max, Math.floor(num(d.boosts?.[b.id], 0))))]))
  state.idxLevel = Math.max(0, Math.floor(num(d.idxLevel, 0)))
  const dl = d.dailyLocal && typeof d.dailyLocal === 'object' ? d.dailyLocal : {}
  state.dailyLocal = { day: Math.max(0, Math.floor(num(dl.day, 0))), last: Math.floor(num(dl.last, -1)), claimed: Array.isArray(dl.claimed) ? dl.claimed.filter((i) => Number.isInteger(i)) : [] }
  state.ores = Array.isArray(d.ores) ? d.ores.filter((o) => typeof o === 'string').slice(0, bagSize()) : f.ores
  state.bought = f.bought.map((v, i) => Math.max(0, Math.floor(num(d.upgrades?.[i], v))))
  const lanes = Array.isArray(d.lanes) ? new Set(d.lanes) : null
  state.lanes = f.lanes.map((v, i) => v || !!lanes?.has(i))
  state.freeGun = d.freeGun === true
  state.owned = Object.fromEntries((Array.isArray(d.guns) ? d.guns : []).filter((g) => typeof g === 'string').map((g) => [g, true]))
  state.forged = forgedFrom(d.forged)
  const gun = typeof d.gun === 'string' ? d.gun : f.equipped
  const forgedGun = state.forged.some((g) => g.id === gun)
  state.equipped = gun === 'starter' || (gun === HUB.freeGun.gun && state.freeGun) || state.owned[gun] || forgedGun ? gun : 'starter'
  state.lastSpin = num(d.lastSpin, f.lastSpin)
  state.playtime = Math.max(0, num(d.playtime, 0))
  // A save from before the counter existed counts the guns it still has.
  state.forges = Math.max(0, Math.floor(num(d.forges, state.forged.length)))
  state.stage = Math.max(1, Math.floor(num(d.stage, f.stage)))
  state.tutorial = Math.min(TUTORIAL_DONE, Math.max(0, Math.floor(num(d.tutorial, f.tutorial))))
  state.items = numMap(d.items)
  state.buffs = numMap(d.buffs, false)
  state.armor = strList(d.armor)
  state.helmet = state.armor.includes(d.helmet) ? d.helmet : ''
  state.chest = state.armor.includes(d.chest) ? d.chest : ''
  state.showHelmet = d.showHelmet !== false
  state.showChest = d.showChest !== false
  state.auras = strList(d.auras)
  state.aura = state.auras.includes(d.aura) ? d.aura : ''
  state.pets = petsFrom(d.companions)
  state.title = str(d.title, f.title) || f.title
  state.seen = strList(d.seen)
  state.idxClaimed = strList(d.idxClaimed)
  state.monClaimed = Math.max(0, Math.floor(num(d.monClaimed, 0)))
  state.kills = numMap(d.kills)
  state.trainGun = str(d.trainGun)
  state.gun2 = str(d.gun2)
  state.autoOwned = d.autoOwned === true
  state.autoRebirth = state.autoOwned && d.autoRebirth === true
  state.lastSeen = num(d.lastSeen, 0)
  state.spinDeal = Math.floor(num(d.spinDeal, -1))
  const al = d.adventLocal && typeof d.adventLocal === 'object' ? d.adventLocal : {}
  state.adventLocal = { year: Math.floor(num(al.year, 0)), opened: intList(al.opened), gifts: intList(al.gifts) }
  const q = d.quests && typeof d.quests === 'object' ? d.quests : {}
  state.quests = { d: str(q.d), dn: numMap(q.dn), dc: intList(q.dc), w: str(q.w), wn: numMap(q.wn), ws: Math.max(0, Math.floor(num(q.ws, 0))) }
  changed()
  for (const fn of hydrateListeners) fn(d)
}

// Called after every hydrate with the loaded doc (meta/rebirth.js: offline training).
const hydrateListeners = new Set()
export function onHydrate(fn) {
  hydrateListeners.add(fn)
}

// The pre-server browser save (the raw state object) in the save format. Whoever has one
// played before the tutorial existed, so it counts as done.
export function fromLegacy(raw) {
  if (!raw || typeof raw !== 'object') return null
  return {
    ...raw,
    ores: [],
    upgrades: raw.bought,
    lanes: Array.isArray(raw.lanes) ? raw.lanes.flatMap((on, i) => (on ? [i] : [])) : undefined,
    guns: raw.owned && typeof raw.owned === 'object' ? Object.keys(raw.owned) : [],
    gun: raw.equipped,
    tutorial: TUTORIAL_DONE,
  }
}

export const xpNeeded = (level = state.level) => Math.round(ECONOMY.xpBase * Math.pow(ECONOMY.xpGrowth, level - 1))
export const upgradeCost = (i) => Math.round(ECONOMY.upgrades[i].cost * Math.pow(ECONOMY.upgradeGrowth, state.bought[i]))

// Returns true when the level went up.
export function addXp(n) {
  state.xp += n
  let up = false
  while (state.xp >= xpNeeded()) {
    state.xp -= xpNeeded()
    state.level++
    up = true
  }
  changed()
  return up
}

// Ores the backpack holds: the base plus one per Ore Bag level.
// Index level rewards add slots too (meta/indexbook.js).
export const indexBag = () => INDEX.rewards.slice(0, state.idxLevel ?? 0).reduce((n, r) => n + (r.kind === 'bag' ? r.n : 0), 0)
export const bagSize = () => ECONOMY.backpackSize + (state.boosts?.bag ?? 0) * (BOOSTS.find((b) => b.id === 'bag')?.per ?? 1) + indexBag()
// A boost's effect as a fraction (luck/train/speed: 0.02 per level -> 0.02 * level).
export const boostLevel = (id) => state.boosts?.[id] ?? 0
export const boostValue = (id) => (boostLevel(id) * (BOOSTS.find((b) => b.id === id)?.per ?? 0)) / 100
export const boostCost = (id, level = boostLevel(id)) => {
  const b = BOOSTS.find((x) => x.id === id)
  return Math.round(b.cost * Math.pow(b.growth, level))
}
export function buyBoost(id) {
  const b = BOOSTS.find((x) => x.id === id)
  if (!b || boostLevel(id) >= b.max) return false
  if (!spend(boostCost(id))) return false
  state.boosts = { ...state.boosts, [id]: boostLevel(id) + 1 }
  changed()
  return true
}

export function addCash(n) {
  state.cash += n
  changed()
}

export function spend(n) {
  if (state.cash < n) return false
  state.cash -= n
  changed()
  return true
}

export function buyUpgrade(i) {
  const cost = upgradeCost(i)
  if (!spend(cost)) return false
  state.bought[i]++
  state.damage += ECONOMY.upgrades[i].add
  changed()
  return true
}

export function unlockLane(i) {
  if (state.lanes[i]) return true
  if (!spend(HUB.lanes.list[i].cost)) return false
  state.lanes[i] = true
  changed()
  return true
}

// An ore into the backpack; false when it is full.
export function addOre(id) {
  if (state.ores.length >= bagSize()) return false
  state.ores = [...state.ores, id]
  changed()
  return true
}

// The dungeon stage `n` is now open (stages only ever unlock, never re-lock).
export function unlockStage(n) {
  if (n <= state.stage) return false
  state.stage = n
  changed()
  return true
}

// Marks tutorial step `n` (0-based) done; steps only move forward.
export function tutorialReached(n) {
  const next = Math.min(TUTORIAL_DONE, n)
  if (next <= state.tutorial) return false
  state.tutorial = next
  changed()
  return true
}

// Counters only the leaderboards follow: no change event for these.
export const addPlaytime = (s) => (state.playtime += s)
export const countForge = () => {
  state.forges++
  track('forge')
}

// Things that happened, for counters that follow them (meta/quests.js): track('kill'), track('forge')...
const trackers = new Set()
export const onTrack = (fn) => trackers.add(fn)
export function track(kind, n = 1) {
  for (const fn of trackers) fn(kind, n)
}

export function set(key, value) {
  state[key] = value
  changed()
}
