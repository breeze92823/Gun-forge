import { Group } from 'three'
import { ITEMS, PETS } from '../config.js'
import { onChange, set, spend, state, track } from '../state.js'
import { formatNum, registerWindow, toast } from '../hud/hud.js'
import { player } from '../player.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { burst } from '../fx/particles.js'
import { RARITIES } from '../forge/data.js'
import { cashIcon, el, tap } from '../shop/ui.js'
import { addPet, addItem } from './rewards.js'
import { petSlots } from './bonus.js'
import { PET, petMesh, petThumb } from './models.js'
import { eggIcon } from './icons.js'

// Pets: eggs (bought with Cash at the Pets stall / the Nebula Egg, or won) hatch into a pet rolled
// from the egg's odds (PETS.eggs). Up to petSlots() pets follow you and add their +Damage.
// Followers hop along behind the player in a little arc.

export function rollPet(eggId, rnd = Math.random) {
  const odds = PETS.eggs[eggId]?.odds ?? {}
  const total = Object.values(odds).reduce((a, b) => a + b, 0)
  let x = rnd() * total
  for (const [k, w] of Object.entries(odds)) if ((x -= w) <= 0) return k
  return Object.keys(odds)[0]
}

// Hatches one owned egg: the pet goes into state.pets (auto-equipped if a slot is free).
export function hatch(eggId) {
  if ((state.items[eggId] ?? 0) < 1) return null
  if (state.pets.length >= PETS.max) {
    hubSfx.denied()
    toast(`Pet storage full (${PETS.max}): delete a pet first`, 'bad')
    return null
  }
  const kind = rollPet(eggId)
  const items = { ...state.items, [eggId]: state.items[eggId] - 1 }
  if (items[eggId] <= 0) delete items[eggId]
  set('items', items)
  addPet(kind)
  const free = petSlots() - state.pets.filter((p) => p.e).length
  if (free > 0) {
    const last = state.pets[state.pets.length - 1]
    set('pets', state.pets.map((p) => (p.id === last.id ? { ...p, e: true } : p)))
  }
  hatchShow(eggId, kind)
  track('hatch')
  return kind
}

export function togglePet(id) {
  const p = state.pets.find((x) => x.id === id)
  if (!p) return
  if (!p.e && state.pets.filter((x) => x.e).length >= petSlots()) {
    hubSfx.denied()
    toast(`Only ${petSlots()} pets can follow you`, 'bad')
    return
  }
  set('pets', state.pets.map((x) => (x.id === id ? { ...x, e: !x.e } : x)))
  hubSfx.purchase()
}
export function equipBestPets() {
  const best = [...state.pets].sort((a, b) => (PET[b.k]?.bonus ?? 0) - (PET[a.k]?.bonus ?? 0)).slice(0, petSlots()).map((p) => p.id)
  set('pets', state.pets.map((p) => ({ ...p, e: best.includes(p.id) })))
  hubSfx.purchase()
}
export function deletePet(id) {
  const p = state.pets.find((x) => x.id === id)
  if (!p || p.l) return false
  set('pets', state.pets.filter((x) => x.id !== id))
  return true
}

// --- Hatch reveal (overlay: the egg wobbles, cracks, the pet pops out) -------------------------------
function hatchShow(eggId, kind) {
  const it = ITEMS[eggId]
  const pet = PET[kind]
  const R = RARITIES[pet.r]
  const o = el('div', 'hatch', '', document.body)
  o.innerHTML = `<div class="hatch-egg">${eggIcon(it.color, it.spots)}</div><div class="hatch-pet" style="--rc:${R.color}"><div class="rays"></div><img alt="" src="${petThumb(kind)}"><b class="outline">${pet.name}</b><span class="outline">${R.name} · +${Math.round(pet.bonus * 100)}% Damage</span></div>`
  hubSfx.purchase()
  setTimeout(() => hubSfx.spinTick(player.renderPosition.x, player.renderPosition.z), 300)
  setTimeout(() => hubSfx.spinTick(player.renderPosition.x, player.renderPosition.z), 700)
  setTimeout(() => {
    o.classList.add('open')
    shopSfx.claim(pet.r >= 3)
    const p = player.renderPosition
    burst(p.x, p.y + 2, p.z, { count: 40 + pet.r * 15, speed: 7, up: 4, spread: 1, life: 1.2, gravity: 8, size: 0.3, color: [R.color, '#ffffff', R.glow], intensity: 2.4 })
  }, 1100)
  const close = () => o.remove()
  setTimeout(() => tap(o, close, false), 1300)
  setTimeout(close, 4200)
}

// --- Egg shop window ('pets': the hub's Pets stall and the Nebula Egg) -------------------------------
function renderShop(body) {
  body.innerHTML = ''
  el('div', 'note', `Hatch eggs for pets! Up to <b>${petSlots()}</b> follow you and add Damage. You have <b>${state.pets.length}/${PETS.max}</b> pets.`, body)
  const list = el('div', 'egg-list', '', body)
  for (const [id, e] of Object.entries(PETS.eggs)) {
    const it = ITEMS[id]
    const owned = state.items[id] ?? 0
    if (!e.cost && !owned) continue // reward-only eggs show once you have one
    const total = Object.values(e.odds).reduce((a, b) => a + b, 0)
    const card = el('div', 'egg-card', '', list)
    card.style.setProperty('--rc', RARITIES[it.r].color)
    card.innerHTML = `<div class="egg-top"><div class="egg-ico">${eggIcon(it.color, it.spots)}</div><div><b class="outline">${it.name}</b><small class="outline">You own ${owned}</small></div></div>
      <div class="egg-odds">${Object.entries(e.odds).map(([k, w]) => `<div class="eo" style="--rc:${RARITIES[PET[k].r].color}"><img alt="" src="${petThumb(k)}"><span class="outline">${((w / total) * 100).toFixed(w / total < 0.01 ? 1 : 0)}%</span></div>`).join('')}</div>`
    const acts = el('div', 'egg-acts', '', card)
    if (owned) tap(el('button', 'fbtn green outline', 'Hatch', acts), () => {
      hatch(id)
      renderShop(body)
    })
    if (e.cost) {
      const b = el('button', 'fbtn outline', `Buy ${cashIcon}${formatNum(e.cost)}`, acts)
      b.classList.toggle('poor', state.cash < e.cost)
      tap(b, () => {
        if (!spend(e.cost)) {
          hubSfx.denied()
          toast(`Need ${formatNum(e.cost - state.cash)} more Cash`, 'bad')
          return
        }
        addItem(id, 1)
        hatch(id)
        renderShop(body)
      })
    }
  }
}

// --- Followers --------------------------------------------------------------------------------------
let root = null
const followers = new Map() // pet id -> { group, x, z, y, phase }
function syncFollowers() {
  if (!root) return
  const want = state.pets.filter((p) => p.e && PET[p.k])
  for (const [id, f] of followers) {
    if (want.some((p) => p.id === id)) continue
    root.remove(f.group)
    f.group.traverse((o) => o.geometry?.dispose())
    followers.delete(id)
  }
  const p = player.renderPosition
  for (const pet of want) {
    if (followers.has(pet.id)) continue
    const g = petMesh(PET[pet.k])
    g.scale.setScalar(0.85)
    g.traverse((o) => (o.castShadow = !!o.isMesh))
    root.add(g)
    followers.set(pet.id, { group: g, x: p.x, z: p.z, y: p.y, phase: Math.random() * 6 })
  }
}

export function updatePets(dt, t) {
  if (!root || !followers.size) return
  const p = player.renderPosition
  const f = player.facing
  const n = followers.size
  let i = 0
  for (const fl of followers.values()) {
    // Slots in an arc behind the player.
    const a = f + Math.PI + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 1.6)
    const r = 2.2 + (i % 2) * 0.4
    const tx = p.x + Math.sin(a) * r
    const tz = p.z + Math.cos(a) * r
    const k = 1 - Math.exp(-dt * 6)
    const dx = tx - fl.x
    const dz = tz - fl.z
    fl.x += dx * k
    fl.z += dz * k
    fl.y += (p.y - fl.y) * k
    const moving = Math.hypot(dx, dz) > 0.3
    fl.phase += dt * (moving ? 12 : 3)
    const hop = moving ? Math.abs(Math.sin(fl.phase)) * 0.35 : Math.sin(fl.phase) * 0.05 + 0.05
    fl.group.position.set(fl.x, fl.y + hop, fl.z)
    const look = moving ? Math.atan2(dx, dz) : f
    let d = look - fl.group.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    fl.group.rotation.y += d * Math.min(1, dt * 8)
    i++
  }
}

export function installPets(scene) {
  root = new Group()
  root.name = 'pets'
  scene.add(root)
  registerWindow('pets', { title: 'Pet Eggs', cls: 'win-forge win-meta win-eggs', render: renderShop })
  onChange(syncFollowers)
}
