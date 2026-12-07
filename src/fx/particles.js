import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  NormalBlending,
  Points,
  ShaderMaterial,
  SRGBColorSpace,
} from 'three'
import { mulberry32, paintSoftDot, paintSparkle } from '../textures.js'

// GPU particles, two kinds, both with zero per-frame CPU work beyond one time uniform:
//
//  - Emitters loop forever (fire embers, smoke, portal swirls, snow). A particle's
//    position is a closed-form function of time (spawn + velocity * age + gravity,
//    plus an optional swirl around the emitter's axis) computed in the vertex shader.
//  - Bursts are one-shots (gun sparks, hit puffs, coins, level-up confetti). A ring
//    buffer of slots in ONE Points object: burst() writes a few slots' start state
//    (position, velocity, birth time, life, colour, size) and uploads only that range;
//    the shader ages them and hides dead ones. Hundreds of live sparks = one draw call.
//
// The graphics preset's `particles` density trims every emitter's draw range and
// the burst counts.
const shared = {
  uTime: { value: 0 },
  uViewport: { value: 800 }, // drawing-buffer height in px (point sizes are in metres)
}
const emitters = []
let density = 1
let sprites = null

function spriteTextures() {
  if (sprites) return sprites
  const make = (c) => {
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
  }
  sprites = { dot: make(paintSoftDot()), sparkle: make(paintSparkle()), flake: make(paintFlake()), puff: make(paintPuff()) }
  return sprites
}

// Snowflake: six thin arms with side twigs.
function paintFlake(size = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.translate(size / 2, size / 2)
  ctx.strokeStyle = '#fff'
  ctx.lineCap = 'round'
  ctx.lineWidth = size * 0.07
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(0, -size * 0.44)
    ctx.moveTo(0, -size * 0.26)
    ctx.lineTo(size * 0.1, -size * 0.35)
    ctx.moveTo(0, -size * 0.26)
    ctx.lineTo(-size * 0.1, -size * 0.35)
    ctx.stroke()
  }
  return c
}

// Smoke puff: a lumpy soft blob.
function paintPuff(size = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  const rand = mulberry32(31)
  for (let i = 0; i < 7; i++) {
    const x = size * (0.35 + rand() * 0.3)
    const y = size * (0.35 + rand() * 0.3)
    const r = size * (0.18 + rand() * 0.14)
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,255,255,0.55)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return c
}

const emitterVertex = /* glsl */ `
  uniform float uTime;
  uniform float uViewport;
  uniform float uLife;
  uniform float uSize;
  uniform float uGrow;
  uniform float uGravity;
  uniform float uTwinkle;
  uniform float uSwirl;
  uniform float uSway;
  uniform vec3 uVelocity;
  uniform vec3 uSpread;
  uniform vec3 uCenter;
  uniform float uMaxPx;
  attribute vec4 rnd; // x: phase 0..1, yzw: velocity jitter -1..1
  attribute vec3 tint;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float age = mod(uTime + rnd.x * uLife, uLife);
    float k = age / uLife;
    vec3 v = uVelocity + uSpread * rnd.yzw;
    vec3 p = position + v * age;
    p.y -= 0.5 * uGravity * age * age;
    if (uSwirl != 0.0) {
      // Orbit around the emitter centre's vertical axis, spiralling in.
      vec2 d = p.xz - uCenter.xz;
      float a = uSwirl * age;
      float s = sin(a), c = cos(a);
      d = vec2(d.x * c - d.y * s, d.x * s + d.y * c) * (1.0 - 0.6 * k);
      p.xz = uCenter.xz + d;
    }
    if (uSway > 0.0) p.x += sin(uTime * 1.3 + rnd.x * 40.0) * uSway; // falling snow drifts
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float fade = smoothstep(0.0, 0.12, k) * (1.0 - smoothstep(0.55, 1.0, k));
    float tw = uTwinkle > 0.0 ? 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * uTwinkle + rnd.x * 61.0), 3.0) : 1.0;
    vAlpha = fade * tw;
    vTint = tint;
    float size = uSize * (0.65 + 0.35 * abs(rnd.y)) * mix(1.0, uGrow, k);
    float px = size * projectionMatrix[1][1] * 0.5 * uViewport / max(-mv.z, 0.1);
    // Fade out instead of ballooning when a particle drifts right past the camera.
    vAlpha *= 1.0 - smoothstep(uMaxPx * 0.6, uMaxPx, px);
    gl_PointSize = min(px, uMaxPx);
  }`

const fragment = /* glsl */ `
  uniform sampler2D map;
  uniform float uIntensity;
  uniform float uOpacity;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vec4 t = texture2D(map, gl_PointCoord);
    gl_FragColor = vec4(vTint * t.rgb * uIntensity, t.a * vAlpha * uOpacity);
    if (gl_FragColor.a < 0.01) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// opts: {
//   boxes: [{ x, y, z, sx, sy, sz, color? }]  spawn boxes (half extents), local space
//   count, life (s), velocity [x,y,z], spread [x,y,z], gravity (m/s^2, down),
//   size (m), grow, color, intensity (HDR multiplier), opacity, twinkle (rad/s),
//   swirl (rad/s around center), center [x,y,z], sway (m), additive (default true),
//   sprite: 'dot' | 'sparkle' | 'flake' | 'puff', seed, parent (default scene)
// }
// Takes an emitter from createEmitter() out of the scene for good.
export function removeEmitter(points) {
  const i = emitters.findIndex((e) => e.points === points)
  if (i >= 0) emitters.splice(i, 1)
  points.removeFromParent()
  points.geometry.dispose()
  points.material.dispose()
}

export function createEmitter(scene, opts) {
  const rand = mulberry32(opts.seed ?? 1)
  const n = opts.count
  const pos = new Float32Array(n * 3)
  const rnd = new Float32Array(n * 4)
  const tint = new Float32Array(n * 3)
  const c = new Color()
  for (let i = 0; i < n; i++) {
    const b = opts.boxes[Math.floor(rand() * opts.boxes.length)]
    pos[i * 3] = b.x + (rand() * 2 - 1) * (b.sx ?? 0)
    pos[i * 3 + 1] = b.y + (rand() * 2 - 1) * (b.sy ?? 0)
    pos[i * 3 + 2] = b.z + (rand() * 2 - 1) * (b.sz ?? 0)
    rnd.set([rand(), rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1], i * 4)
    const col = b.color ?? (Array.isArray(opts.color) ? opts.color[Math.floor(rand() * opts.color.length)] : opts.color) ?? '#ffffff'
    c.set(col)
    tint.set([c.r, c.g, c.b], i * 3)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('rnd', new Float32BufferAttribute(rnd, 4))
  geo.setAttribute('tint', new Float32BufferAttribute(tint, 3))
  const additive = opts.additive ?? true
  const mat = new ShaderMaterial({
    uniforms: {
      ...shared,
      map: { value: spriteTextures()[opts.sprite ?? 'dot'] },
      uLife: { value: opts.life },
      uSize: { value: opts.size },
      uGrow: { value: opts.grow ?? 1 },
      uGravity: { value: opts.gravity ?? 0 },
      uTwinkle: { value: opts.twinkle ?? 0 },
      uSwirl: { value: opts.swirl ?? 0 },
      uSway: { value: opts.sway ?? 0 },
      uCenter: { value: opts.center ?? [0, 0, 0] },
      uVelocity: { value: opts.velocity ?? [0, 0, 0] },
      uSpread: { value: opts.spread ?? [0, 0, 0] },
      uIntensity: { value: opts.intensity ?? 1 },
      uOpacity: { value: opts.opacity ?? 1 },
      uMaxPx: { value: opts.maxPx ?? 220 },
    },
    vertexShader: emitterVertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: additive ? AdditiveBlending : NormalBlending,
  })
  const points = new Points(geo, mat)
  points.frustumCulled = false // positions move in the shader; the bounds would be wrong
  points.renderOrder = additive ? 3 : 2
  ;(opts.parent ?? scene).add(points)
  emitters.push({ points, count: n })
  geo.setDrawRange(0, Math.max(1, Math.round(n * density)))
  return points
}

// --- Bursts ---------------------------------------------------------------------------
const burstVertex = /* glsl */ `
  uniform float uTime;
  uniform float uViewport;
  attribute vec3 vel;
  attribute vec4 life; // x: birth time, y: lifetime, z: gravity, w: drag
  attribute vec3 tint;
  attribute float size;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float age = uTime - life.x;
    float k = age / life.y;
    if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vAlpha = 0.0; return; }
    // Drag: distance travelled saturates (v * (1 - e^-d t) / d).
    float d = max(life.w, 0.0001);
    vec3 p = position + vel * (1.0 - exp(-d * age)) / d;
    p.y -= 0.5 * life.z * age * age;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vAlpha = 1.0 - k * k;
    vTint = tint;
    gl_PointSize = size * (1.0 - 0.5 * k) * projectionMatrix[1][1] * 0.5 * uViewport / max(-mv.z, 0.1);
  }`

const SLOTS = 1536
const pools = {} // sprite -> { geo, attrs, next }
function pool(scene, sprite) {
  if (pools[sprite]) return pools[sprite]
  const geo = new BufferGeometry()
  const mk = (n) => new Float32BufferAttribute(new Float32Array(SLOTS * n), n)
  const attrs = { position: mk(3), vel: mk(3), life: mk(4), tint: mk(3), size: mk(1) }
  for (let i = 0; i < SLOTS; i++) attrs.life.array[i * 4 + 1] = 0.0001 // dead
  for (const [k, a] of Object.entries(attrs)) {
    a.setUsage(35048) // DynamicDrawUsage
    geo.setAttribute(k, a)
  }
  const mat = new ShaderMaterial({
    uniforms: { ...shared, map: { value: spriteTextures()[sprite] }, uIntensity: { value: 1 }, uOpacity: { value: 1 } },
    vertexShader: burstVertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  })
  const points = new Points(geo, mat)
  points.frustumCulled = false
  points.renderOrder = 4
  scene.add(points)
  pools[sprite] = { geo, attrs, next: 0, dirtyFrom: SLOTS, dirtyTo: -1 }
  return pools[sprite]
}

let burstScene = null
export function initBursts(scene) {
  burstScene = scene
}

const tmpC = new Color()
// One-shot burst at (x,y,z). o: { count, speed, up (extra upward speed), spread (0..1 cone, 1 = sphere),
//   dir [x,y,z] (cone axis), life, gravity, drag, size, color (string | array), intensity (HDR colour
//   multiplier), sprite }
export function burst(x, y, z, o) {
  if (!burstScene) return
  const p = pool(burstScene, o.sprite ?? 'sparkle')
  const n = Math.max(1, Math.round((o.count ?? 12) * Math.max(0.35, density)))
  const t = shared.uTime.value
  const { position, vel, life, tint, size } = p.attrs
  const dir = o.dir ?? [0, 1, 0]
  const spread = o.spread ?? 1
  const k = o.intensity ?? 1
  for (let j = 0; j < n; j++) {
    const i = p.next
    p.next = (p.next + 1) % SLOTS
    // Random direction around `dir` within the cone.
    let vx = Math.random() * 2 - 1
    let vy = Math.random() * 2 - 1
    let vz = Math.random() * 2 - 1
    const l = Math.hypot(vx, vy, vz) || 1
    vx = dir[0] * (1 - spread) + (vx / l) * spread
    vy = dir[1] * (1 - spread) + (vy / l) * spread
    vz = dir[2] * (1 - spread) + (vz / l) * spread
    const s = (o.speed ?? 6) * (0.45 + Math.random() * 0.75)
    position.array.set([x + (Math.random() - 0.5) * (o.jitter ?? 0), y + (Math.random() - 0.5) * (o.jitter ?? 0), z + (Math.random() - 0.5) * (o.jitter ?? 0)], i * 3)
    vel.array.set([vx * s, vy * s + (o.up ?? 0) * Math.random(), vz * s], i * 3)
    life.array.set([t, (o.life ?? 0.6) * (0.6 + Math.random() * 0.6), o.gravity ?? 9, o.drag ?? 1.5], i * 4)
    const col = Array.isArray(o.color) ? o.color[Math.floor(Math.random() * o.color.length)] : (o.color ?? '#ffd27a')
    tmpC.set(col).multiplyScalar(k)
    tint.array.set([tmpC.r, tmpC.g, tmpC.b], i * 3)
    size.array[i] = (o.size ?? 0.25) * (0.6 + Math.random() * 0.8)
    if (i < p.dirtyFrom) p.dirtyFrom = i
    if (i > p.dirtyTo) p.dirtyTo = i
  }
}

// 0..1 share of every emitter's particles that are drawn (graphics preset).
export function setParticleDensity(d) {
  density = d
  for (const e of emitters) e.points.geometry.setDrawRange(0, Math.max(1, Math.round(e.count * density)))
}

export function updateParticles(elapsed, viewportHeight) {
  shared.uTime.value = elapsed
  shared.uViewport.value = viewportHeight
  // Upload only the slots written since last frame.
  for (const p of Object.values(pools)) {
    if (p.dirtyTo < p.dirtyFrom) continue
    for (const a of Object.values(p.attrs)) {
      a.clearUpdateRanges()
      a.addUpdateRange(p.dirtyFrom * a.itemSize, (p.dirtyTo - p.dirtyFrom + 1) * a.itemSize)
      a.needsUpdate = true
    }
    p.dirtyFrom = SLOTS
    p.dirtyTo = -1
  }
}
