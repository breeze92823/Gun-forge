import { AdditiveBlending, BoxGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, RingGeometry, Vector3 } from 'three'

// Combat feel for the dungeon, all in one place:
//  - debris(): an enemy bursts into tumbling, bouncing toy bricks in its own colours
//    (one InstancedMesh, pooled);
//  - shockwave(): a flat glowing ring racing out along the ground;
//  - shake() / punch(): camera trauma (position jitter + roll) and an FOV kick, applied after the
//    camera has been placed each frame (applyCamera);
//  - hitmarker() / killmarker(): the X flash on the crosshair; streak(): DOUBLE KILL... callouts;
//  - flash(): a full-screen tint blink (boss kills, crits).
// The DOM bits live in their own fixed layer with their own CSS (no shared HUD files touched).
const MAX = 220 // debris chunks alive at once
const GROUND = 0.14 // the tile path's top
let mesh = null
const chunks = []
let nextChunk = 0
const rings = []
const m4 = new Matrix4()
const q = new Quaternion()
const scl = new Vector3()
const col = new Color()

let layer = null
let marker = null
let streakEl = null
let flashEl = null
let streakTimer = 0

const CSS = `
.jz { position: fixed; inset: 0; pointer-events: none; z-index: 21; font-family: 'Fredoka', 'Arial Black', system-ui, sans-serif; --u: clamp(0.5px, 0.118vmin, 1.2px); }
.jz-mark { position: absolute; left: 50%; top: 50%; width: calc(var(--u) * 64); height: calc(var(--u) * 64); transform: translate(-50%, -50%) scale(0.6); opacity: 0; }
.jz-mark i { position: absolute; left: 50%; top: 50%; width: calc(var(--u) * 20); height: calc(var(--u) * 5); background: #fff; border-radius: 3px; box-shadow: 0 0 0 calc(var(--u) * 2) #10142b; }
.jz-mark i:nth-child(1) { transform: translate(-50%, -50%) rotate(45deg) translateX(calc(var(--u) * -20)); }
.jz-mark i:nth-child(2) { transform: translate(-50%, -50%) rotate(-45deg) translateX(calc(var(--u) * -20)); }
.jz-mark i:nth-child(3) { transform: translate(-50%, -50%) rotate(45deg) translateX(calc(var(--u) * 20)); }
.jz-mark i:nth-child(4) { transform: translate(-50%, -50%) rotate(-45deg) translateX(calc(var(--u) * 20)); }
.jz-mark.hit { animation: jz-hit 0.16s ease-out; }
.jz-mark.crit i { background: #ffd21f; }
.jz-mark.kill { animation: jz-kill 0.42s ease-out; }
.jz-mark.kill i { background: #ff2b3b; width: calc(var(--u) * 28); height: calc(var(--u) * 7); }
@keyframes jz-hit { 0% { opacity: 1; transform: translate(-50%, -50%) scale(1.15); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(0.85); } }
@keyframes jz-kill { 0% { opacity: 1; transform: translate(-50%, -50%) scale(1.6) rotate(0deg); } 40% { opacity: 1; transform: translate(-50%, -50%) scale(1.1) rotate(8deg); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1.3) rotate(12deg); } }
.jz-streak { position: absolute; left: 50%; top: 64%; transform: translate(-50%, -50%); text-align: center; opacity: 0; white-space: nowrap; }
.jz-streak b { display: block; font-size: calc(var(--u) * 64); font-weight: 700; color: #ffd21f; letter-spacing: 0.02em; }
.jz-streak small { display: block; font-size: calc(var(--u) * 30); font-weight: 700; color: #fff; }
.jz-streak.lv3 b { color: #ff8a1a; } .jz-streak.lv4 b { color: #ff3b5a; } .jz-streak.lv5 b { color: #c04aff; }
.jz-streak.show { animation: jz-streak 1.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) forwards; }
@keyframes jz-streak { 0% { opacity: 0; transform: translate(-50%, -50%) scale(2.2) rotate(-6deg); } 12% { opacity: 1; transform: translate(-50%, -50%) scale(0.92) rotate(2deg); } 20% { transform: translate(-50%, -50%) scale(1.05) rotate(0deg); } 75% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -60%) scale(0.9); } }
.jz-flash { position: absolute; inset: 0; opacity: 0; background: radial-gradient(circle, rgba(255,255,255,0) 30%, var(--c, #fff) 120%); }
.jz-flash.on { animation: jz-flash 0.35s ease-out; }
@keyframes jz-flash { 0% { opacity: 0.85; } 100% { opacity: 0; } }
.pop.crit { color: #ffd21f; font-size: calc(var(--u) * 50); }
.pop.crit::after { content: '!'; }
.pop.hitn { color: #fff; }
.pop.boss { color: #ff6a8a; font-size: calc(var(--u) * 44); }
.pop.ore { font-size: calc(var(--u) * 32); }
@media (prefers-reduced-motion: reduce) { .jz-streak.show { animation-duration: 0.9s; } }
`

export function installJuice(scene) {
  // Debris: unit cubes, scaled per chunk; standard material so they are lit like the enemies.
  mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.55 }), MAX)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.castShadow = true
  mesh.frustumCulled = false
  for (let i = 0; i < MAX; i++) {
    chunks.push({ live: false, p: new Vector3(), v: new Vector3(), axis: new Vector3(0, 1, 0), angle: 0, spin: 0, s: 0.2, t: 0, life: 1 })
    mesh.setMatrixAt(i, m4.makeScale(0, 0, 0))
    mesh.setColorAt(i, col.set('#ffffff'))
  }
  scene.add(mesh)
  // Shockwave rings.
  const ringGeo = new RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2)
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }))
    m.visible = false
    m.renderOrder = 4
    scene.add(m)
    rings.push({ m, t: 0, life: 0.5, r: 6, live: false, base: new Color() })
  }
  // DOM.
  const style = document.createElement('style')
  style.textContent = CSS
  document.head.appendChild(style)
  layer = document.createElement('div')
  layer.className = 'jz'
  marker = document.createElement('div')
  marker.className = 'jz-mark'
  marker.innerHTML = '<i></i><i></i><i></i><i></i>'
  streakEl = document.createElement('div')
  streakEl.className = 'jz-streak outline'
  flashEl = document.createElement('div')
  flashEl.className = 'jz-flash'
  layer.append(flashEl, marker, streakEl)
  document.body.appendChild(layer)
}

// An enemy bursts into bricks. colors: the enemy's palette; scale: its size; power: 0..1 extra
// violence (bosses, crits).
export function debris(x, y, z, colors, { scale = 1, count = 18, power = 0, dirX = 0, dirZ = 0 } = {}) {
  if (!mesh) return
  for (let n = 0; n < count; n++) {
    const c = chunks[nextChunk]
    const i = nextChunk
    nextChunk = (nextChunk + 1) % MAX
    c.live = true
    c.t = 0
    c.life = 1.6 + Math.random() * 0.9
    c.s = (0.16 + Math.random() * 0.26) * scale
    c.p.set(x + (Math.random() - 0.5) * 0.9 * scale, y + (Math.random() - 0.3) * 1.6 * scale, z + (Math.random() - 0.5) * 0.9 * scale)
    const sp = (4 + Math.random() * 6) * (1 + power * 0.8)
    const a = Math.random() * Math.PI * 2
    c.v.set(Math.cos(a) * sp * 0.7 + dirX * 4, 3 + Math.random() * 7 * (1 + power * 0.5), Math.sin(a) * sp * 0.7 + dirZ * 4)
    c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    c.angle = Math.random() * 6
    c.spin = (Math.random() * 2 - 1) * 14
    mesh.setColorAt(i, col.set(colors[n % colors.length]))
  }
  mesh.instanceColor.needsUpdate = true
}

export function shockwave(x, z, { color = '#ffffff', radius = 6, life = 0.5, intensity = 2.5 } = {}) {
  const r = rings.find((q) => !q.live) ?? rings.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b))
  r.live = true
  r.t = 0
  r.life = life
  r.r = radius
  r.base.set(color).multiplyScalar(intensity)
  r.m.position.set(x, GROUND + 0.05, z)
  r.m.visible = true
}

// --- Camera trauma -------------------------------------------------------------------------
let trauma = 0
let fovKick = 0
let shakeT = 0
export function shake(amount) {
  trauma = Math.min(1, trauma + amount)
}
export function punch(degrees) {
  fovKick = Math.min(14, fovKick + degrees)
}
// After the camera has been placed for this frame.
export function applyCamera(camera, dt) {
  shakeT += dt
  if (trauma > 0.001) {
    const k = trauma * trauma
    const n = (f, o) => Math.sin(shakeT * f + o) * 0.6 + Math.sin(shakeT * f * 2.3 + o * 1.7) * 0.4
    camera.position.x += n(47, 0) * 0.22 * k
    camera.position.y += n(53, 2) * 0.18 * k
    camera.position.z += n(41, 4) * 0.22 * k
    camera.rotateZ(n(37, 6) * 0.05 * k)
    trauma = Math.max(0, trauma - dt * 2.2)
  }
  if (fovKick > 0.01) {
    camera.fov += fovKick
    camera.updateProjectionMatrix()
    fovKick = Math.max(0, fovKick - dt * (6 + fovKick * 9))
  }
}

// --- DOM feedback ----------------------------------------------------------------------------
function restart(node, cls) {
  node.classList.remove(cls)
  void node.offsetWidth
  node.classList.add(cls)
}
export function hitmarker(crit = false) {
  if (!marker) return
  marker.classList.remove('kill')
  marker.classList.toggle('crit', crit)
  restart(marker, 'hit')
}
export function killmarker() {
  if (!marker) return
  marker.classList.remove('hit', 'crit')
  restart(marker, 'kill')
}
const CALLOUTS = ['', '', 'DOUBLE KILL!', 'TRIPLE KILL!', 'QUAD KILL!', 'RAMPAGE!', 'UNSTOPPABLE!']
// n kills chained: shows the callout from 2 up. Returns true if one was shown.
export function streak(n) {
  if (!streakEl || n < 2) return false
  const text = CALLOUTS[Math.min(CALLOUTS.length - 1, n)]
  streakEl.className = `jz-streak outline lv${Math.min(5, n)}`
  streakEl.innerHTML = `<b>${text}</b><small>x${n} STREAK</small>`
  restart(streakEl, 'show')
  clearTimeout(streakTimer)
  streakTimer = setTimeout(() => streakEl.classList.remove('show'), 1600)
  return true
}
export function callout(title, sub = '', lv = 5) {
  if (!streakEl) return
  streakEl.className = `jz-streak outline lv${lv}`
  streakEl.innerHTML = `<b>${title}</b>${sub ? `<small>${sub}</small>` : ''}`
  restart(streakEl, 'show')
  clearTimeout(streakTimer)
  streakTimer = setTimeout(() => streakEl.classList.remove('show'), 1600)
}
export function flash(color = '#ffffff') {
  if (!flashEl) return
  flashEl.style.setProperty('--c', color)
  restart(flashEl, 'on')
}

// --- Frame -----------------------------------------------------------------------------------
export function updateJuice(dt) {
  if (!mesh) return
  let any = false
  for (let i = 0; i < MAX; i++) {
    const c = chunks[i]
    if (!c.live) continue
    any = true
    c.t += dt
    if (c.t >= c.life) {
      c.live = false
      mesh.setMatrixAt(i, m4.makeScale(0, 0, 0))
      continue
    }
    c.v.y -= 24 * dt
    c.p.addScaledVector(c.v, dt)
    const floor = GROUND + c.s * 0.5
    if (c.p.y < floor) {
      c.p.y = floor
      if (c.v.y < -1.5) {
        c.v.y *= -0.38 // bounce
        c.v.x *= 0.6
        c.v.z *= 0.6
        c.spin *= 0.6
      } else {
        c.v.set(c.v.x * 0.85, 0, c.v.z * 0.85)
        c.spin *= 0.85
      }
    }
    c.angle += c.spin * dt
    const shrink = c.t > c.life - 0.35 ? (c.life - c.t) / 0.35 : 1
    q.setFromAxisAngle(c.axis, c.angle)
    scl.setScalar(c.s * shrink)
    mesh.setMatrixAt(i, m4.compose(c.p, q, scl))
  }
  if (any) mesh.instanceMatrix.needsUpdate = true
  for (const r of rings) {
    if (!r.live) continue
    r.t += dt
    const k = r.t / r.life
    if (k >= 1) {
      r.live = false
      r.m.visible = false
      continue
    }
    const e = 1 - (1 - k) * (1 - k) * (1 - k)
    r.m.scale.setScalar(0.3 + e * r.r)
    r.m.material.color.copy(r.base).multiplyScalar(1 - k)
  }
}
