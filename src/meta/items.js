import { ITEMS } from '../config.js'
import { onChange, set, state } from '../state.js'
import { toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import { el, tap } from '../shop/ui.js'
import { potionIcon } from './icons.js'

// Potions: timed boosts (ITEMS: damage x, luck +, cash x). Using one starts its timer, or adds its
// time to the same potion already running; the strongest running potion of an effect counts
// (meta/bonus.js potion()). Running potions show as chips with a countdown under the top-right
// buttons. Timers are wall-clock (state.buffs: id -> epoch ms), so they also run out offline.

export const isPotion = (id) => ITEMS[id]?.kind === 'potion'
export const itemCount = (id) => state.items[id] ?? 0

export function useItem(id) {
  const it = ITEMS[id]
  if (!it || itemCount(id) < 1) return false
  if (it.kind !== 'potion') return false
  const now = Date.now()
  const until = Math.max(now, state.buffs[id] ?? 0) + it.secs * 1000
  const items = { ...state.items, [id]: itemCount(id) - 1 }
  if (items[id] <= 0) delete items[id]
  set('items', items)
  set('buffs', { ...state.buffs, [id]: until })
  hubSfx.levelUp()
  toast(`${it.name} active!`, 'good')
  return true
}

export const fmtTime = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
export function describe(id) {
  const it = ITEMS[id]
  if (!it) return ''
  if (it.kind === 'egg') return 'Hatch it for a pet!'
  const mins = Math.round(it.secs / 60)
  if (it.effect === 'luck') return `+${Math.round(it.add * 100)}% Luck for ${mins} min`
  return `${it.mult}x ${it.effect === 'damage' ? 'Damage' : 'Cash'} for ${mins} min`
}

// --- Buff chips --------------------------------------------------------------------------------------
let bar = null
const chips = new Map()
function tick() {
  if (!bar) return
  const now = Date.now()
  let expired = false
  for (const [id, until] of Object.entries(state.buffs)) {
    if (until <= now) {
      expired = true
      continue
    }
    let c = chips.get(id)
    if (!c) {
      const it = ITEMS[id]
      c = el('button', 'hud-buff', `${potionIcon(it?.color ?? '#fff', it?.effect)}<span class="t outline"></span>`, bar)
      tap(c, () => toast(`${it?.name}: ${describe(id)}`, '', 2.4))
      chips.set(id, c)
    }
    c.querySelector('.t').textContent = fmtTime(until - now)
    c.classList.toggle('low', until - now < 30000)
  }
  for (const [id, c] of chips) {
    if ((state.buffs[id] ?? 0) > now) continue
    c.remove()
    chips.delete(id)
  }
  if (expired) {
    const left = Object.fromEntries(Object.entries(state.buffs).filter(([, u]) => u > now))
    set('buffs', left)
  }
}

export function installItems() {
  const hud = document.querySelector('.hud')
  bar = el('div', 'hud-buffs', '', hud ?? document.body)
  setInterval(tick, 1000)
  onChange(() => bar && tick())
}
