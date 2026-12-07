import { Vector3 } from 'three'
import { onKey } from '../input.js'
import { player } from '../player.js'
import * as sfx from '../audio/sfx.js'

// Proximity prompts: register a spot with a radius and an action. The nearest spot
// the player stands in shows a prompt anchored above it (key badge + text pill,
// projected from 3D every frame). E (or tapping the prompt) triggers it. A `fixed` spot's prompt stays
// in the lower middle of the screen instead: for floor pads, which you stand on top of in first person.
const spots = []
let active = null
let el = null
let keyEl = null
let textEl = null
const v = new Vector3()

export function addSpot({ x, y = 0, z, radius = 4, text, key = 'E', action, height = 2.2, fixed = false, enabled = () => true }) {
  const s = { x, y, z, radius, text, key, action, height, fixed, enabled }
  spots.push(s)
  return s
}

function trigger() {
  if (!active) return
  sfx.uiClick()
  active.action(active)
}

export function installInteract() {
  el = document.createElement('div')
  el.className = 'prompt'
  el.innerHTML = '<span class="prompt-key"></span><span class="prompt-text"></span>'
  keyEl = el.querySelector('.prompt-key')
  textEl = el.querySelector('.prompt-text')
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    trigger()
  })
  document.body.appendChild(el)
  onKey('KeyE', trigger)
}

export function updateInteract(camera) {
  const p = player.renderPosition
  let best = null
  let bestD = Infinity
  for (const s of spots) {
    const d = Math.hypot(s.x - p.x, s.z - p.z)
    if (d < s.radius && d < bestD && Math.abs(p.y - s.y) < 3 && s.enabled()) {
      best = s
      bestD = d
    }
  }
  if (best !== active) {
    active = best
    if (best) sfx.promptPop()
    el.classList.toggle('show', !!best)
  }
  if (!active) return
  const text = typeof active.text === 'function' ? active.text() : active.text
  if (textEl.textContent !== text) textEl.textContent = text
  if (keyEl.textContent !== active.key) keyEl.textContent = active.key
  if (active.fixed) v.set(0, -0.28, 0)
  else v.set(active.x, active.y + active.height, active.z).project(camera)
  if (v.z > 1) {
    el.style.opacity = '0'
    return
  }
  el.style.opacity = ''
  const x = (v.x * 0.5 + 0.5) * window.innerWidth
  const y = (-v.y * 0.5 + 0.5) * window.innerHeight
  el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`
}
