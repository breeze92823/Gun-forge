import { DUNGEON } from '../config.js'
import { state } from '../state.js'
import { GUNS, gunMultiplier } from '../hud/hud.js'
import { hasGun, shotDamage } from '../meta/bonus.js'
import { need as rebirthLevel, ready as rebirthReady } from '../meta/rebirth.js'

// Lane motivation, Phase 1 (information only, no rewards): how close the player is to the next
// wall. Used by the barrier signs + hub gate sign (dungeon.js) and the death screen.
const N = DUNGEON.zones

// Your per-shot fight damage against the stage's suggested damage. pct = have / need (1 = ready).
export function power(k) {
  const need = DUNGEON.suggested(Math.max(1, Math.min(N, k)))
  const have = shotDamage('fight')
  return { need, have, pct: need > 0 ? have / need : 1 }
}

// The rebirth gate in front of the player, or null: their highest stage is a cleared boss stage
// and the next block of 5 needs more rebirths. { stage (the one it opens), need, level, levelNeed, ready }
export function wallGate() {
  const s = state.stage
  if (s >= N || s % 5 !== 0 || !((state.kills?.[s] ?? 0) > 0)) return null
  const need = DUNGEON.rebirthGate(s + 1)
  if (state.rebirths >= need) return null
  return { stage: s + 1, last: Math.min(N, s + 5), need, level: state.level, levelNeed: rebirthLevel(), ready: rebirthReady() }
}

// The best gun multiplier the player owns (what Equip Best would pick).
function bestOwned() {
  let m = 0
  for (const g of state.forged) m = Math.max(m, gunMultiplier(g.id))
  for (const g of GUNS) if (hasGun(g.id)) m = Math.max(m, g.mult)
  return m
}

// One short line: the step that closes the gap to stage k fastest, from what the player has now.
export function hint(k = state.stage) {
  const gate = wallGate()
  if (gate) return gate.ready ? `Rebirth now to reach Rebirth ${gate.need}` : `Reach Level ${gate.levelNeed}, then Rebirth`
  if (power(k).pct >= 1) return 'You are strong enough!'
  const cur = gunMultiplier(state.equipped)
  const best = bestOwned()
  if (best > cur * 1.05) return `Equip your best gun: +${Math.round((best / cur - 1) * 100)}% damage`
  if (state.ores.length >= 3) return 'Forge your ores into a stronger gun'
  return 'Train in the lanes to grow your Damage'
}

// Calls onReady(stage) once per stage, the moment the player's damage reaches its suggested value.
const announced = new Set()
let lastStage = 0
let lastReady = true
export function watchReady(onReady) {
  const s = state.stage
  const ready = power(s).pct >= 1
  if (s === lastStage && !lastReady && ready && !announced.has(s) && !wallGate()) {
    announced.add(s)
    onReady(s)
  }
  lastStage = s
  lastReady = ready
}
