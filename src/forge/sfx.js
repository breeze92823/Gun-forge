import { A, now, voice } from '../audio/core.js'
import { bubbles, burst, crinkle, modal, rnd, tone, vary } from '../audio/synth.js'

// Forge one-shots. Same physical recipes as audio/sfx.js (modal metal, filtered noise, Minnaert
// bubbles), tuned for reward: every hammer hit climbs a pentatonic step with the PERFECT streak, the
// rarity roulette ticks speed up into the reveal, and the reveal fanfare grows with the rarity tier.
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]
const semis = (n) => Math.pow(2, n / 12)

// Ore chunk landing in the stone crucible: a heavy knock + gritty scrape; pitch climbs per slot.
export function oreDrop(i = 0) {
  if (!voice(0.4, 2)) return
  const t = now()
  const p = semis(i * 2)
  tone({ t, f: 150 * p, f2: 70, a: 0.002, d: 0.14, gain: 0.32, bus: A.ui })
  modal({ t, f: vary(420 * p, 0.04), modes: [[1, 0.5, 0.08], [2.3, 0.3, 0.05], [3.9, 0.15, 0.03]], gain: 0.2, strike: 0.2, bus: A.ui, verb: 0.2 })
  crinkle({ t: t + 0.02, n: 6, dur: 0.08, gain: 0.05, f0: 1500, f1: 5000, bus: A.ui })
}

export function oreLift() {
  if (!voice(0.2, 2)) return
  const t = now()
  tone({ t, f: 300, f2: 620, a: 0.004, d: 0.09, gain: 0.08, bus: A.ui })
}

// Forge window opens: furnace breath swelling, a bright shimmer.
export function open() {
  if (!voice(1.4, 3)) return
  const t = now()
  burst({ t, noise: 'brown', type: 'lowpass', f: 160, f2: 900, a: 0.3, d: 0.9, gain: 0.4, bus: A.ui, verb: 0.3 })
  burst({ t: t + 0.1, noise: 'pink', type: 'bandpass', f: 500, f2: 2200, q: 0.8, a: 0.2, d: 0.6, gain: 0.12, bus: A.ui })
  ;[392, 523.25, 659.25].forEach((f, i) => tone({ t: t + 0.18 + i * 0.06, type: 'triangle', f, a: 0.005, d: 0.4, gain: 0.05, bus: A.ui, verb: 0.4 }))
}

// Ignition: bellows pump + whump of flame + rising roar under the melt.
export function ignite() {
  if (!voice(2.4, 3)) return
  const t = now()
  burst({ t, noise: 'brown', type: 'lowpass', f: 120, f2: 1800, a: 0.35, d: 1.6, gain: 0.6, bus: A.ui, verb: 0.35 })
  tone({ t, f: 55, f2: 38, a: 0.3, d: 1.6, gain: 0.3, bus: A.ui })
  burst({ t: t + 0.25, noise: 'pink', type: 'bandpass', f: 700, f2: 3200, q: 0.7, a: 0.1, d: 1.2, gain: 0.18, bus: A.ui })
  crinkle({ t: t + 0.3, n: 40, dur: 1.6, gain: 0.06, f0: 1800, f1: 7000, bus: A.ui })
}

// Molten bubbling: slow, heavy glugs (low Minnaert bubbles) over a rumble.
export function bubble(dur = 2) {
  if (!voice(dur, 2)) return
  const t = now()
  bubbles({ t, n: Math.round(dur * 14), dur, f0: 90, f1: 420, gain: 0.16, d: [0.05, 0.14], rise: 0.6, bus: A.ui, verb: 0.3 })
  burst({ t, noise: 'brown', type: 'lowpass', f: 220, a: 0.4, hold: dur - 0.8, d: 0.5, gain: 0.25, bus: A.ui })
}

// Pouring: a sizzling stream into the cold mould + glugs.
export function pour(dur = 2) {
  if (!voice(dur, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 900, f2: 1400, q: 0.6, a: 0.25, hold: dur - 0.7, d: 0.5, gain: 0.22, bus: A.ui, verb: 0.3 })
  burst({ t: t + 0.3, noise: 'white', type: 'highpass', f: 3200, f2: 6000, a: 0.2, hold: dur - 0.9, d: 0.6, gain: 0.09, bus: A.ui })
  bubbles({ t, n: Math.round(dur * 10), dur, f0: 120, f1: 500, gain: 0.12, d: [0.04, 0.1], bus: A.ui })
  crinkle({ t: t + 0.2, n: 50, dur: dur - 0.2, gain: 0.05, f0: 2500, f1: 9000, bus: A.ui })
}

// Ring tick while the timing ring closes in (soft, so the hit stands out).
export function ringTick(k) {
  if (!voice(0.1, 2)) return
  tone({ t: now(), type: 'triangle', f: 660 * semis(k * 4), a: 0.002, d: 0.06, gain: 0.03, bus: A.ui })
}

// Hammer on hot steel. grade: 'perfect' | 'great' | 'ok' | 'late'; streak: PERFECTs in a row.
export function hammer(grade, streak = 0) {
  if (!voice(1.2, 3)) return
  const t = now()
  const big = grade === 'perfect' ? 1 : grade === 'great' ? 0.8 : 0.6
  // Body: the thump of the hammer and the anvil's ring.
  tone({ t, f: 110, f2: 45, a: 0.001, d: 0.18, gain: 0.5 * big, bus: A.ui })
  burst({ t, f: 2400, q: 0.8, a: 0.0005, d: 0.04, gain: 0.35 * big, bus: A.ui })
  modal({ t, f: vary(780, 0.02), gain: 0.28 * big, verb: 0.45, beat: 4, strike: 0.3, bus: A.ui, modes: [[1, 1, 0.9], [2.32, 0.6, 0.6], [4.25, 0.4, 0.4], [6.63, 0.25, 0.25]] })
  crinkle({ t, n: 18, dur: 0.25, gain: 0.07, f0: 3000, f1: 9000, bus: A.ui }) // sparks
  if (grade === 'late') return
  // Reward chime: climbs the pentatonic scale with the streak.
  const step = grade === 'perfect' ? Math.min(PENTA.length - 1, 2 + streak) : grade === 'great' ? 1 : 0
  const f = 880 * semis(PENTA[step])
  modal({ t: t + 0.03, f, modes: [[1, 0.6, 0.6], [2.76, 0.25, 0.35], [5.4, 0.1, 0.15]], beat: 3, gain: grade === 'perfect' ? 0.16 : 0.08, bus: A.ui, verb: 0.4 })
  if (grade === 'perfect') {
    tone({ t: t + 0.03, type: 'triangle', f: f * 1.5, a: 0.003, d: 0.35, gain: 0.05, bus: A.ui, verb: 0.4 })
    burst({ t, noise: 'pink', type: 'bandpass', f: 2500, f2: 7000, q: 1.2, a: 0.01, d: 0.3, gain: 0.07, bus: A.ui, verb: 0.3 })
  }
}

// The gun takes shape (last hammer hit): a deep boom and a rising shimmer.
export function shaped() {
  if (!voice(1.4, 3)) return
  const t = now()
  tone({ t, f: 70, f2: 32, a: 0.002, d: 0.7, gain: 0.45, bus: A.ui })
  burst({ t, noise: 'pink', type: 'bandpass', f: 600, f2: 5000, q: 0.9, a: 0.05, d: 0.7, gain: 0.14, bus: A.ui, verb: 0.5 })
  for (let i = 0; i < 8; i++) modal({ t: t + 0.1 + i * 0.05, f: rnd(2500, 5500), modes: [[1, 0.3, 0.15]], gain: 0.04, bus: A.ui, verb: 0.4, pan: rnd(-0.6, 0.6) })
}

// Hot steel into water: a violent hiss that settles, plus boiling bubbles.
export function quench() {
  if (!voice(2.2, 3)) return
  const t = now()
  burst({ t, noise: 'white', type: 'highpass', f: 2200, f2: 5500, q: 0.5, a: 0.02, d: 1.8, gain: 0.32, bus: A.ui, verb: 0.35 })
  burst({ t, noise: 'pink', type: 'bandpass', f: 1200, f2: 600, q: 0.7, a: 0.01, d: 0.6, gain: 0.2, bus: A.ui })
  tone({ t, f: 90, f2: 50, a: 0.002, d: 0.25, gain: 0.3, bus: A.ui })
  bubbles({ t, n: 60, dur: 1.4, f0: 500, f1: 2600, gain: 0.06, bus: A.ui, verb: 0.2 })
}

// Rarity roulette tick (k = 0..1 progress: higher and brighter toward the end).
export function rouletteTick(k, tier = 0) {
  if (!voice(0.1, 2)) return
  const t = now()
  modal({ t, f: 1400 + k * 900 + tier * 60, modes: [[1, 0.4, 0.05], [2.4, 0.15, 0.03]], gain: 0.09, strike: 0.08, bus: A.ui })
}

// The reveal fanfare: bigger for every rarity tier (0 Common .. 6 Exotic).
const CHORDS = [
  [523.25, 659.25, 783.99],
  [523.25, 659.25, 783.99, 1046.5],
  [587.33, 739.99, 880, 1174.66],
  [622.25, 783.99, 932.33, 1244.5, 1567.98],
  [659.25, 830.61, 987.77, 1318.5, 1661.2],
  [698.46, 880, 1046.5, 1396.9, 1760],
  [783.99, 987.77, 1174.66, 1567.98, 1975.5, 2349.3],
]
export function reveal(tier = 0) {
  if (!voice(3, 4)) return
  const t = now()
  const chord = CHORDS[Math.min(tier, CHORDS.length - 1)]
  // Impact.
  tone({ t, f: 80 - tier * 4, f2: 30, a: 0.002, d: 0.5 + tier * 0.15, gain: 0.35 + tier * 0.04, bus: A.ui })
  burst({ t, noise: 'pink', type: 'lowpass', f: 3000, f2: 300, a: 0.003, d: 0.4 + tier * 0.1, gain: 0.18, bus: A.ui, verb: 0.5 })
  // Arpeggio up, then the chord held.
  chord.forEach((f, i) => {
    tone({ t: t + 0.05 + i * 0.07, type: 'triangle', f, a: 0.004, d: 0.5, gain: 0.07, bus: A.ui, verb: 0.4 })
    tone({ t: t + 0.05 + chord.length * 0.07, type: tier >= 3 ? 'sawtooth' : 'triangle', f, lp: 2400, a: 0.08, hold: 0.25 + tier * 0.12, d: 0.9 + tier * 0.15, gain: 0.03 + tier * 0.004, bus: A.ui, verb: 0.55, detune: i % 2 ? 6 : -6 })
  })
  // Sparkle tail, more with rarity.
  for (let i = 0; i < 6 + tier * 4; i++) modal({ t: t + 0.25 + i * 0.04, f: rnd(2600, 7000), modes: [[1, 0.3, 0.18]], gain: 0.035, bus: A.ui, verb: 0.5, pan: rnd(-0.8, 0.8) })
  // Epic+: cymbal swell; Legendary+: sub drop and a bright bell on top.
  if (tier >= 3) burst({ t: t + 0.02, noise: 'white', type: 'highpass', f: 6000, f2: 9000, a: 0.02, d: 1.2 + tier * 0.2, gain: 0.07, bus: A.ui, verb: 0.6 })
  if (tier >= 4) {
    tone({ t, f: 48, f2: 28, a: 0.01, d: 1.4, gain: 0.35, bus: A.ui })
    modal({ t: t + 0.3, f: chord[chord.length - 1] * 2, modes: [[1, 0.5, 1.6], [2.76, 0.2, 0.8], [5.4, 0.08, 0.4]], beat: 3, gain: 0.1, bus: A.ui, verb: 0.6 })
  }
}

// A rising build before the reveal (whoosh up).
export function riser(dur = 1.6) {
  if (!voice(dur, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 4000, q: 1.5, a: dur * 0.9, d: 0.1, gain: 0.16, bus: A.ui, verb: 0.4 })
  tone({ t, type: 'sawtooth', f: 110, f2: 440, lp: 1400, a: dur * 0.9, d: 0.1, gain: 0.03, bus: A.ui })
}

// Equip: two-stage metal slide + latch.
export function equip() {
  if (!voice(0.6, 2)) return
  const t = now()
  burst({ t, f: 2200, f2: 1200, q: 3, a: 0.004, d: 0.08, gain: 0.18, bus: A.ui })
  modal({ t: t + 0.12, f: vary(1900, 0.03), modes: [[1, 0.4, 0.06], [2.7, 0.2, 0.04]], gain: 0.2, strike: 0.2, bus: A.ui })
  ;[659.25, 987.77].forEach((f, i) => tone({ t: t + 0.18 + i * 0.07, type: 'triangle', f, a: 0.003, d: 0.25, gain: 0.06, bus: A.ui }))
}

// Selling: a cascade of coins proportional to the haul.
export function sell(amount = 1) {
  if (!voice(1.2, 2)) return
  const t = now()
  const n = Math.min(14, 3 + Math.round(Math.log10(amount + 1) * 3))
  for (let i = 0; i < n; i++) {
    modal({ t: t + i * 0.045 + Math.random() * 0.02, f: vary(2400 * (1 + (i % 4) * 0.08), 0.03), modes: [[1, 0.45, 0.22], [2.76, 0.22, 0.12], [5.4, 0.1, 0.06]], beat: 7, gain: 0.06, bus: A.ui, verb: 0.15, pan: rnd(-0.4, 0.4) })
  }
  modal({ t: t + n * 0.045, f: 1568, modes: [[1, 0.5, 0.5], [2.76, 0.2, 0.3]], beat: 5, gain: 0.14, bus: A.ui, verb: 0.3 })
}
