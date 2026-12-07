import { A, now, onStart, ready } from './core.js'
import { AUDIO } from '../config.js'
import { burst, modal, rnd, tone } from './synth.js'
import { setListener, spatial } from './sfx.js'

// The hub's soundscape:
//  - a soft stereo wind bed that breathes (slow random gusts)
//  - birds chirping now and then, and far sleigh-bell jingles (it is winter)
//  - positional loops registered by the builders (addLoop): the forge roar with
//    crackle grains, portal hums, the world-boss rift growl. Each loop is a small
//    node graph -> gain -> stereo panner -> ambience bus; every tick its gain and pan
//    follow the camera, and loops out of range are silent (crackles not scheduled).
const loops = [] // { kind, x, y, z, level, gain, pan, nodes }

export function addLoop(kind, { x, y = 0, z, level = 1 }) {
  const l = { kind, x, y, z, level, gain: null, pan: null }
  loops.push(l)
  if (A.master) startLoop(l)
  return l
}

function noiseLoop(kind) {
  const s = A.ctx.createBufferSource()
  s.buffer = A.noise[kind]
  s.loop = true
  s.start(0, Math.random() * (s.buffer.duration - 0.1))
  return s
}

function startLoop(l) {
  const ctx = A.ctx
  const out = ctx.createGain()
  out.gain.value = 0
  const pan = ctx.createStereoPanner()
  out.connect(pan).connect(A.amb)
  l.gain = out
  l.pan = pan
  if (l.kind === 'fire') {
    // Furnace: a deep brown-noise roar with a slowly wandering lowpass + a mid hiss.
    const roar = noiseLoop('brown')
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 380
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.23
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 120
    lfo.connect(lfoGain).connect(lp.frequency)
    lfo.start()
    const g1 = ctx.createGain()
    g1.gain.value = 0.9
    roar.connect(lp).connect(g1).connect(out)
    const hiss = noiseLoop('pink')
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 1800
    bp.Q.value = 0.6
    const g2 = ctx.createGain()
    g2.gain.value = 0.08
    hiss.connect(bp).connect(g2).connect(out)
  } else if (l.kind === 'portal' || l.kind === 'rift') {
    // Detuned drones through a swept bandpass: an otherworldly hum.
    const base = l.kind === 'rift' ? 55 : 110
    for (const [m, d] of [[1, -7], [1.5, 5], [2, 9]]) {
      const o = ctx.createOscillator()
      o.type = l.kind === 'rift' ? 'sawtooth' : 'triangle'
      o.frequency.value = base * m
      o.detune.value = d
      const g = ctx.createGain()
      g.gain.value = 0.08 / m
      o.connect(g).connect(out)
      o.start()
    }
    const air = noiseLoop('pink')
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 4
    bp.frequency.value = 900
    const sweep = ctx.createOscillator()
    sweep.frequency.value = 0.15
    const sg = ctx.createGain()
    sg.gain.value = 500
    sweep.connect(sg).connect(bp.frequency)
    sweep.start()
    const g = ctx.createGain()
    g.gain.value = 0.35
    air.connect(bp).connect(g).connect(out)
  }
}

function startBed() {
  const ctx = A.ctx
  // Wind: stereo pink noise, lowpassed, with random gusts on the gain.
  const src = ctx.createBufferSource()
  src.buffer = A.noise.pinkStereo
  src.loop = true
  src.start()
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 520
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 90
  const g = ctx.createGain()
  g.gain.value = AUDIO.ambience.wind
  src.connect(lp).connect(hp).connect(g).connect(A.amb)
  bed.gain = g
  bed.lp = lp
}
const bed = { gain: null, lp: null }

onStart(() => {
  startBed()
  for (const l of loops) startLoop(l)
})

// Bird: 2-4 quick downward chirps with a little vibrato.
function bird() {
  const t = now()
  const f = rnd(2600, 4200)
  const pan = rnd(-0.8, 0.8)
  const n = 2 + Math.floor(Math.random() * 3)
  for (let i = 0; i < n; i++) {
    tone({ t: t + i * rnd(0.09, 0.14), f: f * rnd(0.95, 1.1), f2: f * 0.7, glide: 0.07, a: 0.004, d: 0.07, gain: AUDIO.ambience.birds, pan, bus: A.amb, verb: 0.3 })
  }
}

// Far sleigh bells: a few small bright bells shaken.
function jingle() {
  const t = now()
  const pan = rnd(-0.7, 0.7)
  for (let i = 0; i < 9; i++) {
    modal({ t: t + i * rnd(0.05, 0.11), f: rnd(3200, 4200), modes: [[1, 0.3, 0.18], [2.4, 0.12, 0.1]], beat: 9, gain: 0.025, pan, bus: A.amb, verb: 0.5 })
  }
}

const crackleState = new WeakMap()
let tickT = 0
let birdT = 4
let jingleT = 12
let gustT = 0
export function updateAmbience(dt, camera) {
  const e = camera.matrixWorld.elements
  const rl = Math.hypot(e[0], e[2]) || 1
  setListener(camera.position.x, camera.position.z, e[0] / rl, e[2] / rl)
  if (!ready()) return
  tickT -= dt
  if (tickT > 0) return
  tickT = 0.1
  const t = A.ctx.currentTime
  for (const l of loops) {
    if (!l.gain) continue
    const s = spatial(l.x, l.z, l.kind === 'fire' ? 7 : 9, l.kind === 'rift' ? 80 : 60)
    l.gain.gain.setTargetAtTime(s.gain * l.level * (l.kind === 'fire' ? 0.55 : 0.4), t, 0.15)
    l.pan.pan.setTargetAtTime(s.pan, t, 0.15)
    // Fire crackle grains while close enough to hear them.
    if (l.kind === 'fire' && s.gain > 0.05) {
      const n = Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 3) : 0
      for (let i = 0; i < n; i++) {
        burst({ t: now() + Math.random() * 0.1, f: rnd(1500, 6000), q: rnd(2, 6), a: 0.0005, d: rnd(0.004, 0.018), gain: 0.22 * s.gain, pan: s.pan + rnd(-0.2, 0.2), bus: A.amb })
      }
      if (Math.random() < 0.06) burst({ t: now(), f: rnd(300, 600), q: 1, a: 0.001, d: 0.06, gain: 0.25 * s.gain, pan: s.pan, bus: A.amb }) // a log pop
    }
    crackleState.set(l, s.gain)
  }
  // Wind gusts.
  gustT -= 0.1
  if (gustT <= 0 && bed.gain) {
    gustT = rnd(3, 8)
    const k = rnd(0.6, 1.6)
    bed.gain.gain.setTargetAtTime(AUDIO.ambience.wind * k, t, 1.2)
    bed.lp.frequency.setTargetAtTime(380 + k * 300, t, 1.2)
  }
  birdT -= 0.1
  if (birdT <= 0) {
    birdT = rnd(...AUDIO.ambience.birdEvery)
    bird()
  }
  jingleT -= 0.1
  if (jingleT <= 0) {
    jingleT = rnd(...AUDIO.ambience.jingleEvery)
    jingle()
  }
}
