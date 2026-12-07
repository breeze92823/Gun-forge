import './forge.css'
import { Box3, Color, Group, Vector3 } from 'three'
import { CAMERA, FORGE, ORES } from '../config.js'
import { set, spend, state, tutorialReached, countForge } from '../state.js'
import { STEP } from '../tutorial.js'
import { burst } from '../fx/particles.js'
import { setDucked } from '../audio/core.js'
import * as hubSfx from '../audio/sfx.js'
import { formatNum, gunMultiplier, toast } from '../hud/hud.js'
import { buildStage, SPOT } from './stage.js'
import { forgedMesh } from './models.js'
import * as sfx from './sfx.js'
import { countOres, finish, fmtMult, mainOre, ORE, oddsFor, orePow, RARITIES, rollGun, saved, TYPES } from './data.js'
import { installBackpack, oreIcon } from './backpack.js'

// The Forge: Open at the hub's forge -> pick ores (or Auto) -> Forge -> a short cinematic on the
// forging set (stage.js): the ores melt in the crucible, it tips and pours into the mould, the
// blank flies to the anvil where the player hammers it in time with a closing ring (5 taps,
// PERFECT / GREAT / OK -> the gun's stars and damage), it is quenched in the barrel, a rarity
// roulette spins and the gun is revealed with a fanfare sized to its rarity. The gun is saved the
// moment Forge is pressed (ores spent, gun in the backpack), so leaving mid-way loses nothing;
// the hammer only upgrades its quality.
//
// While open, the hub keeps running underneath but the camera is ours (updateForge runs after
// the hub camera each frame), the HUD and touch controls hide, and keys are captured.

const B = FORGE.beats
const H = FORGE.hammer
let stage = null
let camera = null
let opts = {}
let phase = 'closed'
let pt = 0 // seconds in the phase
let crucible = {} // ore id -> count chosen
let chunks = [] // { mesh, id, t, x, z, rest, landed }
let gun = null // the rolled gun (with its roll-only `luck`)
let hot = null // the hot gun on the set (Group around the mesh)
let hotMesh = null
let tapsDone = 0
let ringT = 0
let streak = 0
let scores = []
let strikeT = 9 // s since the last hammer strike (animation)
let misses = 0 // rings that closed with no tap, this strike (two restart, the third counts as late)
let pending = [] // queued ore drops from Auto: { id, at }
let rouletteNext = 0
let rouletteIdx = 0
let rouletteSeq = []
let revealFx = 0
let skipping = false

const S = FORGE.stage
const camPos = new Vector3()
const camLook = new Vector3()
const wantPos = new Vector3()
const wantLook = new Vector3()
let shake = 0
const v = new Vector3()
const v2 = new Vector3()

// --- DOM ---------------------------------------------------------------------------------------
let ui = {}
function el(tag, cls, html = '', parent = null) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  parent?.appendChild(e)
  return e
}
function tap(node, fn, sound = true) {
  node.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (node.disabled) return
    node.classList.add('press')
    if (sound) hubSfx.uiClick()
    fn(e)
  })
  const up = () => node.classList.remove('press')
  node.addEventListener('pointerup', up)
  node.addEventListener('pointerleave', up)
  node.addEventListener('pointercancel', up)
}

function buildUi() {
  const root = el('div', 'fg', '', document.body)
  root.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (phase === 'hammer') strike()
  })
  ui.root = root
  ui.title = el('div', 'fg-title outline', '', root)
  ui.sub = el('div', 'fg-sub outline', '', root)
  ui.x = el('button', 'fg-x', '✕', root)
  tap(ui.x, () => close())
  ui.odds = el('div', 'fg-odds', '', root)
  // Ore inventory (right, or a strip above the bar in portrait).
  ui.inv = el('div', 'fg-inv', '<div class="fg-inv-h outline">Your Ore</div><div class="fg-inv-grid"></div>', root)
  ui.invGrid = ui.inv.querySelector('.fg-inv-grid')
  // Bottom bar: 4 slots + Auto / Clear / Forge.
  ui.bar = el('div', 'fg-bar', '', root)
  const slots = el('div', 'fg-slots', '', ui.bar)
  ui.slots = []
  for (let i = 0; i < FORGE.slots; i++) {
    const s = el('button', 'fg-slot', '<span class="plus">+</span>', slots)
    tap(s, () => removeOre(i), false)
    ui.slots.push(s)
  }
  const btns = el('div', 'fg-btns', '', ui.bar)
  ui.auto = el('button', 'fg-btn auto outline', 'Auto', btns)
  ui.clear = el('button', 'fg-btn clear outline', 'Clear', btns)
  ui.go = el('button', 'fg-btn go outline', 'Add ore', btns)
  tap(ui.auto, autoFill)
  tap(ui.clear, clearOres)
  tap(ui.go, startForge, false)
  ui.skip = el('button', 'fg-skip outline', `<b>SKIP</b><span>${cashIcon()}${FORGE.skipCost}</span>`, root)
  tap(ui.skip, skip)
  // Hammer mini-game.
  ui.tap = el('div', 'fg-tap', '<div class="ring"></div><div class="core outline">Tap!</div><div class="grade outline"></div><div class="pips"></div>', root)
  ui.ring = ui.tap.querySelector('.ring')
  ui.core = ui.tap.querySelector('.core')
  ui.grade = ui.tap.querySelector('.grade')
  ui.pips = ui.tap.querySelector('.pips')
  // Rarity + reveal.
  ui.rarity = el('div', 'fg-rarity outline', '', root)
  ui.reveal = el('div', 'fg-reveal', '', root)
  ui.flash = el('div', 'fg-flash', '', root)
}

const cashIcon = () => '<svg viewBox="0 0 24 24" class="ci"><rect x="2" y="6" width="20" height="13" rx="2" fill="#3fbf4a" stroke="#10142b" stroke-width="2"/><circle cx="12" cy="12.5" r="3.2" fill="#c8ffb0" stroke="#10142b" stroke-width="1.5"/></svg>'

// --- Install / open / close -----------------------------------------------------------------------
export function installForge(scene, options = {}) {
  opts = options
  stage = buildStage(scene)
  buildUi()
  installBackpack({ equip: (id) => equipGun(id) })
  // Keys while open: captured so the hub doesn't move or open menus underneath.
  window.addEventListener('keydown', (e) => {
    if (phase === 'closed') return
    if (e.target instanceof HTMLInputElement) return
    e.stopImmediatePropagation()
    e.preventDefault()
    if (e.repeat) return
    if (phase === 'hammer' && (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE')) strike()
    else if (phase === 'select' && (e.code === 'Enter' || e.code === 'KeyE')) startForge()
    else if (phase === 'select' && e.code === 'KeyQ') autoFill()
    else if (phase === 'reveal' && (e.code === 'Enter' || e.code === 'KeyE' || e.code === 'Space')) collect(false)
    else if (e.code === 'Escape' && (phase === 'select' || phase === 'reveal')) phase === 'reveal' ? collect(false) : close()
  }, true)
  if (import.meta.env.DEV) {
    window.__forge = {
      give(id = 'stone', n = 1) {
        for (let i = 0; i < n; i++) state.ores.push(id)
        set('ores', [...state.ores])
        if (phase === 'select') renderSelect()
      },
      open,
      state: () => ({ phase, crucible, gun }),
    }
  }
}

export const forgeOpen = () => phase !== 'closed'

export function openForge() {
  if (phase !== 'closed') return
  open()
}

function open() {
  if (state.tutorial === STEP.forge) tutorialReached(STEP.forge + 1)
  document.body.classList.add('forge-open')
  stage.show(true)
  setDucked(true)
  crucible = {}
  clearChunks()
  resetSet()
  setPhase('select')
  shot('select')
  camPos.copy(wantPos)
  camLook.copy(wantLook)
  sfx.open()
  ui.root.classList.add('show')
}

function close() {
  if (phase === 'closed') return
  // Ores chosen but not forged go back to the backpack (they were never taken).
  phase = 'closed'
  ui.root.className = 'fg'
  document.body.classList.remove('forge-open')
  stage.show(false)
  setDucked(false)
  clearChunks()
  removeHot()
  pending = []
  if (camera) {
    camera.fov = CAMERA.fov
    camera.updateProjectionMatrix()
  }
}

function setPhase(p) {
  phase = p
  pt = 0
  ui.root.className = `fg show ph-${p}`
  const titles = { select: '', melt: 'Melting!', pour: 'Pouring!', carry: 'Get ready!', hammer: 'Hammer it!', shape: 'Hammer it!', quench: 'Cooling!', roulette: 'Forging...', reveal: '' }
  ui.title.textContent = titles[p] ?? ''
  ui.sub.textContent = ''
  if (p === 'select') renderSelect()
}

// --- Selection ---------------------------------------------------------------------------------
const available = () => {
  const have = countOres(state.ores)
  for (const [id, n] of Object.entries(crucible)) have[id] = (have[id] ?? 0) - n
  return have
}
const total = () => Object.values(crucible).reduce((a, b) => a + b, 0)

function renderSelect() {
  const have = available()
  const kinds = ORES.filter((o) => (countOres(state.ores)[o.id] ?? 0) > 0)
  ui.invGrid.innerHTML = ''
  if (!kinds.length) {
    el('div', 'fg-empty', 'No ore yet!<br><small>Defeat enemies in the <b>Dungeon</b> to collect ore, then bring it here.</small>', ui.invGrid)
  }
  for (const o of kinds) {
    const n = have[o.id] ?? 0
    const card = el('button', `fg-ore ${n ? '' : 'out'}`, `${oreIcon(o.color)}<span class="n outline">${n}</span><span class="nm outline">${o.name}</span>`, ui.invGrid)
    card.style.setProperty('--oc', o.color)
    tap(card, () => addOre(o.id), false)
  }
  // Slots.
  const ids = Object.keys(crucible)
  ui.slots.forEach((s, i) => {
    const id = ids[i]
    s.classList.toggle('full', !!id)
    s.innerHTML = id ? `${oreIcon(ORE[id].color)}<span class="x outline">x${crucible[id]}</span>` : '<span class="plus">+</span>'
  })
  const n = total()
  ui.go.textContent = n ? 'Forge' : 'Add ore'
  ui.go.classList.toggle('ready', n > 0)
  ui.auto.disabled = !kinds.length
  ui.clear.disabled = !n
  ui.title.textContent = n ? `Forge a Gun! ${n}/${FORGE.maxOres}` : kinds.length ? `Add up to ${FORGE.maxOres} ores!` : 'Forge'
  renderOdds()
}

function renderOdds() {
  const n = total()
  if (!n) {
    ui.odds.innerHTML = ''
    return
  }
  const odds = oddsFor(crucible)
  const rows = odds.map((p, i) => ({ p, i })).filter((r) => r.p >= 0.005).sort((a, b) => b.p - a.p).slice(0, 4)
  const lo = odds.findIndex((p) => p >= 0.005)
  const hi = odds.length - 1 - [...odds].reverse().findIndex((p) => p >= 0.005)
  const pow = orePow(mainOre(crucible)) // high-tier ores multiply the gun's power
  const dmgLo = Math.round(state.damage * RARITIES[lo].mult[0] * pow)
  const dmgHi = Math.round(state.damage * RARITIES[hi].mult[1] * FORGE.flawless * pow)
  ui.odds.innerHTML =
    rows.map((r, k) => `<div class="r ${k ? '' : 'top'} outline" style="--rc:${RARITIES[r.i].color}"><span>${RARITIES[r.i].name}</span><b>${pct(r.p)}</b></div>`).join('') +
    `<div class="dmg outline"><svg viewBox="0 0 24 24"><path d="M12 1l2.6 6.3L21 5l-3.2 6L23 14l-6.5.7L17 22l-5-4.5L7 22l.5-7.3L1 14l5.2-3L3 5l6.4 2.3z" fill="#ff5a3a" stroke="#10142b" stroke-width="1.6"/></svg>${formatNum(dmgLo)} – ${formatNum(dmgHi)}</div>`
}
const pct = (p) => (p >= 0.995 ? '100%' : p >= 0.1 ? Math.round(p * 100) + '%' : (p * 100).toFixed(1) + '%')

function addOre(id) {
  if (phase !== 'select') return
  if ((available()[id] ?? 0) <= 0) {
    hubSfx.denied()
    return
  }
  if (!crucible[id] && Object.keys(crucible).length >= FORGE.slots) {
    hubSfx.denied()
    flashText('Slots full!')
    return
  }
  if (total() >= FORGE.maxOres) {
    hubSfx.denied()
    flashText(`Max ${FORGE.maxOres} ores!`)
    return
  }
  crucible[id] = (crucible[id] ?? 0) + 1
  dropChunk(id)
  renderSelect()
}

function removeOre(i) {
  if (phase !== 'select') return
  const id = Object.keys(crucible)[i]
  if (!id) return
  crucible[id]--
  if (!crucible[id]) delete crucible[id]
  const k = chunks.findLastIndex((c) => c.id === id)
  if (k >= 0) {
    const c = chunks[k]
    c.mesh.getWorldPosition(v)
    burst(v.x, v.y, v.z, { count: 10, speed: 2, up: 2, spread: 1, life: 0.4, gravity: 4, size: 0.4, color: '#c8c4d8', intensity: 0.7, sprite: 'puff' })
    c.mesh.removeFromParent()
    chunks.splice(k, 1)
  }
  sfx.oreLift()
  renderSelect()
}

function autoFill() {
  if (phase !== 'select') return
  const have = available()
  // Best ores first.
  const order = [...ORES].reverse().map((o) => o.id)
  let delay = 0
  let added = 0
  for (const id of order) {
    let n = have[id] ?? 0
    while (n-- > 0) {
      if (total() >= FORGE.maxOres) break
      if (!crucible[id] && Object.keys(crucible).length >= FORGE.slots) break
      crucible[id] = (crucible[id] ?? 0) + 1
      pending.push({ id, at: delay })
      delay += 0.12
      added++
    }
  }
  if (!added) {
    hubSfx.denied()
    return
  }
  renderSelect()
}

function clearOres() {
  if (phase !== 'select') return
  crucible = {}
  pending = []
  for (const c of chunks) {
    c.mesh.getWorldPosition(v)
    burst(v.x, v.y, v.z, { count: 6, speed: 2, up: 2, spread: 1, life: 0.4, gravity: 4, size: 0.4, color: '#c8c4d8', intensity: 0.7, sprite: 'puff' })
  }
  clearChunks()
  sfx.oreLift()
  renderSelect()
}

function dropChunk(id) {
  if (chunks.length >= 14) {
    sfx.oreDrop(Math.min(6, total()))
    return
  }
  const m = stage.oreChunk(ORE[id].color)
  const x = (Math.random() - 0.5) * 1.6
  const z = (Math.random() - 0.5) * 1.4
  const rest = 0.05 + Math.floor(chunks.length / 6) * 0.3 + Math.random() * 0.1
  m.position.set(x, 4, z)
  m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
  m.scale.setScalar(0.9 + Math.random() * 0.4)
  stage.ores.add(m)
  chunks.push({ mesh: m, id, t: 0, x, z, rest, landed: false, spin: (Math.random() - 0.5) * 8 })
}

function clearChunks() {
  for (const c of chunks) {
    c.mesh.removeFromParent()
    c.mesh.material.dispose()
  }
  chunks = []
}

// --- Forge! ----------------------------------------------------------------------------------------
function startForge() {
  if (phase !== 'select') return
  if (!total()) {
    hubSfx.denied()
    flashText(state.ores.length ? 'Add ore first!' : 'Collect ore in the Dungeon!')
    return
  }
  if (state.forged.length >= FORGE.maxGuns) {
    hubSfx.denied()
    flashText('Backpack full! Sell some guns.')
    return
  }
  hubSfx.purchase()
  // Spend the ores and save the gun now (quality improves after the hammer).
  const left = [...state.ores]
  for (const [id, n] of Object.entries(crucible)) {
    for (let i = 0; i < n; i++) left.splice(left.indexOf(id), 1)
  }
  gun = rollGun(crucible)
  state.ores = left
  countForge()
  set('forged', [...state.forged, saved(gun)])
  pending = []
  // Any chunk still in the air lands immediately.
  for (const c of chunks) c.t = 10
  tapsDone = 0
  streak = 0
  scores = []
  skipping = false
  setPhase('melt')
  shot('melt')
  sfx.ignite()
  sfx.bubble(B.melt)
  stage.fill.visible = true
  stage.fill.position.y = -0.8
}

function updateSaved() {
  set('forged', state.forged.map((g) => (g.id === gun.id ? saved(gun) : g)))
}

function skip() {
  if (!['melt', 'pour', 'carry', 'hammer', 'shape', 'quench', 'roulette'].includes(phase) || skipping) return
  if (!spend(FORGE.skipCost)) {
    hubSfx.denied()
    flashText(`Need ${FORGE.skipCost - Math.floor(state.cash)} more Cash`)
    return
  }
  skipping = true
  if (phase !== 'quench' && phase !== 'roulette') {
    while (scores.length < H.taps) scores.push(H.scores.great)
    finishQuality()
  }
  // Snap the set to the end of the cinematic.
  stage.fill.visible = false
  stage.stream.visible = false
  stage.mouldFill.visible = false
  stage.ingot.visible = false
  stage.tip.rotation.x = 0
  clearChunks()
  if (!hot) makeHot()
  cool(1)
  startRoulette()
}

function finishQuality() {
  const q = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length)
  const flawless = scores.length >= H.taps && scores.every((s) => s === H.scores.perfect)
  finish(gun, q, flawless)
  gun.flawless = flawless
  updateSaved()
}

// --- The hot gun on the set --------------------------------------------------------------------------
const box = new Box3()
function makeHot() {
  removeHot()
  hotMesh = forgedMesh(gun, 1)
  box.setFromObject(hotMesh)
  const len = box.max.x - box.min.x
  const k = 2.4 / Math.max(0.3, len)
  hotMesh.scale.setScalar(k)
  hotMesh.position.set(-((box.min.x + box.max.x) / 2) * k, -((box.min.y + box.max.y) / 2) * k, 0)
  hotMesh.material = hotMesh.material.clone()
  hotMesh.material.emissive = new Color('#ff5a00')
  hotMesh.material.emissiveIntensity = 2.2
  hotMesh.material.color = new Color('#ffb070')
  const g = hotMesh.getObjectByName('glow')
  if (g) g.visible = false
  hot = new Group()
  hot.add(hotMesh)
  stage.root.add(hot)
}
function removeHot() {
  if (!hot) return
  hot.removeFromParent()
  hotMesh.geometry.dispose()
  hotMesh.material.dispose()
  hot = null
  hotMesh = null
}
// k: 0 = glowing hot, 1 = cooled to its real colours.
function cool(k) {
  if (!hotMesh) return
  hotMesh.material.emissiveIntensity = 2.2 * (1 - k) * (1 - k)
  hotMesh.material.color.set('#ffb070').lerp(new Color('#ffffff'), k)
  const g = hotMesh.getObjectByName('glow')
  if (g) g.visible = k > 0.6
}

// --- Hammer mini-game ----------------------------------------------------------------------------------
const ringTime = () => H.ringTime * Math.pow(H.speedUp, tapsDone)
function ringScale(k) {
  return 2.4 - (1.4 * k) / 0.75 // 2.4 -> 1.0 at k = 0.75 -> 0.53 at k = 1
}
function strike(late = false) {
  if (phase !== 'hammer' || strikeT < 0.12) return
  const k = ringT / ringTime()
  const s = ringScale(k)
  const off = Math.abs(s - 1)
  const grade = late ? 'late' : off < H.perfect ? 'perfect' : off < H.great ? 'great' : 'ok'
  scores.push(H.scores[grade])
  streak = grade === 'perfect' ? streak + 1 : 0
  tapsDone++
  ringT = 0
  misses = 0
  strikeT = 0
  sfx.hammer(grade, streak - 1)
  // Spark shower + squash.
  const A = SPOT.anvil
  const w = stage.world(A.x, A.y + 0.2, A.z)
  const big = { perfect: 1, great: 0.75, ok: 0.5, late: 0.35 }[grade]
  burst(w.x, w.y, w.z, { count: Math.round(60 * big), speed: 9 * big + 3, up: 4, spread: 0.85, life: 0.8, gravity: 14, drag: 1, size: 0.22, color: ['#ffd86a', '#ff9a2a', '#ffffff'], intensity: 3.5 })
  burst(w.x, w.y, w.z, { count: 8, speed: 2, up: 1.5, spread: 1, life: 0.6, gravity: -1, size: 1.1, color: '#ffffff', intensity: 0.5, sprite: 'puff' })
  if (grade === 'perfect') burst(w.x, w.y + 0.3, w.z, { count: 30, speed: 6, up: 2, spread: 1, life: 0.7, gravity: 2, size: 0.35, color: ['#fff6a0', '#ffd21f'], intensity: 3.2 })
  shake = 0.08 + 0.22 * big
  stage.light.intensity = 90 * big
  flash(grade === 'perfect' ? '#fff3b0' : null, grade === 'perfect' ? 0.5 : 0)
  // Grade pop.
  const label = { perfect: streak > 1 ? `PERFECT x${streak}!` : 'PERFECT!', great: 'GREAT!', ok: 'OK', late: 'TOO LATE' }[grade]
  ui.grade.textContent = label
  ui.grade.className = `grade outline ${grade}`
  void ui.grade.offsetWidth
  ui.grade.classList.add('pop')
  ui.pips.children[tapsDone - 1]?.classList.add(grade)
  // Shape the blank.
  const i = tapsDone
  stage.ingot.scale.set(1 + 0.22 * i, Math.max(0.45, 1 - 0.12 * i) * 0.6, 1 + 0.05 * i)
  if (tapsDone >= H.taps) {
    finishQuality()
    setPhase('shape')
  }
}

// --- Reveal -------------------------------------------------------------------------------------------------
function startRoulette() {
  setPhase('roulette')
  shot('reveal')
  if (hot) {
    hot.position.set(SPOT.reveal.x, SPOT.reveal.y, SPOT.reveal.z)
    hot.rotation.set(0, 0, 0)
  }
  // The rarities this crucible could have rolled, cycled slot-machine style.
  const odds = oddsFor(countOres(Object.entries(crucible).flatMap(([id, n]) => Array(n).fill(id))))
  const possible = odds.map((p, i) => (p > 0 ? i : -1)).filter((i) => i >= 0)
  rouletteSeq = possible.length > 1 ? possible : []
  rouletteIdx = 0
  rouletteNext = 0
  stage.ring.visible = true
  stage.beam.visible = true
  stage.ringMat.uniforms.uC.value.set('#ffffff')
  stage.beamMat.uniforms.uC.value.set('#ffffff')
  ui.rarity.className = 'fg-rarity outline show'
  ui.rarity.textContent = ''
  if (rouletteSeq.length) sfx.riser(B.roulette)
}

function doReveal() {
  setPhase('reveal')
  const R = RARITIES[gun.r]
  const tier = gun.r
  ui.rarity.textContent = R.name
  ui.rarity.style.setProperty('--rc', R.color)
  ui.rarity.className = `fg-rarity outline show land t${tier}`
  stage.ringMat.uniforms.uC.value.set(R.color)
  stage.beamMat.uniforms.uC.value.set(R.color)
  stage.light.color.set(R.color)
  stage.light.intensity = 60 + tier * 15
  sfx.reveal(tier)
  shake = 0.1 + tier * 0.05
  flash(R.glow, 0.45 + tier * 0.07)
  confetti(tier)
  revealFx = 0
  // The panel.
  const cur = gunMultiplier(state.equipped)
  const ratio = gun.m / cur
  const best = state.forged.every((g) => g.id === gun.id || g.m <= gun.m) && gun.m > cur
  const stars = '★'.repeat(gun.q) + '<i>' + '★'.repeat(5 - gun.q) + '</i>'
  const cmp = ratio > 1.005 ? `<span class="up">▲ ${ratio.toFixed(1)}x your current gun</span>` : ratio < 0.995 ? `<span class="down">▼ weaker than your current gun</span>` : '<span>Same as your current gun</span>'
  ui.reveal.innerHTML = `
    ${best ? '<div class="badge outline">NEW BEST!</div>' : ''}
    <div class="nm outline">${gun.n}</div>
    <div class="ty outline">${TYPES[gun.t].name} · <span class="st">${stars}</span>${gun.flawless ? ' <b class="fl">FLAWLESS</b>' : ''}</div>
    <div class="stats">
      <div class="stat"><small>DAMAGE</small><b class="outline">${formatNum(Math.round(state.damage * gun.m))}</b><small>per shot</small></div>
      <div class="stat"><small>POWER</small><b class="outline">${fmtMult(gun.m)}</b><small>${TYPES[gun.t].tag}</small></div>
    </div>
    <div class="cmp outline">${cmp}</div>
    <div class="acts"><button class="fg-btn go ready outline eq">Equip</button><button class="fg-btn auto outline col">Collect</button></div>`
  ui.reveal.style.setProperty('--rc', R.color)
  ui.reveal.className = 'fg-reveal show'
  tap(ui.reveal.querySelector('.eq'), () => collect(true), false)
  tap(ui.reveal.querySelector('.col'), () => collect(false), false)
}

function confetti(tier) {
  const R = SPOT.reveal
  const w = stage.world(R.x, R.y, R.z)
  const col = [RARITIES[tier].color, RARITIES[tier].glow, '#ffffff', tier >= 4 ? '#ffd21f' : RARITIES[tier].color]
  burst(w.x, w.y, w.z, { count: 50 + tier * 35, speed: 7 + tier, up: 4, spread: 1, life: 1.4, gravity: 6, drag: 1.2, size: 0.3, color: col, intensity: 3 })
  burst(w.x, 0.3, w.z, { count: 30 + tier * 10, speed: 6, dir: [0, 0.1, 0], spread: 0.15, life: 0.9, gravity: 0, drag: 2, size: 0.4, color: col, intensity: 2.5 })
  if (tier >= 2) burst(w.x, w.y, w.z, { count: 20 + tier * 10, speed: 3, up: 6, spread: 1, life: 2.2, gravity: 3, size: 0.6, color: col, intensity: 2.4, sprite: 'sparkle' })
}

function collect(andEquip) {
  if (phase !== 'reveal') return
  const g = gun
  const tier = g.r
  close()
  if (andEquip) equipGun(g.id)
  else {
    toast('New gun in your Backpack!', 'good')
  }
  if (tier >= 3) toast(`You forged ${/^[AEIOU]/.test(RARITIES[tier].name) ? 'an' : 'a'} ${RARITIES[tier].name.toUpperCase()} ${g.n}!`, 'good', 3.2)
}

function equipGun(id) {
  if (state.equipped !== id) set('equipped', id)
  opts.onEquip?.(id)
  sfx.equip()
  const g = state.forged.find((f) => f.id === id)
  if (g) toast(`Equipped ${g.n}! (${fmtMult(g.m)} damage)`, 'good')
}

// --- FX helpers ---------------------------------------------------------------------------------------------
let flashTimer = 0
function flash(color, a) {
  if (!color || !a) return
  ui.flash.style.background = color
  ui.flash.style.transition = 'none'
  ui.flash.style.opacity = String(a)
  void ui.flash.offsetWidth
  ui.flash.style.transition = 'opacity 0.5s ease-out'
  ui.flash.style.opacity = '0'
}
function flashText(text) {
  ui.sub.textContent = text
  ui.sub.classList.remove('pop')
  void ui.sub.offsetWidth
  ui.sub.classList.add('pop')
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => (ui.sub.textContent = ''), 1800)
}

// --- Camera shots (local to the set) ----------------------------------------------------------------
function shot(name) {
  const wide = window.innerWidth / window.innerHeight > 1.15
  const ox = wide ? 1.0 : 0 // the ore panel covers the right side on wide screens
  const A = SPOT.anvil
  const Bq = SPOT.barrel
  const R = SPOT.reveal
  const shots = {
    select: [[ox, 9.6, 2.8], [ox, 3.9, 0.6]],
    melt: [[0, 8.4, 2.4], [0, 4.0, 0.6]],
    pour: [[6.2, 5.2, 9.6], [0, 3.0, 1.7]],
    hammer: [[A.x - 0.6, 6.6, A.z + (wide ? 5.6 : 7.2)], [A.x, wide ? 1.6 : 1.1, A.z]],
    quench: [[Bq.x + 2.3, 5.0, Bq.z + 5.2], [Bq.x, 2.2, Bq.z]],
    reveal: [[R.x, 3.6, R.z + (wide ? 6.4 : 9.6)], [R.x, wide ? 2.6 : 1.4, R.z]],
  }
  const [p, l] = shots[name]
  wantPos.set(S.x + p[0], p[1], S.z + p[2])
  wantLook.set(S.x + l[0], l[1], S.z + l[2])
}

const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)
const clamp01 = (k) => Math.max(0, Math.min(1, k))
function bounce(k) {
  const n = 7.5625
  const d = 2.75
  if (k < 1 / d) return n * k * k
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375
  return n * (k -= 2.625 / d) * k + 0.984375
}

function resetSet() {
  stage.tip.rotation.x = 0
  stage.fill.visible = false
  stage.stream.visible = false
  stage.mouldFill.visible = false
  stage.ingot.visible = false
  stage.ring.visible = false
  stage.beam.visible = false
  stage.hammer.rotation.z = -0.9
  stage.light.color.set('#ff7a1a')
  ui.rarity.className = 'fg-rarity outline'
  ui.reveal.className = 'fg-reveal'
  ui.tap.style.transform = ''
  removeHot()
}

function lightAt(x, y, z, intensity, dt) {
  stage.light.position.set(x, y, z)
  stage.light.intensity += (intensity * (0.85 + Math.random() * 0.3) - stage.light.intensity) * Math.min(1, dt * 10)
}

// --- Per frame (after the hub camera) --------------------------------------------------------------------
export function updateForge(dt, t, cam) {
  camera = cam
  if (phase === 'closed') return
  pt += dt
  const A = SPOT.anvil
  const Bq = SPOT.barrel
  const R = SPOT.reveal

  // Ore chunks falling into the crucible.
  for (let i = pending.length - 1; i >= 0; i--) {
    pending[i].at -= dt
    if (pending[i].at <= 0) {
      dropChunk(pending[i].id)
      pending.splice(i, 1)
    }
  }
  for (const c of chunks) {
    if (c.landed) continue
    c.t += dt
    const k = clamp01(c.t / B.drop)
    c.mesh.position.y = c.rest + (4 - c.rest) * (1 - bounce(k))
    c.mesh.rotation.x += c.spin * dt
    c.mesh.rotation.z += c.spin * 0.7 * dt
    if (k >= 1) {
      c.landed = true
      if (phase === 'select') {
        sfx.oreDrop(Math.min(6, chunks.indexOf(c)))
        c.mesh.getWorldPosition(v)
        burst(v.x, v.y, v.z, { count: 12, speed: 3, up: 2, spread: 1, life: 0.5, gravity: 6, size: 0.35, color: ['#d8d2ec', ORE[c.id].glow], intensity: 1.2, sprite: 'puff' })
        burst(v.x, v.y, v.z, { count: 8, speed: 4, up: 3, spread: 1, life: 0.5, gravity: 10, size: 0.14, color: ORE[c.id].glow, intensity: 2.5 })
        shake = Math.max(shake, 0.03)
      }
    }
  }

  if (phase === 'select') {
    shot('select')
    lightAt(S.x, 6.8, S.z + 1.8, 22, dt)
  } else if (phase === 'melt') {
    const k = clamp01(pt / B.melt)
    stage.fill.position.y = -0.8 + 1.25 * ease(k)
    for (const c of chunks) {
      c.mesh.material.emissiveIntensity = 3 * k
      c.mesh.scale.setScalar(Math.max(0.01, 1.1 * (1 - ease(clamp01((k - 0.2) / 0.8)))))
    }
    if (Math.random() < dt * 14) {
      stage.fill.getWorldPosition(v)
      burst(v.x + (Math.random() - 0.5) * 1.8, v.y + 0.05, v.z + (Math.random() - 0.5) * 1.6, { count: 6, speed: 2.5, up: 3, spread: 0.6, life: 0.6, gravity: 8, size: 0.2, color: ['#ffd86a', '#ff8a1a'], intensity: 3 })
    }
    shake = Math.max(shake, 0.02 + 0.04 * k)
    lightAt(S.x, 6.5, S.z + 1, 30 + 50 * k, dt)
    if (pt >= B.melt) {
      clearChunks()
      setPhase('pour')
      shot('pour')
      setTimeout(() => phase === 'pour' && sfx.pour(B.pour - 0.5), 350)
    }
  } else if (phase === 'pour') {
    const k = clamp01(pt / B.pour)
    const up = clamp01(k / 0.3)
    const down = clamp01((k - 0.8) / 0.2)
    stage.tip.rotation.x = 1.05 * ease(up) * (1 - ease(down))
    const pouring = stage.tip.rotation.x > 0.7
    stage.stream.visible = pouring
    stage.fill.position.y = 0.45 - 1.2 * clamp01((k - 0.25) / 0.55)
    if (k > 0.75) stage.fill.visible = false
    const P = SPOT.pivot
    const M = SPOT.mould
    const top = P.y - 0.05
    const bottom = M.y - 0.3
    stage.stream.scale.set(pouring ? 0.8 + Math.sin(t * 30) * 0.2 : 1, top - bottom, pouring ? 0.8 + Math.cos(t * 27) * 0.2 : 1)
    stage.stream.position.set(P.x, (top + bottom) / 2, P.z + 0.15)
    const fillK = clamp01((k - 0.3) / 0.5)
    stage.mouldFill.visible = fillK > 0
    stage.mouldFill.position.y = 0.45 + 0.2 * fillK
    stage.mouldFill.scale.set(Math.max(0.01, fillK), 1, Math.max(0.01, fillK))
    if (pouring && Math.random() < dt * 20) {
      const w = stage.world(M.x, M.y - 0.2, P.z + 0.15)
      burst(w.x, w.y, w.z, { count: 8, speed: 4, up: 3, spread: 0.7, life: 0.5, gravity: 12, size: 0.16, color: ['#ffd86a', '#ff8a1a', '#ffffff'], intensity: 3.2 })
    }
    if (pouring) shake = Math.max(shake, 0.025)
    lightAt(S.x, 2.6, S.z + 3.4, 30 + (pouring ? 40 : 0), dt)
    if (pt >= B.pour) {
      setPhase('carry')
      shot('hammer')
      stage.ingot.visible = true
      stage.ingot.scale.set(1, 1, 1)
      stage.ingot.rotation.set(0, 0, 0)
      ui.pips.innerHTML = '<i></i>'.repeat(H.taps)
    }
  } else if (phase === 'carry') {
    const k = clamp01(pt / B.carry)
    const e = ease(k)
    const M = SPOT.mould
    stage.mouldFill.visible = k < 0.15
    stage.ingot.position.set(M.x + (A.x - M.x) * e, M.y + (A.y + 0.12 - M.y) * e + Math.sin(k * Math.PI) * 2.2, M.z + (A.z - M.z) * e)
    stage.ingot.rotation.y = e * Math.PI * 2
    stage.hammer.rotation.z = -0.9
    lightAt(S.x + A.x, 3.4, S.z + A.z + 1.4, 40, dt)
    if (pt >= B.carry) {
      stage.ingot.position.set(A.x, A.y + 0.12, A.z)
      setPhase('hammer')
      ringT = 0
      strikeT = 9
      burst(stage.world(A.x, A.y, A.z).x, A.y + 0.2, S.z + A.z, { count: 20, speed: 4, up: 2, spread: 1, life: 0.5, gravity: 10, size: 0.18, color: ['#ffd86a', '#ff8a1a'], intensity: 3 })
    }
  } else if (phase === 'hammer' || phase === 'shape') {
    strikeT += dt
    // Hammer: slam in 0.06 s, hold, lift during the next ring.
    const lift = phase === 'hammer' ? Math.min(1, ringT / ringTime() / 0.75) : 0.4
    const slam = strikeT < 0.06 ? 1 - strikeT / 0.06 : 0
    const back = strikeT < 0.06 ? 0 : Math.min(1, (strikeT - 0.06) / 0.3)
    const raised = -0.15 - 0.85 * lift
    stage.hammer.rotation.z = strikeT < 0.36 ? (strikeT < 0.06 ? -0.9 * slam : raised * back) : raised
    // Ingot squash recovery.
    stage.ingot.position.y = A.y + 0.12
    lightAt(S.x + A.x, 3.4, S.z + A.z + 1.4, 40, dt)
    if (phase === 'hammer') {
      ringT += dt
      const k = ringT / ringTime()
      const s = ringScale(k)
      ui.ring.style.transform = `translate(-50%, -50%) scale(${Math.max(0.5, s).toFixed(3)})`
      const near = Math.abs(s - 1) < H.great
      ui.ring.classList.toggle('near', near)
      ui.core.classList.toggle('near', near)
      if (k >= 1) {
        if (misses < 2) {
          misses++
          ringT = 0
          sfx.ringTick(0)
          ui.core.classList.remove('nudge')
          void ui.core.offsetWidth
          ui.core.classList.add('nudge')
        } else strike(true)
      }
    } else if (pt > 0.25 && !hot) {
      // The blank becomes the gun.
      stage.ingot.visible = false
      makeHot()
      hot.position.set(A.x, A.y + 0.25, A.z)
      hot.rotation.set(-Math.PI / 2, 0, 0)
      sfx.shaped()
      const w = stage.world(A.x, A.y + 0.3, A.z)
      burst(w.x, w.y, w.z, { count: 70, speed: 10, dir: [0, 0.2, 0], spread: 0.9, life: 0.9, gravity: 10, size: 0.25, color: ['#ffd86a', '#ffffff', '#ff9a2a'], intensity: 3.6 })
      burst(w.x, w.y, w.z, { count: 14, speed: 2.5, up: 2, spread: 1, life: 1.0, gravity: -1, size: 1.4, color: '#ffffff', intensity: 0.6, sprite: 'puff' })
      shake = 0.3
      flash('#ffe6b0', 0.55)
    } else if (hot) {
      const k = clamp01((pt - 0.25) / 0.3)
      hot.scale.setScalar(0.6 + 0.4 * (1 - Math.pow(1 - k, 3)) + Math.sin(k * Math.PI) * 0.15)
      if (pt > 1.1) {
        setPhase('quench')
        shot('quench')
      }
    }
  } else if (phase === 'quench') {
    const k = pt / B.quench
    const W = Bq.y // water surface
    // Fly over (0..0.3), plunge (0.3..0.45), under (..0.7), rise cooled (..1).
    if (k < 0.3) {
      const e = ease(k / 0.3)
      hot.position.set(A.x + (Bq.x - A.x) * e, A.y + 0.25 + (W + 2.2 - A.y - 0.25) * e + Math.sin(e * Math.PI) * 1.5, A.z + (Bq.z - A.z) * e)
      hot.rotation.set(-Math.PI / 2 + (Math.PI / 2) * e, 0, -0.5 * e)
      hot.scale.setScalar(1 - 0.2 * e)
    } else if (k < 0.45) {
      const e = ease((k - 0.3) / 0.15)
      hot.position.set(Bq.x, W + 2.2 - 3.4 * e, Bq.z)
      if (!hot.userData.splashed && e > 0.6) {
        hot.userData.splashed = true
        sfx.quench()
        const w = stage.world(Bq.x, W, Bq.z)
        burst(w.x, w.y, w.z, { count: 40, speed: 5, up: 5, spread: 0.5, life: 0.8, gravity: 12, size: 0.25, color: ['#bff3ff', '#ffffff', '#5fd2ff'], intensity: 1.6 })
        shake = 0.2
      }
    } else if (k < 0.7) {
      cool(clamp01((k - 0.45) / 0.25) * 0.9)
    } else {
      const e = ease(clamp01((k - 0.7) / 0.3))
      hot.position.set(Bq.x, W - 1.2 + 2.6 * e, Bq.z)
      hot.rotation.y = e * Math.PI * 0.6
      cool(0.9 + 0.1 * e)
    }
    if (k > 0.35 && k < 0.95 && Math.random() < dt * 18) {
      const w = stage.world(Bq.x + (Math.random() - 0.5) * 1.4, W + 0.1, Bq.z + (Math.random() - 0.5) * 1.4)
      burst(w.x, w.y, w.z, { count: 4, speed: 1.4, up: 3, dir: [0, 1, 0], spread: 0.5, life: 1.6, gravity: -2, drag: 0.8, size: 1.3, color: '#f0f6ff', intensity: 0.8, sprite: 'puff' })
    }
    lightAt(S.x + Bq.x, 3.6, S.z + Bq.z + 1.4, k < 0.45 ? 40 : 15, dt)
    if (pt >= B.quench) startRoulette()
  } else if (phase === 'roulette') {
    spinGun(dt, t)
    lightAt(S.x + R.x, 4.2, S.z + R.z + 2.2, 30, dt)
    if (rouletteSeq.length) {
      rouletteNext -= dt
      const k = clamp01(pt / B.roulette)
      if (rouletteNext <= 0) {
        rouletteIdx++
        const i = rouletteSeq[rouletteIdx % rouletteSeq.length]
        ui.rarity.textContent = RARITIES[i].name
        ui.rarity.style.setProperty('--rc', RARITIES[i].color)
        ui.rarity.classList.remove('tick')
        void ui.rarity.offsetWidth
        ui.rarity.classList.add('tick')
        stage.ringMat.uniforms.uC.value.set(RARITIES[i].color)
        sfx.rouletteTick(k, i)
        rouletteNext = 0.05 + 0.25 * k * k
      }
      if (pt >= B.roulette) doReveal()
    } else if (pt >= 0.5) doReveal()
  } else if (phase === 'reveal') {
    spinGun(dt, t)
    lightAt(S.x + R.x, 4.2, S.z + R.z + 2.2, 50 + gun.r * 15, dt)
    revealFx -= dt
    if (revealFx <= 0) {
      revealFx = Math.max(0.12, 0.6 - gun.r * 0.07)
      const w = stage.world(R.x + (Math.random() - 0.5) * 2.4, R.y + (Math.random() - 0.5) * 1.6, R.z + (Math.random() - 0.5) * 1.2)
      burst(w.x, w.y, w.z, { count: 3 + gun.r * 2, speed: 1, up: 1, spread: 1, life: 1.2, gravity: -0.5, size: 0.35, color: [RARITIES[gun.r].glow, '#ffffff'], intensity: 2.6, sprite: 'sparkle' })
    }
  }

  // Camera: glide to the shot, plus shake.
  const f = 1 - Math.exp(-dt * (phase === 'select' ? 6 : 3.2))
  camPos.lerp(wantPos, f)
  camLook.lerp(wantLook, f)
  shake *= Math.exp(-dt * 7)
  cam.position.copy(camPos)
  if (shake > 0.002) cam.position.add(v2.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake))
  cam.lookAt(camLook)
  if (cam.fov !== 55) {
    cam.fov = 55
    cam.updateProjectionMatrix()
  }
  // Keep the tap target over the blank (after the camera is placed for this frame).
  if (phase === 'hammer' || phase === 'shape') {
    cam.updateMatrixWorld()
    v.set(S.x + A.x, A.y + 0.2, S.z + A.z).project(cam)
    ui.tap.style.left = `${((v.x * 0.5 + 0.5) * 100).toFixed(2)}%`
    ui.tap.style.top = `${((-v.y * 0.5 + 0.5) * 100).toFixed(2)}%`
  }
}

function spinGun(dt, t) {
  if (!hot) return
  const R = SPOT.reveal
  hot.position.set(R.x, R.y + Math.sin(t * 1.8) * 0.12, R.z)
  hot.rotation.x = 0
  hot.rotation.z = Math.sin(t * 1.1) * 0.08
  hot.rotation.y += dt * (phase === 'roulette' ? 4 : 0.9)
  hot.scale.setScalar(1)
  cool(1)
}
