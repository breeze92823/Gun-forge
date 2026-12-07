import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { COMBAT, ECONOMY, RIG_HEIGHT, PLAYER_DIMS } from '../config.js'
import { player } from '../player.js'
import { lanes, hitLane } from './training.js'
import { gunMesh, GUN_GLOW } from './guns.js'
import { burst } from '../fx/particles.js'
import { addXp, boostValue, set, state, track } from '../state.js'
import { popWorld, toast, formatNum } from '../hud/hud.js'
import { shotDamage, trainGain, trainGunId } from '../meta/bonus.js'
import * as sfx from '../audio/sfx.js'

// Auto-fire at training dummies and the gun in the character's hand. (The yellow guide trail
// lives in guide.js and only shows during the tutorial.)
//
// Standing in an unlocked lane (between its entrance and the dummy) makes the
// character face the dummy and fire every COMBAT.fireInterval: a muzzle flash, a
// bright tracer that flies to the target, sparks + a squash/flash on impact, a
// floating damage number, Cash and XP.

// --- Gun in hand ---------------------------------------------------------------------
let gun = null
let body = null // the avatar root (gun parent)
let arm = null
let hand = null
let armRest = null
const aimQ = new Quaternion()
const tmpQ = new Quaternion()
const handPos = new Vector3()
const RIG_TO_M = PLAYER_DIMS.height / RIG_HEIGHT

// The gun hangs off the avatar root and is moved to the hand bone every frame,
// pointing along the character's forward axis: independent of how a rig's arm
// bones are oriented.
export function attachGun(avatar) {
  body = avatar ?? null
  const n = avatar?.nodes ?? {}
  arm = n.ArmR1 ?? null
  hand = n.ArmR2_leaf ?? n.ArmR2 ?? arm
  armRest = arm ? arm.quaternion.clone() : null
  equipGun(state.equipped)
}

// Put away while an emote has the arms.
export function showGun(on) {
  if (gun) gun.visible = on
}

export function equipGun(kind) {
  if (gun) {
    gun.removeFromParent()
    gun.geometry.dispose()
  }
  gun = gunMesh(kind, 1 / RIG_TO_M)
  gun.rotation.y = -Math.PI / 2 // barrel (+X) -> character forward (+Z)
  body?.add(gun)
}

// The avatar gun's muzzle in world space (third-person shots in the dungeon), or null.
export function avatarMuzzle(out) {
  if (!gun) return null
  gun.updateWorldMatrix(true, false)
  return gun.localToWorld(out.set(gun.userData.muzzle, 0.15, 0))
}
export const kickAvatarGun = () => (recoil = 1)

// After the animator has posed the rig: hold the gun arm straight out in front.
export function poseArm(dt, moving) {
  recoil = Math.max(0, recoil - dt * 10)
  holdGun({ body, arm, hand, armRest, gun }, dt, moving, recoil)
}
// The same for any character (multiplayer/remotes.js): { body, arm, hand, armRest, gun }.
export function holdGun(rig, dt, moving, kick = 0) {
  if (!rig.arm || !rig.armRest) return
  aimQ.setFromAxisAngle(_x, -1.45 + (moving ? Math.sin(performance.now() / 120) * 0.04 : 0))
  tmpQ.copy(aimQ).multiply(rig.armRest)
  rig.arm.quaternion.slerp(tmpQ, 1 - Math.exp(-dt * 30))
  if (rig.gun && rig.hand && rig.body) {
    rig.body.updateWorldMatrix(true, true)
    rig.hand.getWorldPosition(handPos)
    rig.body.worldToLocal(handPos)
    rig.gun.position.copy(handPos)
    rig.gun.position.y -= 0.15 / RIG_TO_M
    rig.gun.position.z -= (kick * 0.12) / RIG_TO_M
  }
}
const _x = new Vector3(1, 0, 0)
let recoil = 0

// --- Tracers -------------------------------------------------------------------------
const tracers = []
const tracerGeo = new CylinderGeometry(0.05, 0.05, 1, 6, 1, true).rotateX(Math.PI / 2)
const flashGeo = new SphereGeometry(0.22, 10, 8)
let flash = null
let flashLife = 0
function makeTracer(scene) {
  const m = new Mesh(tracerGeo, new MeshBasicMaterial({ color: new Color('#ffe680').multiplyScalar(3), transparent: true, blending: AdditiveBlending, depthWrite: false }))
  m.visible = false
  m.frustumCulled = false
  scene.add(m)
  return { m, from: new Vector3(), to: new Vector3(), t: 0, dur: 0, lane: null, dmg: 0, live: false }
}

let scene = null
export function installShooting(s) {
  scene = s
  for (let i = 0; i < 14; i++) tracers.push(makeTracer(s))
  // The other players' shots have their own pool, so a busy lane never starves yours.
  for (let i = 0; i < 24; i++) tracers.push({ ...makeTracer(s), remote: true })
  flash = new Mesh(flashGeo, new MeshBasicMaterial({ color: new Color('#fff1a0').multiplyScalar(4), transparent: true, blending: AdditiveBlending, depthWrite: false }))
  flash.visible = false
  s.add(flash)
}

// The lane a feet position stands in (between its entrance and the dummy), or null.
function laneAt(p, usable = () => true) {
  for (const l of lanes) {
    if (!usable(l)) continue
    if (Math.abs(p.y - l.y) > 2.5) continue
    if (Math.abs(p.x - l.x) > l.w / 2 - 0.2) continue
    if (p.z > l.z1 + 1.5 || p.z < l.dummyZ + 2) continue
    if (l.z1 - l.dummyZ > COMBAT.range + 2) continue
    return l
  }
  return null
}
const targetLane = () => laneAt(player.position, (l) => state.lanes[l.index])

const muzzle = new Vector3()
const aim = new Vector3()
let cooldown = 0
let hits = 0
let trainCarry = 0
export const training = { hits: 0 } // training hits this session (the tutorial's 'train' step)

export function updateShooting(dt) {
  if (!scene) return
  const lane = targetLane()
  const speed = Math.hypot(player.velocity.x, player.velocity.z)
  if (lane) {
    // Face the dummy (only when not walking, so movement still steers).
    const want = Math.atan2(lane.x - player.position.x, lane.dummyZ - player.position.z)
    if (speed < 1.5) {
      let d = want - player.facing
      d = Math.atan2(Math.sin(d), Math.cos(d))
      player.facing += d * Math.min(1, dt * 12)
    }
    cooldown -= dt
    if (cooldown <= 0) {
      cooldown = COMBAT.fireInterval
      fire(lane)
    }
  } else cooldown = Math.min(cooldown, 0.1)

  // Tracers fly to their target; impact on arrival.
  for (const tr of tracers) {
    if (!tr.live) continue
    tr.t += dt
    const k = Math.min(1, tr.t / tr.dur)
    const head = aim.lerpVectors(tr.from, tr.to, k)
    const tailK = Math.max(0, k - 0.35)
    const tail = muzzle.lerpVectors(tr.from, tr.to, tailK)
    tr.m.position.lerpVectors(head, tail, 0.5)
    tr.m.lookAt(head)
    tr.m.scale.set(1, 1, Math.max(0.01, head.distanceTo(tail)))
    if (k >= 1) {
      tr.live = false
      tr.m.visible = false
      impact(tr)
    }
  }
  if (flashLife > 0) {
    flashLife -= dt
    flash.visible = flashLife > 0
    flash.scale.setScalar(0.6 + flashLife * 12)
  }
}

// Sends a tracer from a held gun's muzzle (left in `muzzle`) at the lane's dummy.
function shoot(tr, from, lane, glow) {
  from.updateWorldMatrix(true, false)
  from.localToWorld(muzzle.set(from.userData.muzzle, 0.15, 0))
  const c = lane.creature
  tr.from.copy(muzzle)
  tr.to.set(lane.x + (Math.random() - 0.5) * 0.8, lane.y + 0.44 + c.height + (Math.random() - 0.5) * 0.8, lane.dummyZ + 0.6)
  tr.t = 0
  tr.dur = tr.from.distanceTo(tr.to) / COMBAT.tracerSpeed
  tr.lane = lane
  tr.live = true
  tr.m.visible = true
  tr.m.material.color.set(glow).multiplyScalar(3)
  burst(muzzle.x, muzzle.y, muzzle.z, { count: 5, speed: 3, spread: 0.6, life: 0.18, gravity: 0, size: 0.18, color: ['#fff1a0', glow], intensity: 3 })
}
const glowOf = (kind) => (Object.hasOwn(GUN_GLOW, kind) ? GUN_GLOW[kind] : '#ffe680')

function fire(lane) {
  if (!gun) return
  const tr = tracers.find((t) => !t.live && !t.remote)
  if (!tr) return
  shoot(tr, gun, lane, glowOf(trainGunId()))
  tr.dmg = Math.round(shotDamage('train'))
  flash.position.copy(muzzle)
  flash.visible = true
  flashLife = 0.06
  recoil = 1
  sfx.gunshot(trainGunId())
}

// Another player's auto-fire (multiplayer/remotes.js): it follows from where they stand, so nothing
// is sent over the network. Only looks and sound. True when a shot went off.
export function remoteFire(feet, held, kind) {
  const lane = laneAt(feet)
  const tr = lane && tracers.find((t) => !t.live && t.remote)
  if (!tr) return false
  shoot(tr, held, lane, glowOf(kind))
  sfx.remoteGunshot(muzzle.x, muzzle.z)
  return true
}

function impact(tr) {
  const l = tr.lane
  const { x, y, z } = tr.to
  hitLane(l)
  burst(x, y, z, { count: tr.remote ? 7 : 14, speed: 7, dir: [0, 0.3, 1], spread: 0.8, life: 0.45, gravity: 12, drag: 2, size: 0.22, color: ['#fff1a0', '#ffb02e', '#ffffff'], intensity: 3 })
  if (tr.remote) return
  burst(x, y, z, { count: 3, speed: 1.2, spread: 1, life: 0.5, gravity: -1, size: 0.9, color: '#ffffff', intensity: 0.6, sprite: 'puff' })
  // Training: each hit grows your base Damage by lane power x (1 + Training Boost); the
  // fraction carries over so small boosts still count.
  trainCarry += ECONOMY.trainPerHit * trainGain(l.power) // rebirth pads, Training Boost, the Train gun
  const gain = Math.floor(trainCarry)
  trainCarry -= gain
  training.hits++
  track('train')
  if (gain > 0) {
    set('damage', state.damage + gain)
    // "+N" damage pops scattered around the dummy and the player, like sparks of power.
    const p = player.renderPosition
    const near = Math.random() < 0.5
    popWorld(near ? p.x + (Math.random() - 0.5) * 3 : x + (Math.random() - 0.5) * 2, (near ? p.y + 2 : y + 0.6) + Math.random(), near ? p.z + (Math.random() - 0.5) * 3 : z, `+${formatNum(gain)}`, 'train', 1.0)
  }
  if (++hits % 4 === 0) sfx.coin(1)
  sfx.hit(x, z, l.power)
  if (addXp(1)) {
    sfx.levelUp()
    toast(`Level ${state.level}!`, 'good')
    const p = player.renderPosition
    popWorld(p.x, p.y + 3.2, p.z, 'LEVEL UP!', 'lvl', 1.4)
    burst(p.x, p.y + 1, p.z, { count: 90, speed: 8, up: 5, spread: 1, life: 1.4, gravity: 9, size: 0.35, color: ['#ffd21f', '#ffffff', '#ff9a2a', '#9cff3a'], intensity: 2.6 })
  }
}
