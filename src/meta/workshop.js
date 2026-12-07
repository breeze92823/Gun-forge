import { ENCHANT, WORKSHOP } from '../config.js'
import { set, spend, state, track } from '../state.js'
import { formatNum, gunMultiplier, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { bigBanner, cashIcon, el, tap } from '../shop/ui.js'
import { gunThumb } from '../forge/models.js'
import { fmtMult, RARITIES } from '../forge/data.js'

// Two Cash sinks for forged guns, both at hub stalls (tunables WORKSHOP and ENCHANT in config.js):
//   Workshop: upgrade a gun level by level (+WORKSHOP.per power each), paying Cash and merging
//             spare guns of at least its rarity (never locked or equipped ones).
//   Enchant:  roll random perks onto a gun (meta/bonus.js perks(): Damage, crit, Boss Damage, Cash,
//             extra ore); every roll of the same gun costs more.
// A gun's level is saved as `u`, its perks as `e` ([{ k, v, t }]) and its roll count as `ec`.

const PERK = Object.fromEntries(ENCHANT.perks.map((p) => [p.id, p]))
const inUse = (id) => id === state.equipped || id === state.gun2 || id === state.trainGun
const byPower = (a, b) => gunMultiplier(b.id) - gunMultiplier(a.id) || b.r - a.r
const pctTxt = (v) => `+${Math.round(v * 1000) / 10}%`

// --- Workshop ----------------------------------------------------------------------------------------
export const upgradeCost = (g) => Math.round(RARITIES[g.r].value * WORKSHOP.cashK * Math.pow(WORKSHOP.growth, g.u ?? 0))
// Spare guns an upgrade would use: unlocked, not equipped, at least the gun's rarity, weakest first.
function fodderFor(g) {
  return state.forged
    .filter((x) => x.id !== g.id && !x.l && !inUse(x.id) && x.r >= g.r)
    .sort((a, b) => gunMultiplier(a.id) - gunMultiplier(b.id))
    .slice(0, WORKSHOP.fodder(g.u ?? 0))
}

function upgrade(g) {
  const lvl = g.u ?? 0
  if (lvl >= WORKSHOP.max) return
  const need = WORKSHOP.fodder(lvl)
  const fodder = fodderFor(g)
  if (fodder.length < need) {
    hubSfx.denied()
    toast(`Needs ${need} spare ${RARITIES[g.r].name}+ gun${need > 1 ? 's' : ''} (unlocked, not equipped)`, 'bad', 2.6)
    return false
  }
  const cost = upgradeCost(g)
  if (!spend(cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(cost - state.cash)} more Cash`, 'bad')
    return false
  }
  const gone = new Set(fodder.map((x) => x.id))
  set('forged', state.forged.filter((x) => !gone.has(x.id)).map((x) => (x.id === g.id ? { ...x, u: lvl + 1 } : x)))
  track('workshop')
  shopSfx.upgrade(lvl + 1, WORKSHOP.max)
  bigBanner(`${g.n} +${lvl + 1}!`, lvl + 1 === WORKSHOP.max ? 'gold' : '', 1.6)
  return true
}

// --- Enchant -------------------------------------------------------------------------------------------
export const enchantCost = (g) => Math.round(ENCHANT.cost(g.r) * Math.pow(ENCHANT.growth, g.ec ?? 0))

function rollPerks(g) {
  const total = ENCHANT.tiers.reduce((n, t) => n + t.weight, 0)
  const pool = [...ENCHANT.perks]
  const out = []
  for (let s = 0; s < ENCHANT.slots(g.r) && pool.length; s++) {
    const p = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]
    let x = Math.random() * total
    let t = 0
    for (; t < ENCHANT.tiers.length - 1; t++) if ((x -= ENCHANT.tiers[t].weight) <= 0) break
    out.push({ k: p.id, v: Math.round(p.base * ENCHANT.tiers[t].k * 1000) / 1000, t })
  }
  return out
}

function enchant(g) {
  const cost = enchantCost(g)
  if (!spend(cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(cost - state.cash)} more Cash`, 'bad')
    return false
  }
  const e = rollPerks(g)
  set('forged', state.forged.map((x) => (x.id === g.id ? { ...x, e, ec: (x.ec ?? 0) + 1 } : x)))
  track('enchant')
  const top = Math.max(...e.map((p) => p.t))
  shopSfx.claim(top >= 3)
  if (top >= 3) shopSfx.fanfare()
  bigBanner(e.map((p) => `${PERK[p.k].name} ${ENCHANT.tiers[p.t].name}`).join(' + '), top >= 3 ? 'gold' : '', 1.8)
  return true
}

const perkLine = (p) => {
  const d = PERK[p.k]
  return d ? `<div class="ws-perk outline" style="--pc:${d.color}"><b>${d.name} ${ENCHANT.tiers[p.t]?.name ?? ''}</b><span>${pctTxt(p.v)} ${d.desc}</span></div>` : ''
}

// --- Shared window: gun list on the left, the chosen gun on the right -------------------------------
function gunWindow(kind) {
  let pick = null
  function render(body) {
    body.innerHTML = ''
    const guns = [...state.forged].sort(byPower)
    if (!guns.length) {
      el('div', 'note', 'No forged guns yet: bring ore from the <b>Dungeon</b> to the <b>Forge</b> first!', body)
      return
    }
    if (!guns.some((g) => g.id === pick)) pick = (guns.find((g) => g.id === state.equipped) ?? guns[0]).id
    const g = guns.find((x) => x.id === pick)
    const wrap = el('div', 'ws-wrap', '', body)
    const list = el('div', 'ws-list', '', wrap)
    for (const x of guns) {
      const R = RARITIES[x.r]
      const c = el('button', `ws-gun ${x.id === pick ? 'on' : ''}`, `<img alt="" src="${gunThumb(x)}"><span class="nm outline">${x.n}${x.u ? ` +${x.u}` : ''}</span><span class="mm outline">${fmtMult(gunMultiplier(x.id))}</span>${inUse(x.id) ? '<span class="ok">✔</span>' : ''}`, list)
      c.style.setProperty('--rc', R.color)
      tap(c, () => {
        pick = x.id
        render(body)
      }, false)
    }
    const side = el('div', 'ws-side', '', wrap)
    const R = RARITIES[g.r]
    side.style.setProperty('--rc', R.color)
    el('div', 'ws-top', `<img alt="" src="${gunThumb(g)}"><div><b class="outline">${g.n}${g.u ? ` +${g.u}` : ''}</b><small class="outline" style="color:${R.color}">${R.name} · ${fmtMult(gunMultiplier(g.id))} power</small></div>`, side)
    if (kind === 'workshop') workshopSide(side, g, body)
    else enchantSide(side, g, body)
  }

  function workshopSide(side, g, body) {
    const lvl = g.u ?? 0
    el('div', 'ws-lvl outline', `Level <b>${lvl}</b> / ${WORKSHOP.max}`, side)
    if (lvl >= WORKSHOP.max) {
      el('div', 'note', 'Max level! This gun is fully upgraded.', side)
      return
    }
    const next = g.m * (1 + WORKSHOP.per * (lvl + 1))
    el('div', 'ws-stat outline', `Power ${fmtMult(gunMultiplier(g.id))} <i>→</i> <em>${fmtMult(next)}</em>`, side)
    const need = WORKSHOP.fodder(lvl)
    const fodder = fodderFor(g)
    const f = el('div', 'ws-fodder', `<small class="outline">Merges ${need} spare ${R0(g)}+ gun${need > 1 ? 's' : ''}:</small>`, side)
    const row = el('div', 'ws-frow', '', f)
    for (let i = 0; i < need; i++) {
      const x = fodder[i]
      const c = el('div', `ws-slot ${x ? '' : 'empty'}`, x ? `<img alt="" src="${gunThumb(x)}">` : '?', row)
      if (x) c.style.setProperty('--rc', RARITIES[x.r].color)
    }
    if (fodder.length < need) el('small', 'ws-hint outline', 'Forge more guns, or unlock ones you want to merge', f)
    const cost = upgradeCost(g)
    const b = el('button', 'fbtn green outline ws-go', `Upgrade ${cashIcon}${formatNum(cost)}`, side)
    b.classList.toggle('poor', state.cash < cost || fodder.length < need)
    tap(b, () => {
      if (upgrade(g)) render(body)
    })
  }

  function enchantSide(side, g, body) {
    const slots = ENCHANT.slots(g.r)
    el('div', 'ws-lvl outline', `${slots} perk slot${slots > 1 ? 's' : ''}${slots < 2 ? ' · 2 slots from Legendary' : ''}`, side)
    const cur = el('div', 'ws-perks', '', side)
    if (g.e?.length) cur.innerHTML = g.e.map(perkLine).join('')
    else el('div', 'note', 'No perks yet. Enchant to roll random perks!', cur)
    el('small', 'ws-hint outline', 'Perks work while this is your Fight gun. A new roll replaces every perk.', side)
    const odds = ENCHANT.tiers.map((t) => `${t.name} ${t.weight}%`).join(' · ')
    el('small', 'ws-hint outline', `Tier odds: ${odds}`, side)
    const cost = enchantCost(g)
    const b = el('button', 'fbtn purple outline ws-go', `Enchant ${cashIcon}${formatNum(cost)}`, side)
    b.classList.toggle('poor', state.cash < cost)
    tap(b, () => {
      if (enchant(g)) render(body)
    })
  }
  return render
}
const R0 = (g) => RARITIES[g.r].name

export function installWorkshop() {
  registerWindow('workshop', { title: 'Workshop', cls: 'win-forge win-meta win-ws', render: gunWindow('workshop') })
  registerWindow('enchant', { title: 'Enchant', cls: 'win-forge win-meta win-ws', render: gunWindow('enchant') })
}
