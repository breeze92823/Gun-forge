import { TUTORIAL, TUTORIAL_DONE } from './config.js'
import { addCash, boostCost, boostLevel, state, tutorialReached } from './state.js'
import { STEP, tutorialActive } from './tutorial.js'
import { training } from './hub/shooting.js'
import { player } from './player.js'
import { burst } from './fx/particles.js'
import { toast } from './hud/hud.js'
import { bigBanner, el } from './shop/ui.js'
import * as sfx from './shop/sfx.js'

// The tutorial's on-screen coach for the steps after the Forge opens: a pulsing ring + bouncing
// arrow + label on the button to press (Auto -> Forge, Equip / Backpack -> gun -> Equip, Ore Bag's
// buy button, the shop's close button), the late steps' completion checks (they also complete
// for players who already did the thing), and the "Tutorial Complete!" celebration.
let ring = null
let arrow = null
let label = null
let wasActive = false
let toppedUp = false

export function installCoach() {
  ring = el('div', 'coach-ring', '', document.body)
  arrow = el('div', 'coach-arrow', '<svg viewBox="0 0 40 60"><path d="M12 2h16v32h10L20 58 2 34h10z" fill="#fff" stroke="#10142b" stroke-width="3" stroke-linejoin="round"/></svg>', document.body)
  label = el('div', 'coach-text outline', '', document.body)
  for (const n of [ring, arrow, label]) n.style.display = 'none'
  wasActive = tutorialActive()
}

const q = (sel) => document.querySelector(sel)
const isForged = (id) => typeof id === 'string' && id.startsWith('f-')

// What to ring right now: [element, text] or null.
function target(step) {
  const forge = q('.fg.show')
  const win = q('.win-back')
  if (step === STEP.craft && forge?.classList.contains('ph-select')) {
    const go = q('.fg-btn.go.ready')
    if (go) return [go, 'Forge a Gun!']
    const auto = q('.fg-btn.auto:not([disabled])')
    return auto ? [auto, 'Press Auto!'] : null
  }
  if (step === STEP.equip) {
    if (forge) return forge.classList.contains('ph-reveal') ? [q('.fg-reveal .eq'), 'Equip your Gun!'] : null
    if (win) {
      const eq = q('.bp-detail .eq:not([disabled])')
      if (eq) return [eq, 'Equip to your hand!']
      const card = q('.bp-card')
      if (card) return [card, 'Tap your new Gun!']
      const tab = [...document.querySelectorAll('.win .sl-tab, .win .meta-tab')].find((b) => /^(Guns|Weapon)/.test(b.textContent))
      return tab ? [tab, 'Open your Guns!'] : [q('.win .x'), 'Close this!']
    }
    return [[...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Backpack')), 'Equip your Gun!']
  }
  if (step === STEP.upgrade && win) {
    const buy = q('.up-row[data-boost="bag"] .up-buy')
    return buy ? [buy, 'Upgrade your Ore Bag!'] : [q('.win .x'), 'Close this!']
  }
  if (step === STEP.train && win) return [q('.win .x'), 'Close the Shop!']
  return null
}

function place(node, text) {
  const show = !!node
  for (const n of [ring, arrow, label]) n.style.display = show ? '' : 'none'
  if (!show) return
  const r = node.getBoundingClientRect()
  if (!r.width) {
    for (const n of [ring, arrow, label]) n.style.display = 'none'
    return
  }
  const size = Math.max(r.width, r.height) + 22
  ring.style.width = ring.style.height = `${size}px`
  ring.style.transform = `translate(${r.left + r.width / 2 - size / 2}px, ${r.top + r.height / 2 - size / 2}px)`
  // Arrow above the target (below it when there is no room).
  const above = r.top > 110
  const ax = r.left + r.width / 2
  arrow.style.transform = above ? `translate(${ax - 18}px, ${r.top - 70}px)` : `translate(${ax - 18}px, ${r.bottom + 14}px) rotate(180deg)`
  if (label.textContent !== text) label.textContent = text
  const ly = above ? Math.max(30, r.top - 78) : r.bottom + 76
  const half = label.offsetWidth / 2 + 8 // keep the whole label on screen
  label.style.transform = `translate(${Math.min(window.innerWidth - half, Math.max(half, ax))}px, ${ly}px) translate(-50%, ${above ? '-100%' : '0'})`
}

function celebrate() {
  sfx.fanfare()
  bigBanner('Tutorial Complete!', 'gold', 3.2)
  const p = player.renderPosition
  for (let i = 0; i < 3; i++) {
    setTimeout(() => burst(p.x, p.y + 2, p.z, { count: 90, speed: 9, up: 6, spread: 1, life: 1.6, gravity: 8, drag: 1, size: 0.34, color: ['#ffd21f', '#ff4a7a', '#3fd2ff', '#7dff5a', '#ffffff'], intensity: 2.6 }), i * 220)
  }
}

export function updateCoach() {
  if (!ring) return
  const active = tutorialActive()
  if (wasActive && !active && state.tutorial >= TUTORIAL_DONE) celebrate()
  wasActive = active
  if (!active) {
    if (ring.style.display !== 'none') place(null)
    return
  }
  const step = state.tutorial
  // Late steps complete as soon as their condition holds.
  if (step === STEP.craft && state.forged.length > 0) tutorialReached(STEP.craft + 1)
  else if (step === STEP.equip && isForged(state.equipped)) tutorialReached(STEP.equip + 1)
  else if (step === STEP.upgrade && boostLevel('bag') >= 1) tutorialReached(STEP.upgrade + 1)
  else if (step === STEP.train && training.hits >= TUTORIAL.trainHits) tutorialReached(STEP.train + 1)
  // The Ore Bag step needs its price: a new player is topped up once (a tutorial gift).
  if (state.tutorial === STEP.upgrade && !toppedUp && state.cash < boostCost('bag')) {
    toppedUp = true
    const gift = boostCost('bag') - Math.floor(state.cash)
    addCash(gift)
    toast(`Tutorial gift: +${gift} Cash!`, 'good', 3)
  }
  const t = target(state.tutorial)
  place(t?.[0] ?? null, t?.[1] ?? '')
}
