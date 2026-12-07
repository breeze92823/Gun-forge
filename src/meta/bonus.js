import { ARMOR, AURAS, DUNGEON, ECONOMY, INDEX, ITEMS, PETS, REBIRTH } from '../config.js'
import { boostValue, state } from '../state.js'
import { GUNS, gunMultiplier, ownsGun } from '../hud/hud.js'

// Every multiplier on the player's numbers, in one place:
//   shot damage = base Damage x gun power x rebirth x potion x (1 + armor + aura + pets + Index)
//   training gain per hit = lane power x rebirth pads x (1 + Training Boost) x train gun power^ECONOMY.trainGunPow
// The dungeon, the training lanes, the HUD and the windows all read from here.

const ARMOR_BY = Object.fromEntries(ARMOR.map((a) => [a.id, a]))
const AURA_BY = Object.fromEntries(AURAS.map((a) => [a.id, a]))
const PET_BY = Object.fromEntries(PETS.list.map((p) => [p.id, p]))

// The strongest running potion of an effect: damage / cash -> multiplier (1 = none), luck -> +add.
export function potion(effect, now = Date.now()) {
  let best = effect === 'luck' ? 0 : 1
  for (const [id, until] of Object.entries(state.buffs)) {
    const it = ITEMS[id]
    if (!it || it.effect !== effect || until <= now) continue
    best = effect === 'luck' ? Math.max(best, it.add) : Math.max(best, it.mult)
  }
  return best
}

export const rebirthDamage = (r = state.rebirths) => REBIRTH.damage(r)
export const rebirthTrain = (r = state.rebirths) => REBIRTH.train(r)

// Index level rewards claimed: +Damage / +Luck fractions.
export function indexBonus(level = state.idxLevel) {
  const out = { dmg: 0, luck: 0, bag: 0 }
  for (const r of INDEX.rewards.slice(0, level)) {
    if (r.kind === 'dmgPct') out.dmg += r.n
    else if (r.kind === 'luckPct') out.luck += r.n
    else if (r.kind === 'bag') out.bag += r.n
  }
  return out
}
export const equippedArmor = () => [ARMOR_BY[state.helmet], ARMOR_BY[state.chest]].filter(Boolean)
export const equippedAura = () => AURA_BY[state.aura] ?? null
export const equippedPets = () => state.pets.filter((p) => p.e && PET_BY[p.k])
export const petSlots = () => PETS.slots + (state.rebirths >= PETS.slotsRebirth ? 1 : 0)
export const petBonus = () => equippedPets().reduce((n, p) => n + PET_BY[p.k].bonus, 0)

// Enchant perks (meta/workshop.js) of the Fight gun: { dmg, crit, boss, cash, ore } fractions.
export function perks(id = state.equipped) {
  const out = { dmg: 0, crit: 0, boss: 0, cash: 0, ore: 0 }
  if (!isForgedId(id)) return out
  for (const p of state.forged.find((g) => g.id === id)?.e ?? []) if (p.k in out) out[p.k] += p.v
  return out
}

// Additive +Damage fraction from gear (and the Fight gun's Enchant).
export function gearDamage() {
  return equippedArmor().reduce((n, a) => n + a.dmg, 0) + (equippedAura()?.dmg ?? 0) + petBonus() + indexBonus().dmg + perks().dmg
}
export const damageMult = () => rebirthDamage() * potion('damage') * (1 + gearDamage())

// Monsters discovered in World 1 (a stage with at least one kill) and the Boss Damage it gives.
export function monstersFound() {
  let n = 0
  for (let s = 1; s <= INDEX.monsters; s++) if ((state.kills[s] ?? 0) > 0) n++
  return n
}
export const bossBonus = () => (monstersFound() / INDEX.monsters) * 100 * INDEX.bossPer / 100

// --- Guns -------------------------------------------------------------------------------------------
export const isForgedId = (id) => typeof id === 'string' && id.startsWith('f-')
// Owns any kind of gun: the starter, a shop/free gun, or a forged / reward gun.
export function hasGun(id) {
  if (!id) return false
  if (isForgedId(id)) return state.forged.some((g) => g.id === id)
  return ownsGun(id)
}
export function gunName(id) {
  if (isForgedId(id)) return state.forged.find((g) => g.id === id)?.n ?? 'Gun'
  return GUNS.find((g) => g.id === id)?.name ?? 'Starter Blaster'
}
export const secondSlotOpen = () => state.rebirths >= REBIRTH.secondGun
export const trainGunId = () => (state.trainGun && hasGun(state.trainGun) ? state.trainGun : state.equipped)
// Fight power: the Fight gun plus a share of the second slot's gun (Rebirth 5).
export function fightPower() {
  let m = gunMultiplier(state.equipped)
  if (secondSlotOpen() && state.gun2 && state.gun2 !== state.equipped && hasGun(state.gun2)) m += REBIRTH.secondGunShare * gunMultiplier(state.gun2)
  return m
}

// Damage of one shot. mode 'fight' (dungeon) or 'train' (lanes); boss adds the Index's Boss Damage.
export function shotDamage(mode = 'fight', boss = false) {
  const gun = mode === 'train' ? gunMultiplier(trainGunId()) : fightPower()
  return state.damage * gun * damageMult() * (boss ? 1 + bossBonus() + perks().boss : 1)
}
// The same for an arbitrary gun (cards: what this gun would hit for).
export const shotWith = (id) => state.damage * gunMultiplier(id) * damageMult()
export const dps = (id, interval = DUNGEON.gun.fireInterval) => shotWith(id) / interval

// Base Damage one training hit adds on a lane of `power`.
export const trainGain = (power, gunId = trainGunId()) => power * rebirthTrain() * (1 + boostValue('train')) * Math.pow(gunMultiplier(gunId), ECONOMY.trainGunPow)

export const luckBonus = () => boostValue('luck') + indexBonus().luck + (equippedAura()?.luck ?? 0) + potion('luck')
export const cashMult = () => potion('cash') * (1 + perks().cash)
export const critChance = () => Math.min(0.75, DUNGEON.crit.chance + perks().crit)
export const extraOreChance = () => perks().ore
export const maxHp = () => Math.round(DUNGEON.player.hp * (1 + equippedArmor().reduce((n, a) => n + a.hp, 0)))
