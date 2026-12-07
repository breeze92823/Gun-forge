import { A, now, voice } from '../audio/core.js'
import { burst, crinkle, modal, rnd, tone } from '../audio/synth.js'

// Shop / progression sounds: the upgrade chime rises with the level, the daily claim is a
// gift-box pop + coin shower, skips are a clock ratchet, FARM is a teleport zip, and the tutorial
// ends on a full fanfare.
const semis = (n) => Math.pow(2, n / 12)

// Upgrade bought: a register ding + a bell that climbs with the level (k = level / max).
export function upgrade(level, max) {
  if (!voice(1, 3)) return
  const t = now()
  const k = Math.min(1, level / Math.max(1, max))
  const f = 784 * semis(Math.round(k * 12))
  modal({ t, f: 1568, modes: [[1, 0.5, 0.4], [2.76, 0.2, 0.25]], beat: 5, gain: 0.12, bus: A.ui, verb: 0.3 })
  ;[0, 4, 7, 12].forEach((s, i) => tone({ t: t + 0.06 + i * 0.06, type: 'triangle', f: f * semis(s), a: 0.003, d: 0.3, gain: 0.06, bus: A.ui, verb: 0.35 }))
  burst({ t, noise: 'pink', type: 'bandpass', f: 1200, f2: 5000, q: 1, a: 0.02, d: 0.25, gain: 0.07, bus: A.ui })
  crinkle({ t, n: 10, dur: 0.2, gain: 0.05, f0: 3000, f1: 8000, bus: A.ui })
}

// Daily reward: a box-lid pop, a sparkle sweep and coins; bigger (big = true) for the gun days.
export function claim(big = false) {
  if (!voice(1.6, 3)) return
  const t = now()
  tone({ t, f: 180, f2: 90, a: 0.002, d: 0.12, gain: 0.3, bus: A.ui })
  burst({ t, f: 1800, q: 1.4, a: 0.001, d: 0.05, gain: 0.2, bus: A.ui })
  const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568] : [659.25, 783.99, 1046.5]
  notes.forEach((f, i) => tone({ t: t + 0.08 + i * 0.07, type: 'triangle', f, a: 0.004, d: 0.4, gain: 0.07, bus: A.ui, verb: 0.4 }))
  for (let i = 0; i < (big ? 16 : 8); i++) modal({ t: t + 0.15 + i * 0.04, f: rnd(2400, 6000), modes: [[1, 0.35, 0.18], [2.76, 0.15, 0.1]], gain: 0.04, bus: A.ui, verb: 0.4, pan: rnd(-0.7, 0.7) })
  if (big) burst({ t: t + 0.05, noise: 'white', type: 'highpass', f: 6000, a: 0.02, d: 1.2, gain: 0.06, bus: A.ui, verb: 0.6 })
}

// Skipping days: a fast clock-ratchet whirr.
export function skip(days = 1) {
  if (!voice(0.9, 2)) return
  const t = now()
  const n = Math.min(14, 4 + days)
  for (let i = 0; i < n; i++) modal({ t: t + i * 0.045, f: 1800 + i * 90, modes: [[1, 0.4, 0.03], [2.3, 0.2, 0.02]], gain: 0.08, strike: 0.1, bus: A.ui })
  tone({ t: t + n * 0.045, type: 'triangle', f: 1318.5, a: 0.003, d: 0.35, gain: 0.07, bus: A.ui, verb: 0.3 })
}

// FARM teleport: a rising zip into a soft landing thump.
export function teleport() {
  if (!voice(0.8, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 400, f2: 5000, q: 4, a: 0.25, d: 0.15, gain: 0.18, bus: A.ui, verb: 0.4 })
  tone({ t, type: 'sine', f: 300, f2: 1400, a: 0.2, d: 0.15, gain: 0.06, bus: A.ui })
  tone({ t: t + 0.38, f: 120, f2: 60, a: 0.002, d: 0.15, gain: 0.25, bus: A.ui })
}

// Tutorial complete: a big major fanfare with a cymbal swell.
export function fanfare() {
  if (!voice(3, 4)) return
  const t = now()
  burst({ t, noise: 'white', type: 'highpass', f: 5000, f2: 9000, a: 0.4, d: 1.4, gain: 0.07, bus: A.ui, verb: 0.6 })
  const seq = [[0, 523.25], [0.12, 659.25], [0.24, 783.99], [0.4, 1046.5]]
  for (const [dt, f] of seq) {
    tone({ t: t + dt, type: 'triangle', f, a: 0.005, d: 0.5, gain: 0.08, bus: A.ui, verb: 0.4 })
    tone({ t: t + dt, type: 'sawtooth', f: f / 2, lp: 1800, a: 0.01, d: 0.4, gain: 0.025, bus: A.ui })
  }
  for (const f of [523.25, 659.25, 783.99, 1046.5]) tone({ t: t + 0.55, type: 'sawtooth', f, lp: 2600, a: 0.06, hold: 0.5, d: 1.0, gain: 0.03, bus: A.ui, verb: 0.55 })
  tone({ t: t + 0.55, f: 65, f2: 40, a: 0.01, d: 1.0, gain: 0.3, bus: A.ui })
  for (let i = 0; i < 14; i++) modal({ t: t + 0.6 + i * 0.05, f: rnd(2600, 7000), modes: [[1, 0.3, 0.2]], gain: 0.04, bus: A.ui, verb: 0.5, pan: rnd(-0.8, 0.8) })
}
