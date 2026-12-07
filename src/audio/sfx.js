import { A, now, voice } from './core.js'
import { AUDIO } from '../config.js'
import { bubbles, burst, crinkle, modal, pick, rnd, tone, vary } from './synth.js'

// One-shot sound effects, all synthesised from physical recipes (see synth.js):
// struck metal is a sum of inharmonic decaying modes, plastic is a short resonant
// noise knock, cloth and steam are filtered noise. Each call randomises pitch and
// timing a little so repeats never sound machine-gunned. World sounds take an
// (x, z) and are panned/attenuated from the camera (the listener).

const listener = { x: 0, z: 0, rx: 1, rz: 0 }
// Called once per frame by ambience.update with the camera.
export function setListener(x, z, rightX, rightZ) {
  listener.x = x
  listener.z = z
  listener.rx = rightX
  listener.rz = rightZ
}
// { gain, pan } for a source at (x, z); gain 0 = out of range.
export function spatial(x, z, half = AUDIO.falloff.half, range = AUDIO.falloff.range) {
  const dx = x - listener.x
  const dz = z - listener.z
  const d = Math.hypot(dx, dz)
  if (d > range) return { gain: 0, pan: 0, d }
  const gain = 1 / (1 + (d / half) ** 2)
  const pan = d > 0.5 ? ((dx * listener.rx + dz * listener.rz) / d) * Math.min(1, d / 4) * 0.85 : 0
  return { gain, pan, d }
}

// --- UI ---------------------------------------------------------------------------------
export function uiClick() {
  if (!voice(0.1, 2)) return
  const t = now()
  tone({ t, f: vary(880, 0.03), f2: 560, glide: 0.05, a: 0.002, d: 0.06, gain: 0.12, bus: A.ui })
  burst({ t, f: 5200, q: 1.2, a: 0.0005, d: 0.012, gain: 0.08, bus: A.ui })
}

export function promptPop() {
  if (!voice(0.15, 2)) return
  const t = now()
  tone({ t, f: 520, f2: 940, glide: 0.07, a: 0.004, d: 0.1, gain: 0.08, bus: A.ui })
  tone({ t: t + 0.05, type: 'triangle', f: 1320, a: 0.002, d: 0.12, gain: 0.04, bus: A.ui })
}

export function toastPop() {
  if (!voice(0.3, 2)) return
  const t = now()
  bubbles({ t, n: 3, dur: 0.06, f0: 700, f1: 1400, gain: 0.06, bus: A.ui })
  tone({ t: t + 0.02, type: 'triangle', f: 988, a: 0.003, d: 0.18, gain: 0.05, bus: A.ui })
}

export function denied() {
  if (!voice(0.4, 2)) return
  const t = now()
  for (const [dt, f] of [[0, 196], [0.13, 156]]) {
    tone({ t: t + dt, type: 'square', f, f2: f * 0.94, a: 0.004, d: 0.12, gain: 0.07, lp: 900, bus: A.ui })
  }
}

// Cash register: two bright bell strikes over a coin shuffle.
export function purchase() {
  if (!voice(0.9, 2)) return
  const t = now()
  modal({ t, f: 1568, modes: [[1, 0.5, 0.5], [2.76, 0.2, 0.3], [5.4, 0.08, 0.15]], beat: 5, gain: 0.16, bus: A.ui, verb: 0.3 })
  modal({ t: t + 0.09, f: 2093, modes: [[1, 0.5, 0.6], [2.76, 0.2, 0.35], [5.4, 0.08, 0.15]], beat: 5, gain: 0.16, bus: A.ui, verb: 0.3 })
  crinkle({ t, n: 8, dur: 0.15, gain: 0.06, f0: 3000, f1: 8000, bus: A.ui })
}

// Coins: tiny metal discs; n chimes rising in pitch.
export function coin(n = 1) {
  if (!voice(0.4, 1.5)) return
  const t = now()
  for (let i = 0; i < Math.min(n, 3); i++) {
    modal({ t: t + i * 0.055, f: vary(2600 * (1 + i * 0.12), 0.02), modes: [[1, 0.45, 0.22], [2.76, 0.22, 0.12], [5.4, 0.1, 0.06]], beat: 7, gain: 0.07, bus: A.ui, verb: 0.15 })
  }
}

// Level up: a bright major arpeggio with a shimmer and a rising whoosh.
export function levelUp() {
  if (!voice(1.6, 3)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 400, f2: 3000, q: 0.8, a: 0.25, d: 0.4, gain: 0.12, bus: A.ui, verb: 0.4 })
  ;[523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
    tone({ t: t + 0.08 * i, type: 'triangle', f, a: 0.004, d: 0.5, gain: 0.08, bus: A.ui, verb: 0.35 })
    tone({ t: t + 0.08 * i, type: 'sine', f: f * 2, a: 0.004, d: 0.3, gain: 0.03, bus: A.ui })
  })
  for (let i = 0; i < 10; i++) modal({ t: t + 0.35 + i * 0.045, f: rnd(3000, 6000), modes: [[1, 0.3, 0.12]], gain: 0.04, bus: A.ui, verb: 0.4, pan: rnd(-0.6, 0.6) })
}

export function claim() {
  levelUp()
  coin(3)
}

// --- Combat -----------------------------------------------------------------------------
// A toy blaster shot: punchy low thump, a bright crack, a mechanical click and a
// short room tail (the courtyard walls answer through the reverb send).
export function gunshot(kind = 'starter') {
  if (!voice(0.35, 1)) return
  const t = now()
  const heavy = kind === 'magma' || kind === 'radish'
  const p = vary(1, 0.06)
  tone({ t, f: (heavy ? 140 : 190) * p, f2: 55, glide: 0.09, a: 0.001, d: 0.11, gain: heavy ? 0.4 : 0.3 })
  burst({ t, f: 2600 * p, q: 0.7, a: 0.0006, d: heavy ? 0.09 : 0.05, gain: 0.32 })
  burst({ t, noise: 'pink', type: 'lowpass', f: 1600, f2: 400, a: 0.002, d: 0.22, gain: 0.09, verb: 0.55 })
  modal({ t: t + 0.012, f: vary(3400, 0.05), modes: [[1, 0.25, 0.02], [2.7, 0.12, 0.015]], gain: 0.1, strike: 0.05 })
  if (kind === 'ice') burst({ t, f: 6000, q: 2, a: 0.001, d: 0.1, gain: 0.05 })
}

// Another player's shot: quieter, from where they stand, and only while voices are spare.
export function remoteGunshot(x, z) {
  const s = spatial(x, z, 8, 40)
  if (!s.gain || !voice(0.15, 0.5)) return
  const t = now()
  tone({ t, f: vary(180, 0.08), f2: 60, glide: 0.08, a: 0.001, d: 0.09, gain: 0.14 * s.gain, pan: s.pan })
  burst({ t, f: vary(2400, 0.08), q: 0.7, a: 0.0006, d: 0.045, gain: 0.14 * s.gain, pan: s.pan })
}

// Bullet smacks a dummy: plastic/straw knock + a tiny reward ding scaled by lane power.
export function hit(x, z, power = 1) {
  if (!voice(0.3, 1)) return
  const s = spatial(x, z, 14, 60)
  if (!s.gain) return
  const t = now()
  burst({ t, f: vary(900, 0.12), q: 1.6, a: 0.0008, d: 0.05, gain: 0.3 * s.gain, pan: s.pan })
  tone({ t, f: vary(260, 0.08), f2: 150, a: 0.001, d: 0.07, gain: 0.16 * s.gain, pan: s.pan })
  const f = 1500 * Math.pow(1.06, Math.min(12, Math.log2(power + 1) * 2))
  modal({ t: t + 0.02, f: vary(f, 0.01), modes: [[1, 0.3, 0.12], [2.4, 0.1, 0.06]], gain: 0.06 * s.gain, pan: s.pan })
}

// --- Dungeon ----------------------------------------------------------------------------
// Bullet into an enemy: a dull body thump with a crunchy top.
export function enemyHit(x, z) {
  if (!voice(0.25, 1)) return
  const s = spatial(x, z, 16, 80)
  if (!s.gain) return
  const t = now()
  tone({ t, f: vary(170, 0.1), f2: 80, glide: 0.08, a: 0.001, d: 0.1, gain: 0.3 * s.gain, pan: s.pan })
  burst({ t, noise: 'pink', type: 'lowpass', f: 1800, f2: 500, a: 0.001, d: 0.07, gain: 0.22 * s.gain, pan: s.pan })
  burst({ t, f: vary(3200, 0.1), q: 1.4, a: 0.0005, d: 0.03, gain: 0.08 * s.gain, pan: s.pan })
}

// Enemy defeated: a soft falling groan and a puff of air.
export function enemyDie(x, z) {
  if (!voice(0.9, 2)) return
  const s = spatial(x, z, 18, 90)
  const t = now()
  const g = Math.max(0.35, s.gain)
  tone({ t, type: 'sawtooth', f: vary(240, 0.05), f2: 70, glide: 0.5, a: 0.02, d: 0.55, gain: 0.07 * g, lp: 900, pan: s.pan })
  burst({ t: t + 0.25, noise: 'pink', type: 'lowpass', f: 900, f2: 200, a: 0.02, d: 0.45, gain: 0.22 * g, verb: 0.4, pan: s.pan })
}

// An enemy winds up a swing: a short air whoosh.
export function enemySwing(x, z) {
  if (!voice(0.4, 1)) return
  const s = spatial(x, z, 10, 40)
  if (!s.gain) return
  burst({ t: now(), noise: 'pink', type: 'bandpass', f: 500, f2: 1400, q: 1.5, a: 0.06, d: 0.16, gain: 0.16 * s.gain, pan: s.pan })
}

// The player takes a hit.
export function hurt() {
  if (!voice(0.4, 1)) return
  const t = now()
  tone({ t, f: 120, f2: 55, glide: 0.12, a: 0.001, d: 0.18, gain: 0.35 })
  burst({ t, noise: 'pink', type: 'lowpass', f: 1200, f2: 300, a: 0.001, d: 0.12, gain: 0.25 })
}

// Reload: magazine out, magazine in, slide rack.
export function reload(seconds = 1.4) {
  if (!voice(0.6, 1)) return
  const t = now()
  for (const [dt, f] of [[0.05, 1400], [seconds * 0.72, 1100], [seconds * 0.9, 1800]]) {
    modal({ t: t + dt, f: vary(f, 0.04), modes: [[1, 0.35, 0.03], [2.4, 0.2, 0.02]], gain: 0.16, strike: 0.2 })
    burst({ t: t + dt, f: 4000, q: 1, a: 0.0005, d: 0.02, gain: 0.06 })
  }
}

// An empty gun clicks.
export function dryFire() {
  if (!voice(0.2, 1)) return
  modal({ t: now(), f: vary(2400, 0.04), modes: [[1, 0.3, 0.02]], gain: 0.1, strike: 0.2 })
}

// Stage cleared: a short brassy fanfare over the level-up shimmer.
export function stageClear() {
  if (!voice(2, 3)) return
  const t = now()
  ;[392, 523.25, 659.25, 783.99].forEach((f, i) => {
    tone({ t: t + i * 0.11, type: 'sawtooth', f, a: 0.01, d: i === 3 ? 0.8 : 0.18, gain: 0.05, lp: 2600, bus: A.ui, verb: 0.35 })
    tone({ t: t + i * 0.11, type: 'triangle', f: f * 2, a: 0.01, d: 0.25, gain: 0.04, bus: A.ui })
  })
  levelUp()
}

// --- World ------------------------------------------------------------------------------
// Hammer on anvil: a steel block's inharmonic ring (beating pairs = shimmer).
export function anvilClang(x, z) {
  const s = spatial(x, z, 10, 70)
  if (!s.gain || !voice(1.3, 1)) return
  const t = now()
  modal({
    t, f: vary(820, 0.03), gain: 0.32 * s.gain, pan: s.pan, verb: 0.6, beat: 4, strike: 0.35,
    modes: [[1, 1, 1.2], [2.32, 0.6, 0.8], [4.25, 0.4, 0.5], [6.63, 0.25, 0.3], [9.1, 0.15, 0.2]],
  })
  burst({ t, f: 3500, q: 1, a: 0.0005, d: 0.02, gain: 0.25 * s.gain, pan: s.pan })
}

export function steamHiss(x, z) {
  const s = spatial(x, z, 8, 40)
  if (!s.gain || !voice(1.6, 0.8)) return
  const t = now()
  burst({ t, noise: 'white', type: 'highpass', f: 2800, f2: 5200, q: 0.5, a: 0.06, d: 1.3, gain: 0.12 * s.gain, pan: s.pan, verb: 0.3 })
  bubbles({ t, n: 14, dur: 0.6, f0: 600, f1: 2200, gain: 0.04 * s.gain, verb: 0.2 })
}

// Opening the forge: bellows breath into a fireball roar.
export function forgeWhoosh() {
  if (!voice(1.8, 3)) return
  const t = now()
  burst({ t, noise: 'brown', type: 'lowpass', f: 180, f2: 1400, q: 0.9, a: 0.25, d: 1.1, gain: 0.55, verb: 0.4 })
  burst({ t: t + 0.15, noise: 'pink', type: 'bandpass', f: 600, f2: 2400, q: 0.6, a: 0.1, d: 0.8, gain: 0.2 })
  crinkle({ t: t + 0.2, n: 30, dur: 1.0, gain: 0.07, f0: 1500, f1: 6000 })
  tone({ t, f: 60, f2: 40, a: 0.2, d: 0.9, gain: 0.25 })
}

export function portalWhoosh() {
  if (!voice(1.4, 3)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 3000, q: 3, a: 0.3, d: 0.6, gain: 0.25, verb: 0.6 })
  tone({ t, type: 'sine', f: 220, f2: 880, a: 0.2, d: 0.6, gain: 0.08, verb: 0.5 })
}

// Spin wheel peg passing the pointer: a dry wooden tick.
export function spinTick(x, z) {
  const s = spatial(x, z, 10, 40)
  if (!s.gain || !voice(0.08, 1)) return
  modal({ t: now(), f: vary(1900, 0.04), modes: [[1, 0.4, 0.03], [2.3, 0.2, 0.02]], gain: 0.18 * s.gain, pan: s.pan, strike: 0.15 })
}

// --- Player -----------------------------------------------------------------------------
// Feet on studded plastic: a hollow knock and a click of the studs; on grass, a soft
// brush. surface: 'brick' | 'grass' | 'wood' | 'snow'
export function footstep(surface = 'brick', speed = 1) {
  if (!voice(0.12, 0.6)) return
  const t = now()
  const g = 0.55 + Math.min(1, speed / 12) * 0.45
  if (surface === 'grass' || surface === 'snow') {
    crinkle({ t, n: surface === 'snow' ? 7 : 5, dur: 0.06, gain: 0.05 * g, f0: surface === 'snow' ? 1200 : 2400, f1: surface === 'snow' ? 4000 : 7000, width: 0.2 })
    burst({ t, noise: 'pink', type: 'lowpass', f: 500, a: 0.004, d: 0.06, gain: 0.08 * g })
  } else if (surface === 'wood') {
    modal({ t, f: vary(240, 0.08), modes: [[1, 0.5, 0.06], [2.6, 0.25, 0.04], [4.1, 0.1, 0.03]], gain: 0.16 * g, strike: 0.1 })
  } else {
    burst({ t, f: vary(2200, 0.1), q: 2.2, a: 0.0006, d: 0.022, gain: 0.09 * g })
    tone({ t, f: vary(150, 0.08), f2: 95, a: 0.002, d: 0.045, gain: 0.12 * g })
  }
}

export function jump() {
  if (!voice(0.25, 1)) return
  const t = now()
  burst({ t, f: 500, f2: 1600, q: 1.2, a: 0.02, d: 0.16, gain: 0.07 })
  tone({ t, f: 240, f2: 420, a: 0.004, d: 0.09, gain: 0.04 })
}

export function land(impact = 1) {
  if (!voice(0.25, 1)) return
  const t = now()
  const k = Math.min(1, impact)
  tone({ t, f: 95, f2: 48, a: 0.002, d: 0.12, gain: 0.25 * k })
  burst({ t, noise: 'pink', type: 'lowpass', f: 700, a: 0.002, d: 0.09, gain: 0.14 * k })
  burst({ t, f: 2400, q: 2, a: 0.0005, d: 0.02, gain: 0.07 * k })
}

export const randomPick = pick
