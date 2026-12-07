import { A, now, voice } from '../audio/core.js'
import { burst, crinkle, modal, tone, vary } from '../audio/synth.js'
import { spatial } from '../audio/sfx.js'

// The dungeon's own feedback sounds, layered on the shared gunshot/hit sounds (audio/sfx.js):
// hit-marker ticks, crit pings, the kill "pop" whose chime climbs with the kill streak, boss roar
// and boss explosion, ore clinks and pickup sparkles that get richer with the ore's tier.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] // major pentatonic steps
const note = (base, step) => base * Math.pow(2, SCALE[Math.min(SCALE.length - 1, step)] / 12)

// Extra punch under every shot: a short sub kick and a bright mechanical snap.
export function shotPunch(heavy = 0) {
  if (!voice(0.15, 1)) return
  const t = now()
  tone({ t, f: vary(95, 0.05), f2: 38, glide: 0.07, a: 0.001, d: 0.09, gain: 0.22 + heavy * 0.12 })
  burst({ t, f: vary(5200, 0.08), q: 2.2, a: 0.0004, d: 0.018, gain: 0.07 })
}

// The hit marker: a crisp tick (crit: a glassy ping on top).
export function hitTick(crit = false) {
  if (!voice(0.12, 1)) return
  const t = now() + 0.01
  modal({ t, f: vary(crit ? 3000 : 4200, 0.03), modes: [[1, 0.35, 0.025], [2.3, 0.15, 0.015]], gain: 0.11, strike: 0.05, bus: A.ui })
  if (crit) {
    modal({ t: t + 0.015, f: vary(1860, 0.01), modes: [[1, 0.4, 0.28], [2.76, 0.18, 0.16], [5.4, 0.08, 0.08]], gain: 0.13, bus: A.ui, verb: 0.25 })
    burst({ t, f: 7000, q: 1.5, a: 0.001, d: 0.06, gain: 0.05, bus: A.ui })
  }
}

// An enemy bursts: a thump, a crunchy crack, a puff, and a chime that climbs with the streak.
export function killPop(x, z, streak = 1, boss = false) {
  if (!voice(1, 3)) return
  const s = spatial(x, z, 20, 120)
  const g = Math.max(0.5, s.gain)
  const t = now()
  tone({ t, f: boss ? 80 : 130, f2: boss ? 26 : 42, glide: boss ? 0.5 : 0.18, a: 0.002, d: boss ? 0.9 : 0.26, gain: (boss ? 0.55 : 0.38) * g, pan: s.pan })
  burst({ t, noise: 'white', type: 'bandpass', f: 2400, f2: 500, q: 0.9, a: 0.001, d: boss ? 0.35 : 0.14, gain: 0.26 * g, pan: s.pan })
  burst({ t: t + 0.01, noise: boss ? 'brown' : 'pink', type: 'lowpass', f: boss ? 900 : 1600, f2: 120, a: 0.004, d: boss ? 1.4 : 0.4, gain: (boss ? 0.5 : 0.2) * g, verb: 0.45, pan: s.pan })
  crinkle({ t: t + 0.03, n: boss ? 28 : 10, dur: boss ? 0.5 : 0.18, gain: 0.05 * g, f0: 2000, f1: 8000, width: 0.6 })
  // Reward chime: one note per kill in the streak, up a pentatonic scale.
  const base = 880
  const step = Math.min(10, streak - 1)
  tone({ t: t + 0.05, type: 'triangle', f: note(base, step), a: 0.004, d: 0.32, gain: 0.07, bus: A.ui, verb: 0.3 })
  tone({ t: t + 0.05, type: 'sine', f: note(base, step) * 2, a: 0.004, d: 0.22, gain: 0.03, bus: A.ui })
  if (boss) {
    ;[0, 2, 4, 5].forEach((st, i) => {
      tone({ t: t + 0.25 + i * 0.09, type: 'sawtooth', f: note(392, st), a: 0.01, d: i === 3 ? 0.9 : 0.2, gain: 0.05, lp: 2800, bus: A.ui, verb: 0.4 })
      tone({ t: t + 0.25 + i * 0.09, type: 'triangle', f: note(784, st), a: 0.01, d: 0.3, gain: 0.04, bus: A.ui })
    })
  }
}

// Multi-kill announcer sting (DOUBLE / TRIPLE / ...): a quick rising whoosh + two stabs.
export function streakSting(level) {
  if (!voice(0.6, 2)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 600, f2: 3200, q: 1.2, a: 0.08, d: 0.12, gain: 0.08, bus: A.ui })
  const f = 523.25 * Math.pow(2, Math.min(5, level) / 12)
  for (const [dt, m] of [[0.06, 1], [0.15, 1.5]]) {
    tone({ t: t + dt, type: 'square', f: f * m, a: 0.004, d: 0.14, gain: 0.035, lp: 3000, bus: A.ui })
  }
}

// The boss appears: a low growl with a distorted top.
export function bossRoar(x, z) {
  if (!voice(1.6, 3)) return
  const s = spatial(x, z, 30, 150)
  const g = Math.max(0.6, s.gain)
  const t = now()
  tone({ t, type: 'sawtooth', f: 120, f2: 62, glide: 1.1, a: 0.12, d: 1.1, gain: 0.12 * g, lp: 700, lpq: 4, pan: s.pan })
  tone({ t, type: 'square', f: 61, f2: 44, glide: 1.2, a: 0.1, d: 1.2, gain: 0.08 * g, lp: 400, pan: s.pan })
  burst({ t, noise: 'brown', type: 'bandpass', f: 300, f2: 180, q: 2, a: 0.15, d: 1.1, gain: 0.35 * g, verb: 0.5, pan: s.pan })
}

// An ore lands: a stony clink, brighter and longer for higher tiers.
export function oreDrop(x, z, tier) {
  if (!voice(0.4, 1)) return
  const s = spatial(x, z, 16, 80)
  if (!s.gain) return
  const t = now() + 0.05
  modal({ t, f: vary(700 + tier * 140, 0.05), modes: [[1, 0.3, 0.06 + tier * 0.02], [2.6, 0.15, 0.04 + tier * 0.015], [4.1, 0.06, 0.03]], gain: 0.14 * s.gain, strike: 0.1, pan: s.pan })
  if (tier >= 6) modal({ t: t + 0.04, f: 1760 + tier * 60, modes: [[1, 0.25, 0.5], [2.01, 0.1, 0.4]], gain: 0.06 * s.gain, pan: s.pan, verb: 0.4 })
}

// An ore picked up: a sparkling arpeggio; more notes (and a shimmer) for rarer ores.
export function oreCollect(tier) {
  if (!voice(0.8, 2)) return
  const t = now()
  const n = 2 + Math.min(5, Math.floor(tier / 2))
  for (let i = 0; i < n; i++) {
    tone({ t: t + i * 0.055, type: 'triangle', f: note(660 + tier * 30, i * 2), a: 0.003, d: 0.22, gain: 0.06, bus: A.ui, verb: 0.3 })
  }
  crinkle({ t: t + 0.02, n: 6 + tier * 2, dur: 0.25 + tier * 0.03, gain: 0.04, f0: 3000, f1: 9000, width: 0.7, bus: A.ui })
}

// A new stage unlocked: a rising swell into a bright chord.
export function unlocked() {
  if (!voice(1.4, 3)) return
  const t = now()
  burst({ t, noise: 'pink', type: 'bandpass', f: 300, f2: 4000, q: 0.8, a: 0.4, d: 0.2, gain: 0.07, bus: A.ui })
  for (const f of [523.25, 659.25, 783.99, 1046.5]) tone({ t: t + 0.42, type: 'triangle', f, a: 0.01, d: 0.9, gain: 0.04, bus: A.ui, verb: 0.45 })
}
