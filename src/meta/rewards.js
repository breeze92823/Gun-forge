import { ARMOR, AURAS, DUNGEON, FORGE, ITEMS, ITEM_MAX, ORES, PETS } from '../config.js'
import { addCash, addOre, set, state } from '../state.js'
import { formatNum, toast } from '../hud/hud.js'
import { gunThumb } from '../forge/models.js'
import { oreIcon } from '../forge/backpack.js'
import { oreValue, RARITIES } from '../forge/data.js'
import { cashIcon, powerIcon } from '../shop/ui.js'
import { armorThumb, petThumb } from './models.js'
import { auraIcon, eggIcon, ICON, potionIcon } from './icons.js'

// Rewards from every source (Daily Rewards, the Lucky Wheel, the Advent Calendar, the Index): one
// shape, one grant. Kinds: cash { n }, damage { n }, powerPct { n } (+n x your base Damage),
// ore { ore | 'best', n }, gun { name, t, o, r }, item { id, n }, armor { id }, aura { id },
// pet { id }, spin { n } (granted by the server), bundle { list }.
// Something you already own (armor, aura) or have no room for (ore, guns, pets) pays Cash instead.

const ARMOR_BY = Object.fromEntries(ARMOR.map((a) => [a.id, a]))
const AURA_BY = Object.fromEntries(AURAS.map((a) => [a.id, a]))
const PET_BY = Object.fromEntries(PETS.list.map((p) => [p.id, p]))
const ORE_BY = Object.fromEntries(ORES.map((o) => [o.id, o]))
const uid = () => Math.random().toString(36).slice(2, 8)
export const bestOre = () => DUNGEON.ore(state.stage)
const refund = (r) => Math.round((FORGE.rarities[r]?.value ?? 100) * 1.1)

// A fixed reward gun as a forged gun (locked, so it isn't sold by accident).
export function rewardGun(r, seed = 1) {
  const R = FORGE.rarities[r.r]
  return { id: `f-${uid()}`, t: r.t, r: r.r, o: r.o, n: r.name, m: Math.round((R.mult[0] + (R.mult[1] - R.mult[0]) * 0.8) * 100) / 100, q: 4, v: Math.round(R.value * 1.1), s: 9000 + (seed % 1000), l: true }
}
const seedOf = (name) => [...name].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7)

export function addItem(id, n = 1) {
  if (!ITEMS[id]) return
  set('items', { ...state.items, [id]: Math.min(ITEM_MAX, (state.items[id] ?? 0) + n) })
}
export function addPet(kind) {
  if (!PET_BY[kind]) return false
  if (state.pets.length >= PETS.max) return false
  set('pets', [...state.pets, { id: `p-${uid()}`, k: kind, e: false, l: false }])
  return true
}

// Grants a reward; returns the short text for banners ("+800 Cash", "Snow Globe Cannon").
export function grant(r, src = '') {
  if (!r) return ''
  switch (r.kind) {
    case 'cash':
      addCash(r.n)
      return `+${formatNum(r.n)} Cash`
    case 'damage':
      set('damage', state.damage + r.n)
      return `+${formatNum(r.n)} Damage`
    case 'powerPct': {
      const n = Math.max(1, Math.round(state.damage * r.n))
      set('damage', state.damage + n)
      return `+${formatNum(n)} Damage`
    }
    case 'ore': {
      const ore = r.ore === 'best' ? bestOre() : r.ore
      let kept = 0
      for (let k = 0; k < r.n; k++) if (addOre(ore)) kept++
      const extra = r.n - kept
      const name = ORE_BY[ore]?.name ?? ore
      if (extra) {
        addCash(extra * oreValue(ore))
        toast(`Ore Bag full: ${extra} ${name} paid as ${formatNum(extra * oreValue(ore))} Cash`, '', 3.2)
      }
      return `+${r.n} ${name}`
    }
    case 'gun': {
      if (state.forged.length >= FORGE.maxGuns) {
        addCash(refund(r.r))
        toast('Backpack full: the gun was paid out in Cash', '', 3.2)
        return `+${formatNum(refund(r.r))} Cash`
      }
      set('forged', [...state.forged, rewardGun(r, seedOf(r.name + src))])
      return r.name
    }
    case 'item':
      addItem(r.id, r.n ?? 1)
      return `${(r.n ?? 1) > 1 ? `${r.n}x ` : ''}${ITEMS[r.id]?.name ?? r.id}`
    case 'armor': {
      const a = ARMOR_BY[r.id]
      if (!a) return ''
      if (state.armor.includes(r.id)) {
        addCash(refund(a.r))
        return `+${formatNum(refund(a.r))} Cash`
      }
      set('armor', [...state.armor, r.id])
      return a.name
    }
    case 'aura': {
      const a = AURA_BY[r.id]
      if (!a) return ''
      if (state.auras.includes(r.id)) {
        addCash(refund(4))
        return `+${formatNum(refund(4))} Cash`
      }
      set('auras', [...state.auras, r.id])
      return `${a.name} Aura`
    }
    case 'pet': {
      const p = PET_BY[r.id]
      if (!p) return ''
      if (!addPet(r.id)) {
        addCash(refund(p.r))
        return `+${formatNum(refund(p.r))} Cash`
      }
      return p.name
    }
    case 'spin':
      return `+${r.n} Spin${r.n > 1 ? 's' : ''}`
    case 'bundle':
      return r.list.map((x) => grant(x, src)).join(' + ')
    default:
      return ''
  }
}

// How a reward looks on a tile: { name, art (html), amount, rarity (0..6 or -1), color }.
export function info(r) {
  const R = (i) => RARITIES[i] ?? RARITIES[0]
  switch (r?.kind) {
    case 'cash':
      return { name: 'Cash', art: cashIcon, amount: `+${formatNum(r.n)}`, rarity: -1, color: '#ffd86a' }
    case 'damage':
      return { name: 'Damage', art: powerIcon, amount: `+${formatNum(r.n)}`, rarity: -1, color: '#ff7a6a' }
    case 'powerPct':
      return { name: 'Damage', art: powerIcon, amount: `+${Math.round(r.n * 100)}%`, rarity: -1, color: '#ff7a6a' }
    case 'ore': {
      const o = ORE_BY[r.ore === 'best' ? bestOre() : r.ore]
      return { name: o?.name ?? 'Ore', art: oreIcon(o?.color ?? '#999'), amount: `x${r.n}`, rarity: -1, color: o?.color ?? '#999' }
    }
    case 'gun': {
      const src = gunThumb({ id: `f-rw-${seedOf(r.name)}`, t: r.t, r: r.r, o: r.o, s: 9000 + (seedOf(r.name) % 1000) })
      return { name: r.name, art: `<img alt="" src="${src}">`, amount: R(r.r).name, rarity: r.r, color: R(r.r).color }
    }
    case 'item': {
      const it = ITEMS[r.id]
      const art = it?.kind === 'egg' ? eggIcon(it.color, it.spots) : potionIcon(it?.color ?? '#fff', it?.effect)
      return { name: it?.name ?? r.id, art, amount: `x${r.n ?? 1}`, rarity: it?.r ?? 0, color: R(it?.r ?? 0).color }
    }
    case 'armor': {
      const a = ARMOR_BY[r.id]
      return { name: a?.name ?? r.id, art: `<img alt="" src="${armorThumb(r.id)}">`, amount: R(a?.r ?? 0).name, rarity: a?.r ?? 0, color: R(a?.r ?? 0).color }
    }
    case 'aura': {
      const a = AURA_BY[r.id]
      return { name: `${a?.name ?? r.id}`, art: auraIcon(a?.colors ?? ['#b45bff']), amount: 'Aura', rarity: 5, color: a?.colors?.[0] ?? '#b45bff' }
    }
    case 'pet': {
      const p = PET_BY[r.id]
      return { name: p?.name ?? r.id, art: `<img alt="" src="${petThumb(r.id)}">`, amount: R(p?.r ?? 0).name, rarity: p?.r ?? 0, color: R(p?.r ?? 0).color }
    }
    case 'spin':
      return { name: 'Spin', art: ICON.spin, amount: `+${r.n}`, rarity: -1, color: '#ffd21f' }
    case 'bundle': {
      const first = info(r.list[0])
      return { ...first, name: r.list.map((x) => info(x).name).join(' + '), amount: 'Bundle' }
    }
    default:
      return { name: '?', art: '', amount: '', rarity: -1, color: '#999' }
  }
}
