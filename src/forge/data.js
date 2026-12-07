import { FORGE, ORES } from '../config.js'
import { luckBonus } from '../meta/bonus.js'

// Forge rules with no rendering: rarity odds for a crucible of ores, the roll, names, gun types,
// stats and sell values. A forged gun (saved in state.forged):
//   { id: 'f-xxxxxx', t: type, r: rarity index, o: main ore id, n: name, m: damage multiplier,
//     q: stars 0..5 (hammer quality), v: sell value (Cash), s: model seed, l: locked }
export const RARITIES = FORGE.rarities
export const ORE = Object.fromEntries(ORES.map((o) => [o.id, o]))

export const TYPES = {
  pistol: { name: 'Pistol', tag: 'A steady all-rounder', nouns: ['Pistol', 'Sidearm', 'Popper'] },
  smg: { name: 'SMG', tag: 'Sprays the lane with lead', nouns: ['Buzzer', 'Sprayer', 'Rattler'] },
  rifle: { name: 'Rifle', tag: 'Reliable and punchy', nouns: ['Rifle', 'Carbine', 'Repeater'] },
  shotgun: { name: 'Shotgun', tag: 'Up close and very loud', nouns: ['Scattergun', 'Boomstick', 'Blaster'] },
  sniper: { name: 'Sniper', tag: 'One shot, one prize', nouns: ['Longshot', 'Marksman', 'Needle'] },
  launcher: { name: 'Launcher', tag: 'Big boom energy', nouns: ['Launcher', 'Cannon', 'Mortar'] },
}
// Which types each rarity can roll (weights).
const TYPE_ODDS = [
  { pistol: 6, smg: 4 },
  { pistol: 4, smg: 4, rifle: 3, shotgun: 2 },
  { pistol: 2, smg: 3, rifle: 4, shotgun: 3, sniper: 1 },
  { smg: 2, rifle: 4, shotgun: 3, sniper: 2, launcher: 1 },
  { rifle: 3, shotgun: 2, sniper: 3, launcher: 2 },
  { rifle: 2, sniper: 3, launcher: 3 },
  { sniper: 3, launcher: 3, rifle: 2 },
]
const ADJ = {
  stone: ['Brick', 'Pebble', 'Cobble', 'Gravel'],
  copper: ['Copper', 'Penny', 'Bronze', 'Rustfire'],
  iron: ['Iron', 'Rivet', 'Steel', 'Anvil'],
  frost: ['Frost', 'Glacier', 'Rime', 'Blizzard'],
  gold: ['Gilded', 'Sunburst', 'Golden', 'Crown'],
  void: ['Void', 'Eclipse', 'Nebula', 'Phantom'],
  emberstone: ['Ember', 'Cinder', 'Scorch', 'Kindled'],
  verdantite: ['Verdant', 'Thornwood', 'Jade', 'Wildgrowth'],
  stormglass: ['Storm', 'Tempest', 'Squall', 'Thunderglass'],
  moonsilver: ['Moonlit', 'Lunar', 'Silverveil', 'Crescent'],
  solarium: ['Solar', 'Daybreak', 'Radiant', 'Sunforged'],
  dragonscale: ['Dragon', 'Wyrmscale', 'Drakefire', 'Scaleborn'],
  nebulite: ['Nebula', 'Cosmic', 'Stardust', 'Astral'],
  prismite: ['Prism', 'Spectral', 'Rainbow', 'Refracted'],
  starheart: ['Starheart', 'Supernova', 'Celestial', 'Genesis'],
}
// High ores keep their own name even on Legendary+ rolls (from this ore tier up).
const OWN_NAME_FROM = ORES.findIndex((o) => o.id === 'emberstone')
const ADJ_HIGH = ['Solar', 'Dragon', 'Starfall', 'Inferno', 'Prism', 'Celestial', 'Thunder', 'Comet']

const pickW = (weights, rnd = Math.random) => {
  const entries = Object.entries(weights)
  let total = 0
  for (const [, w] of entries) total += w
  let x = rnd() * total
  for (const [k, w] of entries) if ((x -= w) <= 0) return k
  return entries[entries.length - 1][0]
}

// Ores in the crucible as { oreId: count }.
export function countOres(list) {
  const c = {}
  for (const id of list) c[id] = (c[id] ?? 0) + 1
  return c
}

// Rarity probabilities (0..1 per tier) for a crucible { oreId: count }.
export function oddsFor(crucible) {
  const n = Object.values(crucible).reduce((a, b) => a + b, 0)
  const w = RARITIES.map(() => 0)
  if (!n) return w
  for (const [id, c] of Object.entries(crucible)) {
    const o = FORGE.odds[id] ?? FORGE.odds.stone
    o.forEach((v, i) => (w[i] += v * c))
  }
  // Every extra ore nudges weight up a tier.
  for (let k = 1; k < n; k++) {
    for (let i = w.length - 2; i >= 0; i--) {
      const move = w[i] * FORGE.extraOreShift
      w[i] -= move
      w[i + 1] += move
    }
  }
  // Luck Boost (Upgrade stall): every tier above Common weighs (1 + luck * tier) more.
  const luck = luckBonus() // Upgrade stall + Index + aura + Luck Potions
  if (luck > 0) for (let i = 1; i < w.length; i++) w[i] *= 1 + luck * i
  const total = w.reduce((a, b) => a + b, 0) || 1
  return w.map((v) => v / total)
}

// The ore that flavours the gun (name + colour): the rarest one in the crucible.
export function mainOre(crucible) {
  let best = 'stone'
  let bi = -1
  for (const id of Object.keys(crucible)) {
    const i = ORES.findIndex((o) => o.id === id)
    if (i > bi) {
      bi = i
      best = id
    }
  }
  return best
}

const uid = () => 'f-' + Math.random().toString(36).slice(2, 8).padEnd(6, '0')

// Rolls a new gun for a crucible. Quality (q, 0..1) is filled in by the hammer later (finish()).
export function rollGun(crucible) {
  const odds = oddsFor(crucible)
  let x = Math.random()
  let r = 0
  for (; r < odds.length - 1; r++) if ((x -= odds[r]) <= 0) break
  while (r > 0 && odds[r] === 0) r--
  const o = mainOre(crucible)
  const t = pickW(TYPE_ODDS[r])
  const oi = ORES.findIndex((x) => x.id === o)
  const adjs = r >= 4 && oi < OWN_NAME_FROM ? ADJ_HIGH : ADJ[o] ?? ADJ.stone
  const adj = adjs[Math.floor(Math.random() * adjs.length)]
  const noun = TYPES[t].nouns[Math.floor(Math.random() * TYPES[t].nouns.length)]
  const gun = { id: uid(), t, r, o, n: `${adj} ${noun}`, m: 1, q: 0, v: 0, s: Math.floor(Math.random() * 1e6), l: false, luck: Math.random() }
  return finish(gun, 0.5, false)
}

// Applies hammer quality (0..1) to a rolled gun: damage multiplier, stars, sell value.
export function finish(gun, quality, flawless) {
  const R = RARITIES[gun.r]
  const k = Math.min(1, gun.luck * (1 - FORGE.qualityWeight) + quality * FORGE.qualityWeight)
  let m = R.mult[0] + (R.mult[1] - R.mult[0]) * k
  if (flawless) m *= FORGE.flawless
  m *= orePow(gun.o) // high-tier ores make far stronger guns
  gun.m = Math.round(m * 100) / 100
  gun.q = Math.max(1, Math.min(5, Math.round(quality * 5)))
  gun.v = Math.round(R.value * (0.75 + 0.5 * k) * (flawless ? 1.15 : 1))
  return gun
}

// The save form (no roll-only fields).
export const saved = ({ id, t, r, o, n, m, q, v, s, l, u, e, ec }) => ({ id, t, r, o, n, m, q, v, s, l, ...(u ? { u } : {}), ...(e?.length ? { e } : {}), ...(ec ? { ec } : {}) })

export const isForgedId = (id) => typeof id === 'string' && id.startsWith('f-')
export const oreValue = (id) => FORGE.oreValue[id] ?? 1
// A main ore's power multiplier on the forged gun (ORES[].pow; 1 for the first six ores).
export const orePow = (id) => ORE[id]?.pow ?? 1

export const fmtMult = (m) => (m >= 10 ? m.toFixed(0) : m.toFixed(m >= 3 ? 1 : 2)) + 'x'
