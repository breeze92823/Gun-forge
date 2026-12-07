import { FARM } from '../config.js'
import { onKey } from '../input.js'
import { player, resetPlayer } from '../player.js'
import { syncYawToPlayer } from '../camera.js'
import { lanes } from '../hub/training.js'
import { state } from '../state.js'
import { burst } from '../fx/particles.js'
import { toast } from '../hud/hud.js'
import * as sfx from './sfx.js'
import { el, tap } from './ui.js'

// FARM (F / the button by the bottom bar): teleports you into your best unlocked training lane,
// facing its dummy, so auto-fire starts at once. Free. Hidden in the dungeon (the HUD's .dgn).
let canFarm = () => true

function bestLane() {
  let best = null
  for (const l of lanes) if (state.lanes[l.index] && (!best || l.power > best.power)) best = l
  return best
}

export function farm() {
  if (!canFarm()) return
  const l = bestLane()
  if (!l) return
  const p = player.renderPosition
  burst(p.x, p.y + 1, p.z, { count: 30, speed: 5, up: 3, spread: 1, life: 0.6, gravity: 2, size: 0.3, color: ['#bff3ff', '#ffffff', '#ffd21f'], intensity: 2.6 })
  const z = Math.min(l.z1 - 1.6, l.dummyZ + 12)
  resetPlayer({ x: l.x, y: l.y + 0.3, z }, Math.PI) // facing -Z, toward the dummy
  syncYawToPlayer()
  burst(l.x, l.y + 1, z, { count: 50, speed: 6, up: 4, spread: 1, life: 0.8, gravity: 4, size: 0.32, color: ['#bff3ff', '#ffffff', '#ffd21f'], intensity: 2.8 })
  burst(l.x, l.y + 0.2, z, { count: 24, speed: 5, dir: [0, 0.05, 0], spread: 0.1, life: 0.6, gravity: 0, drag: 2, size: 0.35, color: '#bff3ff', intensity: 2 })
  sfx.teleport()
  toast(`Training at ${l.name}: ${l.power}x Power!`, 'good', 2)
}

export function installFarm({ enabled } = {}) {
  if (enabled) canFarm = enabled
  const hud = document.querySelector('.hud')
  if (!hud) return
  const b = el('button', 'hud-farm', '<span class="key">F</span><svg viewBox="0 0 48 48"><path d="M8 40 30 18M18 40l-4-4M40 40 18 18M30 40l4-4" stroke="#10142b" stroke-width="9" stroke-linecap="round"/><path d="M8 40 30 18M40 40 18 18" stroke="#e8ecf4" stroke-width="5" stroke-linecap="round"/><path d="M30 18l6-10 4 4zM18 18 12 8 8 12z" fill="#e8ecf4" stroke="#10142b" stroke-width="2.5" stroke-linejoin="round"/><path d="M14 36l-4 4M34 36l4 4" stroke="#c9752e" stroke-width="5" stroke-linecap="round"/></svg><b class="outline">FARM</b><small class="outline">FREE</small>', hud)
  tap(b, farm)
  onKey(FARM.key, farm)
}
