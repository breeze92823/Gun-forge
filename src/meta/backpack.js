import { ARMOR, AURAS, COMBAT, DUNGEON, FORGE, ITEMS, PETS, REBIRTH, TITLES } from '../config.js'
import { set, state } from '../state.js'
import { formatNum, GUNS, gunMultiplier, openWindow, registerWindow, toast } from '../hud/hud.js'
import { authState } from '../bloxity.js'
import * as hubSfx from '../audio/sfx.js'
import { gunThumb, objectThumb, portrait } from '../forge/models.js'
import { gunMesh } from '../hub/guns.js'
import { fmtMult, RARITIES, TYPES } from '../forge/data.js'
import { sellGuns, setLock } from '../forge/backpack.js'
import { cashIcon, el, tap } from '../shop/ui.js'
import { dps, gunName, hasGun, isForgedId, petSlots, secondSlotOpen, shotWith, trainGain, trainGunId } from './bonus.js'
import { auraUnlocked, buyArmor, currentAvatar, equipArmor, equipAura, equipTitle, titleUnlocked, toggleShow } from './gear.js'
import { describe, useItem } from './items.js'
import { deletePet, equipBestPets, hatch, togglePet } from './pets.js'
import { ARMOR_BY_ID, armorThumb, PET, petThumb } from './models.js'
import { auraIcon, eggIcon, ICON, potionIcon } from './icons.js'
import { view as indexView } from './indexbook.js'
import { adventOpenedCount } from './advent.js'

// The Backpack: your name, Fight / Train loadouts (the Fight gun is used in the Dungeon, the Train
// gun on the training pads; a second Fight slot opens at Rebirth 5), a portrait of your avatar with
// its armor slots (eye = drawn on you or not) and Titles; on the right, tabs for Weapons, Armor,
// Items (potions), Eggs, Pets and Auras.

const stars = (q) => '★'.repeat(q) + '<i>' + '★'.repeat(5 - q) + '</i>'
let mode = 'fight' // loadout being edited
let tab = 'weapon'
let sort = 'best'
let sub = null // { kind: 'gun' | 'pet' | 'titles', id }

const shopThumb = (id) => objectThumb(`gun:${id}`, () => {
  const m = gunMesh(id, 1)
  m.rotation.z = 0.62
  return m
}, { yaw: 0, pitch: 0 })
const gunPic = (id) => (isForgedId(id) ? gunThumb(state.forged.find((g) => g.id === id) ?? {}) : shopThumb(id))
const rarityOf = (id) => (isForgedId(id) ? state.forged.find((g) => g.id === id)?.r ?? 0 : id === 'starter' ? 0 : 2)

// Every gun you own: forged / reward guns plus the starter, the free gun and shop guns.
function allGuns() {
  const list = state.forged.map((g) => ({ id: g.id, name: g.u ? `${g.n} +${g.u}` : g.n, r: g.r, m: gunMultiplier(g.id), v: g.v, l: g.l, forged: true, at: 0 }))
  for (const g of GUNS) if (hasGun(g.id)) list.push({ id: g.id, name: g.name, r: g.id === 'starter' ? 0 : 2, m: g.mult, v: 0, l: true, forged: false })
  return list
}
const cardStat = (g) => (mode === 'fight' ? `${formatNum(dps(g.id))}/sec` : `+${formatNum(trainGain(1, g.id))}/hit`)
const slotGun = () => (mode === 'fight' ? state.equipped : trainGunId())

function equipTo(id, slot) {
  if (slot === 'train') set('trainGun', id === state.equipped ? '' : id)
  else if (slot === 'gun2') set('gun2', state.gun2 === id ? '' : id)
  else {
    if (state.gun2 === id) set('gun2', '')
    equipFn(id)
  }
  hubSfx.purchase()
}
let equipFn = (id) => set('equipped', id)

// --- Left panel --------------------------------------------------------------------------------------
function renderLeft(left, body) {
  const name = authState.user?.displayName || authState.user?.username || authState.guest?.displayName || 'Guest'
  el('div', 'bp2-name outline', name, left)
  const slots = el('div', 'bp2-slots', '', left)
  const g = slotGun()
  const s1 = el('button', 'bp2-slot on', `<span class="n outline">1</span><img alt="" src="${gunPic(g)}"><b class="outline">${gunName(g)}</b>`, slots)
  tap(s1, () => {
    tab = 'weapon'
    rerender()
  })
  if (mode === 'fight') {
    if (secondSlotOpen()) {
      const g2 = state.gun2 && hasGun(state.gun2) ? state.gun2 : ''
      const s2 = el('button', 'bp2-slot', g2 ? `<span class="n outline">2</span><img alt="" src="${gunPic(g2)}"><b class="outline">${gunName(g2)}</b>` : `<span class="n outline">2</span><b class="outline">Empty</b><small class="outline">+${Math.round(REBIRTH.secondGunShare * 100)}% of its power</small>`, slots)
      tap(s2, () => {
        tab = 'weapon'
        toast('Pick a gun, then "Slot 2"', '', 1.8)
        rerender()
      })
    } else el('div', 'bp2-slot locked', `${ICON.lock}<b class="outline">Rebirth ${REBIRTH.secondGun}</b>`, slots)
  } else el('div', 'bp2-slot locked', `<b class="outline">Train gun</b><small class="outline">Strong guns train faster too</small>`, slots)

  const bottom = el('div', 'bp2-bottom', '', left)
  const pic = el('div', 'bp2-avatar', '', bottom)
  const src = portrait(currentAvatar())
  if (src) el('img', '', '', pic).src = src
  const titles = el('button', 'bp2-titles outline', `${ICON.title}Titles`, pic)
  tap(titles, () => {
    sub = { kind: 'titles' }
    rerender()
  })
  const ar = el('div', 'bp2-armor', '', bottom)
  for (const slot of ['helmet', 'chest']) {
    const id = state[slot]
    const a = ARMOR_BY_ID[id]
    const box = el('div', 'bp2-aslot', '', ar)
    const cell = el('button', `bp2-acell ${a ? 'on' : ''}`, a ? `<img alt="" src="${armorThumb(id)}"><small class="outline">${a.name}</small>` : `<span class="ph">${slot === 'helmet' ? ICON.armor : ICON.armor}</span><small class="outline">Empty</small>`, box)
    if (a) cell.style.setProperty('--rc', RARITIES[a.r].color)
    tap(cell, () => {
      tab = 'armor'
      rerender()
    })
    const shown = slot === 'helmet' ? state.showHelmet : state.showChest
    const eye = el('button', `bp2-eye ${shown ? '' : 'off'}`, shown ? ICON.eye : ICON.eyeOff, box)
    tap(eye, () => {
      toggleShow(slot)
      rerender()
    })
  }
}

// --- Tabs -------------------------------------------------------------------------------------------------
const TABS = [
  ['weapon', 'Weapon', ICON.weapon],
  ['armor', 'Armor', ICON.armor],
  ['items', 'Items', ICON.items],
  ['eggs', 'Eggs', ICON.eggs],
  ['pets', 'Pets', ICON.pets],
  ['auras', 'Auras', ICON.auras],
]

function renderWeapons(grid, body) {
  const guns = allGuns().sort((a, b) => (sort === 'best' ? b.m - a.m || b.r - a.r : b.r - a.r || b.m - a.m))
  const cur = slotGun()
  const best = el('button', 'bp2-card bp2-best', `<b class="outline">Equip Best</b><span class="outline">${guns.filter((x) => x.id === cur).length}/1</span><small class="outline">${guns.length} guns</small>`, grid)
  tap(best, () => {
    const top = guns[0]
    if (!top || top.id === cur) {
      hubSfx.denied()
      return toast('You already hold your best gun!', 'bad')
    }
    equipTo(top.id, mode === 'fight' ? 'fight' : 'train')
    rerender()
  })
  for (const g of guns) {
    const on = g.id === cur || (mode === 'fight' && g.id === state.gun2 && secondSlotOpen())
    const R = RARITIES[g.r]
    const c = el('button', `bp2-card bp-card ${on ? 'on' : ''}`, '', grid)
    c.dataset.gun = g.id
    c.style.setProperty('--rc', R.color)
    c.innerHTML = `<span class="st outline">${cardStat(g)}</span>${g.v ? `<span class="vl outline">Value: ${formatNum(g.v)}</span>` : ''}<img alt="" src="${gunPic(g.id)}"><span class="nm outline">${g.name}</span><span class="mm outline">${fmtMult(g.m)}</span>${on ? '<span class="ok">✔</span>' : ''}${g.forged && g.l ? `<span class="lk">${ICON.lock}</span>` : ''}`
    tap(c, () => {
      sub = { kind: 'gun', id: g.id }
      rerender()
    })
  }
}

function renderGunDetail(body, id) {
  const g = allGuns().find((x) => x.id === id)
  if (!g) {
    sub = null
    return rerender()
  }
  const f = state.forged.find((x) => x.id === id)
  const R = RARITIES[g.r]
  const fightOn = state.equipped === id
  const trainOn = trainGunId() === id
  const d = el('div', 'bp-detail bp2-detail', '', body)
  d.style.setProperty('--rc', R.color)
  d.innerHTML = `
    <button class="back outline">‹ Back</button>
    <div class="pic"><img alt="" src="${gunPic(id)}">${f ? `<span class="st">${stars(f.q)}</span>` : ''}</div>
    <div class="info">
      <div class="nm outline">${g.name}</div>
      <div class="ty outline"><b>${R.name}</b>${f ? ` · ${TYPES[f.t]?.name ?? ''}` : ''}</div>
      <div class="stats">
        <div class="stat"><small>DAMAGE</small><b class="outline">${formatNum(shotWith(id))}</b><small>per shot</small></div>
        <div class="stat"><small>DPS</small><b class="outline">${formatNum(dps(id))}</b><small>in the dungeon</small></div>
        <div class="stat"><small>TRAINING</small><b class="outline">+${formatNum(trainGain(1, id))}</b><small>per pad power</small></div>
      </div>
    </div>
    <div class="acts"></div>`
  tap(d.querySelector('.back'), () => {
    sub = null
    rerender()
  })
  const acts = d.querySelector('.acts')
  if (f) {
    const lk = el('button', 'fbtn lock', ICON.lock, acts)
    lk.classList.toggle('off', !f.l)
    tap(lk, () => {
      setLock(id, !f.l)
      rerender()
    })
    const sell = el('button', 'fbtn red outline sell', `Sell ${cashIcon}${formatNum(f.v)}`, acts)
    sell.disabled = f.l || fightOn || state.trainGun === id || state.gun2 === id
    tap(sell, () => {
      sellGuns([id])
      sub = null
      rerender()
    })
  }
  const eq = el('button', 'fbtn green outline eq', fightOn ? 'Fighting' : 'Equip Fight', acts)
  eq.disabled = fightOn
  tap(eq, () => {
    equipTo(id, 'fight')
    rerender()
  })
  const tr = el('button', 'fbtn outline blue', trainOn ? 'Training' : 'Equip Train', acts)
  tr.disabled = trainOn
  tap(tr, () => {
    equipTo(id, 'train')
    rerender()
  })
  if (secondSlotOpen() && !fightOn) {
    const s2 = el('button', 'fbtn outline purple', state.gun2 === id ? 'Remove Slot 2' : 'Slot 2', acts)
    tap(s2, () => {
      equipTo(id, 'gun2')
      rerender()
    })
  }
}

function renderArmor(grid, body) {
  const list = [...ARMOR].sort((a, b) => Number(state.armor.includes(b.id)) - Number(state.armor.includes(a.id)) || b.r - a.r)
  for (const a of list) {
    const own = state.armor.includes(a.id)
    const on = state[a.slot] === a.id
    const R = RARITIES[a.r]
    const c = el('button', `bp2-card ${on ? 'on' : ''} ${own ? '' : 'locked'}`, '', grid)
    c.style.setProperty('--rc', R.color)
    c.innerHTML = `<span class="st outline">+${Math.round(a.hp * 100)}% HP</span><span class="vl outline">+${Math.round(a.dmg * 100)}% Damage</span><img alt="" src="${armorThumb(a.id)}"><span class="nm outline">${a.name}</span><span class="mm outline" style="color:${R.color}">${own ? R.name : a.cost ? `${cashIcon}${formatNum(a.cost)}` : a.src}</span>${on ? '<span class="ok">✔</span>' : ''}`
    tap(c, () => {
      if (own) equipArmor(a.id)
      else if (a.cost) buyArmor(a.id)
      else {
        hubSfx.denied()
        return toast(`Get it from: ${a.src}`, 'bad', 2)
      }
      rerender()
    })
  }
}

function renderItems(grid, body, kind) {
  const ids = Object.keys(ITEMS).filter((id) => ITEMS[id].kind === kind && (state.items[id] ?? 0) > 0)
  if (!ids.length) {
    el('div', 'note', kind === 'egg' ? 'No eggs yet. Buy them at the <b>Pets</b> stall, or win them from Daily Rewards and the Advent Calendar!' : 'No potions yet. Get them from <b>Daily Rewards</b>, the <b>Lucky Wheel</b> and the <b>Advent Calendar</b>!', grid)
    if (kind === 'egg') tap(el('button', 'fbtn green outline', 'Egg Shop', grid), () => openWindow('pets'))
    return
  }
  for (const id of ids) {
    const it = ITEMS[id]
    const R = RARITIES[it.r]
    const left = (state.buffs[id] ?? 0) - Date.now()
    const c = el('button', 'bp2-card item', '', grid)
    c.style.setProperty('--rc', R.color)
    c.innerHTML = `<span class="st outline">${it.name}</span><span class="vl outline" style="color:${R.color}">${left > 0 ? 'Active!' : R.name}</span><div class="ico">${kind === 'egg' ? eggIcon(it.color, it.spots) : potionIcon(it.color, it.effect)}</div><span class="cnt outline">x${state.items[id]}</span><span class="nm sm outline">${kind === 'egg' ? 'Tap to hatch' : describe(id)}</span>`
    tap(c, () => {
      if (kind === 'egg') hatch(id)
      else useItem(id)
      rerender()
    })
  }
}

function renderPets(grid, body) {
  const on = state.pets.filter((p) => p.e).length
  const best = el('button', 'bp2-card bp2-best', `<b class="outline">Equip Best</b><span class="outline">${on}/${petSlots()}</span><small class="outline">${state.pets.length}/${PETS.max} pets</small>`, grid)
  tap(best, () => {
    if (!state.pets.length) return toast('Hatch an egg first!', 'bad')
    equipBestPets()
    rerender()
  })
  const pets = [...state.pets].sort((a, b) => Number(b.e) - Number(a.e) || (PET[b.k]?.bonus ?? 0) - (PET[a.k]?.bonus ?? 0))
  for (const p of pets) {
    const def = PET[p.k]
    if (!def) continue
    const R = RARITIES[def.r]
    const c = el('button', `bp2-card ${p.e ? 'on' : ''}`, '', grid)
    c.style.setProperty('--rc', R.color)
    c.innerHTML = `<span class="st outline">+${Math.round(def.bonus * 100)}% Dmg</span><img alt="" src="${petThumb(p.k)}"><span class="nm outline">${def.name}</span><span class="mm outline" style="color:${R.color}">${R.name}</span>${p.e ? '<span class="ok">✔</span>' : ''}${p.l ? `<span class="lk">${ICON.lock}</span>` : ''}`
    tap(c, () => {
      sub = { kind: 'pet', id: p.id }
      rerender()
    })
  }
}
function renderPetDetail(body, id) {
  const p = state.pets.find((x) => x.id === id)
  const def = p && PET[p.k]
  if (!def) {
    sub = null
    return rerender()
  }
  const R = RARITIES[def.r]
  const d = el('div', 'bp-detail bp2-detail', '', body)
  d.style.setProperty('--rc', R.color)
  d.innerHTML = `<button class="back outline">‹ Back</button><div class="pic"><img alt="" src="${petThumb(p.k)}"></div>
    <div class="info"><div class="nm outline">${def.name}</div><div class="ty outline"><b>${R.name}</b> pet</div>
    <div class="stats"><div class="stat"><small>BONUS</small><b class="outline">+${Math.round(def.bonus * 100)}%</b><small>Damage</small></div></div></div><div class="acts"></div>`
  tap(d.querySelector('.back'), () => {
    sub = null
    rerender()
  })
  const acts = d.querySelector('.acts')
  const lk = el('button', 'fbtn lock', ICON.lock, acts)
  lk.classList.toggle('off', !p.l)
  tap(lk, () => {
    set('pets', state.pets.map((x) => (x.id === id ? { ...x, l: !x.l } : x)))
    rerender()
  })
  const del = el('button', 'fbtn red outline', 'Release', acts)
  del.disabled = p.l || p.e
  tap(del, () => {
    if (deletePet(id)) toast(`${def.name} was released`, '', 2)
    sub = null
    rerender()
  })
  const eq = el('button', 'fbtn green outline', p.e ? 'Unequip' : 'Equip', acts)
  tap(eq, () => {
    togglePet(id)
    rerender()
  })
}

function renderAuras(grid, body) {
  for (const a of AURAS) {
    const own = state.auras.includes(a.id) || auraUnlocked(a)
    const on = state.aura === a.id
    const c = el('button', `bp2-card ${on ? 'on' : ''} ${own ? '' : 'locked'}`, '', grid)
    c.style.setProperty('--rc', a.colors[0])
    const bonus = [a.dmg ? `+${Math.round(a.dmg * 100)}% Dmg` : '', a.luck ? `+${Math.round(a.luck * 100)}% Luck` : ''].filter(Boolean).join(' ')
    c.innerHTML = `<span class="st outline">${a.name}</span><span class="vl outline">${own ? bonus : a.cost ? `${cashIcon}${formatNum(a.cost)}` : a.src}</span><div class="ico aura">${auraIcon(a.colors)}</div><span class="nm sm outline">${own ? bonus || a.src : a.src}</span>${on ? '<span class="ok">✔</span>' : ''}`
    tap(c, () => {
      equipAura(a.id)
      rerender()
    })
  }
}

function renderTitles(body) {
  const ctx = { idx: indexView(), advent: adventOpenedCount() }
  const d = el('div', 'bp2-titlelist', '', body)
  const back = el('button', 'fbtn outline', '‹ Back', d)
  tap(back, () => {
    sub = null
    rerender()
  })
  for (const t of TITLES) {
    const ok = titleUnlocked(t, ctx)
    const on = state.title === t.id
    const row = el('button', `bp2-title ${on ? 'on' : ''} ${ok ? '' : 'locked'}`, `<b class="outline" style="color:${t.color}">${t.name}</b><small class="outline">${ok ? (on ? 'Equipped' : 'Tap to wear') : t.need}</small>`, d)
    tap(row, () => {
      if (!ok) {
        hubSfx.denied()
        return toast(`Unlock: ${t.need}`, 'bad')
      }
      equipTitle(t.id)
      rerender()
    })
  }
}

let rootBody = null
const rerender = () => rootBody?.isConnected && render(rootBody)
function render(body) {
  rootBody = body
  body.innerHTML = ''
  const win = body.closest('.win')
  const h2 = win?.querySelector('h2')
  if (h2) {
    h2.innerHTML = 'Backpack'
    const sw = el('div', 'bp2-mode', '', h2)
    for (const [id, name] of [['fight', 'Fight'], ['train', 'Train']]) {
      const b = el('button', `bp2-mbtn outline ${mode === id ? 'on' : ''}`, name, sw)
      tap(b, () => {
        mode = id
        render(body)
      })
    }
    const so = el('button', 'bp2-mbtn sort outline', `Sort: ${sort === 'best' ? 'Best' : 'Rarity'}`, sw)
    tap(so, () => {
      sort = sort === 'best' ? 'rarity' : 'best'
      render(body)
    })
  }
  if (sub?.kind === 'titles') return renderTitles(body)
  const wrap = el('div', 'bp2-wrap', '', body)
  const left = el('div', 'bp2-left', '', wrap)
  const right = el('div', 'bp2-right', '', wrap)
  renderLeft(left, body)
  const tabs = el('div', 'meta-tabs', '', right)
  for (const [id, name, icon] of TABS) {
    const b = el('button', `meta-tab ${tab === id ? 'on' : ''}`, `${icon}<span class="outline">${name}</span>`, tabs)
    tap(b, () => {
      tab = id
      sub = null
      render(body)
    })
  }
  const panel = el('div', 'bp2-panel', '', right)
  if (sub?.kind === 'gun') return renderGunDetail(panel, sub.id)
  if (sub?.kind === 'pet') return renderPetDetail(panel, sub.id)
  const grid = el('div', 'bp2-grid', '', panel)
  if (tab === 'weapon') renderWeapons(grid, body)
  else if (tab === 'armor') renderArmor(grid, body)
  else if (tab === 'items') renderItems(grid, body, 'potion')
  else if (tab === 'eggs') renderItems(grid, body, 'egg')
  else if (tab === 'pets') renderPets(grid, body)
  else renderAuras(grid, body)
}

export function installBackpack2({ equip } = {}) {
  if (equip) equipFn = equip
  registerWindow('backpack', {
    title: 'Backpack',
    cls: 'win-forge win-meta win-bp2',
    render: (body) => {
      sub = null
      render(body)
    },
  })
}
export { DUNGEON, COMBAT, FORGE, gunMultiplier }
