import { AURAS, DUNGEON, ECONOMY, HUB, OFFLINE, REBIRTH } from '../config.js'
import { onChange, onHydrate, set, spend, state } from '../state.js'
import { formatNum, registerWindow, toast, closeWindow } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { burst } from '../fx/particles.js'
import { player } from '../player.js'
import { bigBanner, cashIcon, el, tap } from '../shop/ui.js'
import { rebirthDamage, rebirthTrain, trainGain } from './bonus.js'
import { ICON } from './icons.js'

// Rebirth: at REBIRTH.level(r) you may rebirth. It resets your Power (base Damage, the bottom-bar
// upgrades) and Level, and gives a bigger damage multiplier, stronger training pads, a longer
// offline cap and a rebirth token. Skip = rebirth without the Level, for Cash. Auto Rebirth (bought
// once with Cash) rebirths by itself the moment the Level is reached.
// Offline training: on load, time away (capped) pays base Damage as if your best pad kept going.

export const need = () => REBIRTH.level(state.rebirths)
export const ready = () => state.level >= need()

export function rebirth(paid = false) {
  if (!paid && !ready()) return false
  const r = state.rebirths + 1
  set('rebirths', r)
  set('tokens', state.tokens + REBIRTH.tokens)
  set('damage', ECONOMY.startDamage)
  set('bought', ECONOMY.upgrades.map(() => 0))
  set('level', 1)
  set('xp', 0)
  // Rebirth auras unlock themselves.
  const auras = new Set(state.auras)
  for (const a of AURAS) if (a.need?.rebirths && r >= a.need.rebirths) auras.add(a.id)
  if (auras.size !== state.auras.length) set('auras', [...auras])
  shopSfx.fanfare()
  bigBanner(`Rebirth #${r}!`, 'gold', 2.6)
  const p = player.renderPosition
  for (let i = 0; i < 3; i++) setTimeout(() => burst(p.x, p.y + 1.5, p.z, { count: 80, speed: 8, up: 6, spread: 1, life: 1.5, gravity: 7, size: 0.32, color: ['#c07bff', '#ff4f7a', '#ffd21f', '#ffffff'], intensity: 2.8 }), i * 200)
  toast(`${rebirthDamage(r).toFixed(2)}x Damage · ${rebirthTrain(r)}x training pads`, 'good', 3.4)
  return true
}

function skip() {
  const cost = REBIRTH.skipCost(state.rebirths)
  if (!spend(cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(cost - state.cash)} more Cash`, 'bad')
    return false
  }
  return rebirth(true)
}

function toggleAuto() {
  if (!state.autoOwned) {
    if (!spend(REBIRTH.autoCost)) {
      hubSfx.denied()
      toast(`Need ${formatNum(REBIRTH.autoCost - state.cash)} more Cash`, 'bad')
      return
    }
    set('autoOwned', true)
    set('autoRebirth', true)
    shopSfx.fanfare()
    toast('Auto Rebirth unlocked!', 'good')
    return
  }
  set('autoRebirth', !state.autoRebirth)
  hubSfx.purchase()
}

const fx = (n) => `${Number.isInteger(n) ? n : n.toFixed(2).replace(/0$/, '')}x`
function render(body) {
  body.innerHTML = ''
  const r = state.rebirths
  const win = body.closest('.win')
  const h2 = win?.querySelector('h2')
  if (h2) h2.textContent = `Rebirth #${r + 1}`
  const top = el('div', 'rb-top', '', body)
  el('div', 'rb-get outline', 'You get', top)
  const auto = el('button', `rb-auto outline ${state.autoRebirth ? 'on' : ''}`, `${ICON.rebirth}<span>AUTO${state.autoOwned ? (state.autoRebirth ? ' ON' : ' OFF') : ''}</span>${state.autoOwned ? '' : `<em>${cashIcon}${formatNum(REBIRTH.autoCost)}</em>`}`, top)
  tap(auto, () => {
    toggleAuto()
    render(body)
  })
  const cards = el('div', 'rb-cards', '', body)
  el('div', 'rb-card dmg', `<span class="ic">${ICON.burst}</span><b class="outline">DAMAGE</b><div class="outline">${fx(rebirthDamage(r))} <i>→</i> <em>${fx(rebirthDamage(r + 1))}</em></div>`, cards)
  el('div', 'rb-card pad', `<span class="ic">${ICON.pad}</span><b class="outline">NEW PAD</b><div class="outline"><em>${fx(rebirthTrain(r + 1))}</em> Power</div>`, cards)
  el('div', 'rb-card off', `<span class="ic">${ICON.clock}</span><b class="outline">OFFLINE</b><div class="outline">${REBIRTH.offlineHours(r)}h <i>→</i> <em>${REBIRTH.offlineHours(r + 1)}h</em></div>`, cards)
  const extra = []
  if (r + 1 === REBIRTH.secondGun) extra.push('2nd weapon slot')
  for (const a of AURAS) if (a.need?.rebirths === r + 1) extra.push(`${a.name} Aura`)
  DUNGEON.rebirthGates.forEach((g, i) => { if (g === r + 1) extra.push(`Stages ${i * 5 + 1}-${i * 5 + 5}`) })
  for (const l of HUB.limited) if (r + 1 === 5 && /Rebirth 5/.test(l.unlock)) extra.push(l.name)
  if (extra.length) el('div', 'rb-extra outline', `Unlocks: <b>${extra.join(' · ')}</b>`, body)
  el('div', 'rb-warn outline', 'Rebirth resets your Power and Level', body)
  const foot = el('div', 'rb-foot', '', body)
  const pct = Math.min(100, (state.level / need()) * 100)
  const bar = el('button', `rb-bar ${ready() ? 'ready' : ''}`, `<i style="width:${pct}%"></i><span class="ic">${ICON.burst}</span><span class="t outline">${ready() ? 'REBIRTH!' : `Lv. ${state.level} / ${need()}`}</span>`, foot)
  tap(bar, () => {
    if (!ready()) {
      hubSfx.denied()
      toast(`Reach Level ${need()} to rebirth (train and clear stages for XP)`, 'bad', 2.6)
      return
    }
    rebirth()
    render(body)
  })
  const skipB = el('button', 'rb-skip outline', `SKIP<em>${cashIcon}${formatNum(REBIRTH.skipCost(r))}</em>`, foot)
  skipB.disabled = ready()
  tap(skipB, () => {
    if (skip()) render(body)
  })
}

// --- Offline training ----------------------------------------------------------------------------------
let lastOffline = 0
function offline(doc) {
  const away = (Date.now() - (doc?.lastSeen ?? 0)) / 1000
  if (!doc?.lastSeen || away < OFFLINE.minAway || away > 3.2e7) return
  const cap = REBIRTH.offlineHours(state.rebirths) * 3600
  const secs = Math.min(away, cap)
  const best = HUB.lanes.list.reduce((m, l, i) => (state.lanes[i] ? Math.max(m, l.power) : m), 1)
  const gain = Math.floor(secs * OFFLINE.rate * trainGain(best))
  if (gain < 1) return
  set('damage', state.damage + gain)
  const now = Date.now()
  if (now - lastOffline < 15000) document.querySelector('.offline-pop')?.remove()
  lastOffline = now
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const pop = el('div', 'offline-pop', '', document.body)
  pop.innerHTML = `<div class="ic">${ICON.clock}</div><b class="outline">Welcome back!</b><span class="outline">You trained offline for ${h ? `${h}h ` : ''}${m}m${away > cap ? ` (max ${REBIRTH.offlineHours(state.rebirths)}h)` : ''}</span><em class="outline">+${formatNum(gain)} Damage</em><button class="fbtn green outline">Nice!</button>`
  tap(pop.querySelector('button'), () => pop.remove())
  setTimeout(() => shopSfx.claim(true), 400)
  setTimeout(() => pop.remove(), 12000)
}

// The Rebirth button's "%" badge shows progress; a dot when you can rebirth.
function badgeLoop() {
  const btn = [...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Rebirth'))
  if (btn) {
    let dot = btn.querySelector('.dot')
    if (!dot) dot = el('span', 'dot', '!', btn)
    dot.style.display = ready() ? '' : 'none'
  }
  setTimeout(badgeLoop, 2000)
}

let autoBusy = false
export function installRebirth() {
  registerWindow('rebirth', { title: 'Rebirth', cls: 'win-forge win-meta win-rebirth', render })
  onHydrate(offline)
  onChange(() => {
    if (autoBusy || !state.autoRebirth || !ready()) return
    autoBusy = true
    setTimeout(() => {
      autoBusy = false
      if (state.autoRebirth && ready()) {
        if (document.querySelector('.win-rebirth')) closeWindow()
        rebirth()
      }
    }, 600)
  })
  setTimeout(badgeLoop, 1500)
}
