import { ECONOMY, FORGE, ORES } from '../config.js'
import { addCash, bagSize, set, state } from '../state.js'
import * as hubSfx from '../audio/sfx.js'
import { closeWindow, formatNum, GUNS, gunMultiplier, openWindow, registerWindow, toast } from '../hud/hud.js'
import { countOres, fmtMult, isForgedId, ORE, oreValue, RARITIES, TYPES } from './data.js'
import { gunThumb } from './models.js'
import * as sfx from './sfx.js'

// The Backpack (forged guns: cards -> detail -> Equip / Lock / Sell, plus "Equip Best") and the
// Sell window (Ore and Guns tabs), both drawn into the HUD's window shell. (The tutorial's button
// rings live in coach.js.)

let equipFn = () => {}

function el(tag, cls, html = '', parent = null) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  parent?.appendChild(e)
  return e
}
function tap(node, fn) {
  node.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (node.disabled) return
    node.classList.add('press')
    hubSfx.uiClick()
    fn(e)
  })
  const up = () => node.classList.remove('press')
  node.addEventListener('pointerup', up)
  node.addEventListener('pointerleave', up)
  node.addEventListener('pointercancel', up)
}

const cash = '<svg viewBox="0 0 24 24" class="ci"><rect x="2" y="6" width="20" height="13" rx="2" fill="#3fbf4a" stroke="#10142b" stroke-width="2"/><circle cx="12" cy="12.5" r="3.2" fill="#c8ffb0" stroke="#10142b" stroke-width="1.5"/></svg>'
const lockSvg = (on) => `<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="12" rx="2.5" fill="${on ? '#ffd21f' : '#8d94b5'}" stroke="#10142b" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0${on ? 'v3' : ''}" fill="none" stroke="#10142b" stroke-width="2.4"/><circle cx="12" cy="15.5" r="1.8" fill="#10142b"/></svg>`

// A faceted rock in the ore's colour (ore cards, slots).
export function oreIcon(color) {
  return `<svg viewBox="0 0 40 40" class="ore-ico"><path d="M7 24 11 11 22 6 33 12 35 25 26 34 12 33Z" fill="${color}" stroke="#10142b" stroke-width="2.6" stroke-linejoin="round"/><path d="M11 11 22 6 24 16 14 20Z" fill="#fff" opacity="0.35"/><path d="M24 16 33 12 35 25 27 24Z" fill="#000" opacity="0.18"/><path d="M14 20 24 16 27 24 20 29Z" fill="#fff" opacity="0.12"/></svg>`
}

const stars = (q) => '★'.repeat(q) + '<i>' + '★'.repeat(5 - q) + '</i>'
const curName = () => (isForgedId(state.equipped) ? state.forged.find((g) => g.id === state.equipped)?.n : GUNS.find((g) => g.id === state.equipped)?.name) ?? 'Starter Blaster'

export function installBackpack({ equip }) {
  equipFn = equip
  registerWindow('backpack', { title: 'Backpack', cls: 'win-forge', render: renderBackpack })
  registerWindow('sell', { title: 'Sell', cls: 'win-forge win-sell', render: renderSell })
}

// --- Backpack ---------------------------------------------------------------------------------------
let bpTab = 'guns'
function renderBackpack(body, detailId = null) {
  body.innerHTML = ''
  if (detailId) return renderDetail(body, detailId)
  const tabs = el('div', 'sl-tabs', '', body)
  for (const [id, name] of [['guns', 'Guns'], ['ore', `Ore ${state.ores.length}/${bagSize()}`]]) {
    const b = el('button', `sl-tab outline ${bpTab === id ? 'on' : ''}`, name, tabs)
    tap(b, () => {
      bpTab = id
      renderBackpack(body)
    })
  }
  if (bpTab === 'ore') return renderOreTab(body)
  const guns = [...state.forged].sort((a, b) => b.m - a.m || b.r - a.r)
  const head = el('div', 'bp-head', '', body)
  el('div', 'bp-cur outline', `Equipped: <b>${curName()}</b> <span>${fmtMult(gunMultiplier(state.equipped))}</span>`, head)
  el('div', 'bp-cap outline', `${guns.length}/${FORGE.maxGuns}`, head)
  const tools = el('div', 'bp-tools', '', body)
  const best = el('button', 'fbtn green outline', 'Equip Best', tools)
  tap(best, () => {
    const top = guns[0]
    if (!top || top.m <= gunMultiplier(state.equipped) || top.id === state.equipped) {
      hubSfx.denied()
      toast(top ? 'You already hold your best gun!' : 'Forge a gun first!', 'bad')
      return
    }
    equipFn(top.id)
    renderBackpack(body)
  })
  const sellB = el('button', 'fbtn red outline', 'Sell', tools)
  tap(sellB, () => openWindow('sell'))
  if (!guns.length) {
    el('div', 'note', 'No forged guns yet!<br>Bring ore from the <b>Dungeon</b> to the <b>Forge</b> to craft one.', body)
    return
  }
  const grid = el('div', 'bp-grid', '', body)
  for (const g of guns) {
    const R = RARITIES[g.r]
    const card = el('button', `bp-card ${g.id === state.equipped ? 'on' : ''}`, '', grid)
    card.dataset.gun = g.id
    card.style.setProperty('--rc', R.color)
    card.innerHTML = `<img alt="" src="${gunThumb(g)}"><span class="m outline">${fmtMult(g.m)}</span><span class="st">${stars(g.q)}</span><span class="nm outline">${g.n}</span>${g.l ? `<span class="lk">${lockSvg(true)}</span>` : ''}${g.id === state.equipped ? '<span class="ok">✔</span>' : ''}`
    tap(card, () => renderBackpack(body, g.id))
  }
}

function renderOreTab(body) {
  const c = countOres(state.ores)
  const kinds = ORES.filter((o) => c[o.id])
  if (!kinds.length) {
    el('div', 'note', `Your backpack holds <b>${bagSize()}</b> ores. It's empty: clear a <b>Dungeon</b> stage to find one!`, body)
    return
  }
  el('div', 'note', 'Bring ore to the <b>Forge</b> to craft a gun. Rarer ore = rarer guns!', body)
  const list = el('div', 'sl-list', '', body)
  for (const o of kinds) {
    const odds = FORGE.odds[o.id] ?? []
    const best = RARITIES[odds.reduce((b, w, i) => (w > 0 ? i : b), 0)]
    el('div', 'sl-row', `<div class="ico">${oreIcon(o.color)}</div><div class="tx"><b class="outline">${o.name} <span>x${c[o.id]}</span></b><small class="outline">Can forge up to <span style="color:${best.color}">${best.name}</span></small></div>`, list)
  }
}

function renderDetail(body, id) {
  const g = state.forged.find((f) => f.id === id)
  if (!g) return renderBackpack(body)
  const R = RARITIES[g.r]
  const cur = gunMultiplier(state.equipped)
  const on = g.id === state.equipped
  const ratio = g.m / cur
  const cmp = on ? 'Your equipped gun' : ratio > 1.005 ? `<span class="up">▲ ${ratio.toFixed(1)}x more than your ${curName()}</span>` : ratio < 0.995 ? `<span class="down">▼ ${ratio.toFixed(2)}x of your ${curName()}</span>` : `Same as your ${curName()}`
  const d = el('div', 'bp-detail', '', body)
  d.style.setProperty('--rc', R.color)
  d.innerHTML = `
    <button class="back outline">‹ Back</button>
    <div class="pic"><img alt="" src="${gunThumb(g)}"><span class="st">${stars(g.q)}</span></div>
    <div class="info">
      <div class="nm outline">${g.n}</div>
      <div class="ty outline"><b>${R.name}</b> · ${TYPES[g.t]?.name ?? ''}</div>
      <div class="stats">
        <div class="stat"><small>DAMAGE</small><b class="outline">${formatNum(Math.round(state.damage * g.m))}</b><small>per shot</small></div>
        <div class="stat"><small>POWER</small><b class="outline">${fmtMult(g.m)}</b><small>${TYPES[g.t]?.tag ?? ''}</small></div>
      </div>
      <div class="cmp outline">${cmp}</div>
    </div>
    <div class="acts">
      <button class="fbtn lock">${lockSvg(g.l)}</button>
      <button class="fbtn red outline sell" ${on || g.l ? 'disabled' : ''}>Sell ${cash}${formatNum(g.v)}</button>
      <button class="fbtn green outline eq" ${on ? 'disabled' : ''}>${on ? 'Equipped' : 'Equip'}</button>
    </div>`
  tap(d.querySelector('.back'), () => renderBackpack(body))
  tap(d.querySelector('.eq'), () => {
    equipFn(g.id)
    renderBackpack(body, g.id)
  })
  tap(d.querySelector('.lock'), () => {
    setLock(g.id, !g.l)
    renderBackpack(body, g.id)
  })
  tap(d.querySelector('.sell'), () => {
    sellGuns([g.id])
    renderBackpack(body)
  })
}

export function setLock(id, on) {
  set('forged', state.forged.map((g) => (g.id === id ? { ...g, l: on } : g)))
}

// --- Selling -----------------------------------------------------------------------------------------
const sellable = (g) => !g.l && g.id !== state.equipped
export function sellGuns(ids) {
  const take = new Set(ids)
  let sum = 0
  for (const g of state.forged) if (take.has(g.id) && sellable(g)) sum += g.v
  if (!sum) {
    hubSfx.denied()
    return 0
  }
  set('forged', state.forged.filter((g) => !(take.has(g.id) && sellable(g))))
  addCash(sum)
  sfx.sell(sum)
  toast(`Sold for ${formatNum(sum)} Cash!`, 'good')
  return sum
}
function sellOre(id, n) {
  const left = [...state.ores]
  let sold = 0
  for (let i = left.length - 1; i >= 0 && sold < n; i--) {
    if (left[i] === id || id === '*') {
      sold++
      left.splice(i, 1)
    }
  }
  if (!sold) return 0
  const sum = id === '*' ? state.ores.reduce((a, o) => a + oreValue(o), 0) : oreValue(id) * sold
  set('ores', left)
  addCash(sum)
  sfx.sell(sum)
  toast(`Sold ore for ${formatNum(sum)} Cash!`, 'good')
  return sum
}

let sellTab = 'guns'
function renderSell(body) {
  body.innerHTML = ''
  const tabs = el('div', 'sl-tabs', '', body)
  for (const [id, name] of [['ore', 'Ore'], ['guns', 'Guns']]) {
    const b = el('button', `sl-tab outline ${sellTab === id ? 'on' : ''}`, name, tabs)
    tap(b, () => {
      sellTab = id
      renderSell(body)
    })
  }
  const list = el('div', 'sl-list', '', body)
  const foot = el('div', 'sl-foot', '', body)
  let totalV = 0
  if (sellTab === 'ore') {
    const c = countOres(state.ores)
    const kinds = ORES.filter((o) => c[o.id])
    if (!kinds.length) el('div', 'note', 'No ore to sell. Collect ore in the <b>Dungeon</b>!', list)
    for (const o of kinds) {
      const v = oreValue(o.id) * c[o.id]
      totalV += v
      const row = el('div', 'sl-row', `<div class="ico">${oreIcon(o.color)}</div><div class="tx"><b class="outline">${o.name} <span>x${c[o.id]}</span></b><small class="outline">${cash}${formatNum(oreValue(o.id))} each</small></div>`, list)
      const b = el('button', 'fbtn green outline', `Sell ${cash}${formatNum(v)}`, row)
      tap(b, () => {
        sellOre(o.id, c[o.id])
        renderSell(body)
      })
    }
  } else {
    const guns = [...state.forged].sort((a, b) => a.m - b.m)
    if (!guns.length) el('div', 'note', 'Forge guns to sell them here!', list)
    for (const g of guns) {
      const R = RARITIES[g.r]
      const ok = sellable(g)
      if (ok) totalV += g.v
      const row = el('div', `sl-row ${ok ? '' : 'keep'}`, `<div class="ico gun" style="--rc:${R.color}"><img alt="" src="${gunThumb(g)}"></div><div class="tx"><b class="outline" style="color:${R.color}">${g.n}</b><small class="outline">${R.name} · ${fmtMult(g.m)} · ${cash}${formatNum(g.v)}</small></div>`, list)
      const lk = el('button', 'fbtn lock', lockSvg(g.l), row)
      tap(lk, () => {
        setLock(g.id, !g.l)
        renderSell(body)
      })
      const b = el('button', 'fbtn green outline', g.id === state.equipped ? 'Equipped' : 'Sell', row)
      b.disabled = !ok
      tap(b, () => {
        sellGuns([g.id])
        renderSell(body)
      })
    }
  }
  el('div', 'sl-total outline', `${cash}<span>${formatNum(totalV)}</span>`, foot)
  const all = el('button', 'fbtn green outline big', sellTab === 'ore' ? 'Sell all ore' : 'Sell all unlocked', foot)
  all.disabled = !totalV
  tap(all, () => {
    if (sellTab === 'ore') sellOre('*', Infinity)
    else sellGuns(state.forged.filter(sellable).map((g) => g.id))
    renderSell(body)
  })
}

export { closeWindow }
