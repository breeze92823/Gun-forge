// Draws the room's other players in the hub from the roster (backend WorldState): their avatar with
// its walk cycle, gun, shots in the training lanes, armor, aura, pets, name and title. Only players in the hub and within
// PRESENCE.range are drawn. Everything in the roster came from another client, so ids are looked up
// in this game's own catalogs and avatar links are limited to Bloxity.
import { Group } from 'three'
import { AURAS, COARSE_POINTER, COMBAT, DEV_MODE, PLAYER_DIMS, PRESENCE, RIG_HEIGHT, TITLES } from '../config.js'
import { net } from '../net.js'
import { label } from '../propkit.js'
import { removeEmitter } from '../fx/particles.js'
import { buildDefaultCharacter } from '../avatar/character.js'
import { buildLook, headLift } from '../platform/look.js'
import { makeEmotePlayer } from '../platform/emotes.js'
import { disposeAnimator, makeAnimator } from '../avatar/animator.js'
import { gunMesh } from '../hub/guns.js'
import { holdGun, remoteFire } from '../hub/shooting.js'
import { forgedMesh } from '../forge/models.js'
import { auraEmitter, wearChest, wearHelmet } from '../meta/gear.js'
import { PET, petMesh } from '../meta/models.js'

const RIG_TO_M = PLAYER_DIMS.height / RIG_HEIGHT
const SLOT_ID = /^[A-Za-z0-9_-]{1,40}$/

let root = null
const remotes = new Map() // sessionId -> remote

const disposeTree = (o) => {
  if (!o) return
  o.removeFromParent()
  o.traverse((c) => {
    c.geometry?.dispose()
    c.material?.dispose?.()
  })
}
const disposeLabel = (s) => {
  if (!s) return
  s.removeFromParent()
  s.material.map?.dispose()
  s.material.dispose()
}

// The sender's Bloxity look, keeping only plain item ids and a Bloxity skin link.
function parseLook(json) {
  try {
    const raw = JSON.parse(json)
    const equipped = {}
    for (const [k, v] of Object.entries(raw.equipped ?? {})) {
      if (k.endsWith('Id') && (typeof v === 'number' || (typeof v === 'string' && SLOT_ID.test(v)))) equipped[k] = v
    }
    let skin = null
    if (typeof raw.skin === 'string') {
      const url = new URL(raw.skin)
      if (url.protocol === 'https:' && (url.hostname === 'bloxity.io' || url.hostname.endsWith('.bloxity.io'))) skin = url.href
    }
    const outfitKey = typeof raw.outfitKey === 'string' && /^[A-Za-z0-9_.-]{1,600}$/.test(raw.outfitKey) ? raw.outfitKey : ''
    return { equipped, proportions: raw.proportions, skin, outfitKey }
  } catch {
    return null
  }
}

function heldGun(look) {
  const scale = 1 / RIG_TO_M
  if (!look.startsWith('f:')) return gunMesh(SLOT_ID.test(look) && !look.startsWith('_') && !look.startsWith('f-') ? look : 'starter', scale)
  const [, t, r, o, s] = look.split(':')
  return forgedMesh({ t, r: Math.max(0, Math.min(6, Math.floor(Number(r)) || 0)), o, s: Number(s) || 1 }, scale)
}

// (Re)dresses a remote on a new character: on first sight and when its Bloxity look changes.
async function loadCharacter(r, json) {
  r.avatarJson = json
  const mine = ++r.generation
  const look = await buildLook(json && !DEV_MODE ? parseLook(json) : null)
  if (r.gone || mine !== r.generation) return look.dispose()
  r.disposeLook?.()
  r.disposeLook = look.dispose
  setBody(r, look.body)
}

function setBody(r, body) {
  disposeAnimator(r.animator)
  disposeTree(r.rig.gun)
  disposeTree(r.helm)
  disposeTree(r.chest)
  r.body?.removeFromParent()
  r.body = body
  r.turner.add(body)
  // Capture the arm at rest, before the animator moves it.
  const n = body.nodes ?? {}
  const arm = n.ArmR1 ?? null
  r.rig = { body, arm, hand: n.ArmR2_leaf ?? n.ArmR2 ?? arm, armRest: arm ? arm.quaternion.clone() : null, gun: null }
  r.helm = r.chest = null
  r.worn = {} // everything goes on the new body again
  r.animator = makeAnimator(body)
}

// What the character itself wears.
function dress(r, p) {
  const w = r.worn
  if (w.gun !== p.gun) {
    w.gun = p.gun
    disposeTree(r.rig.gun)
    r.rig.gun = p.gun ? heldGun(p.gun) : null
    if (r.rig.gun) {
      r.rig.gun.rotation.y = -Math.PI / 2 // barrel (+X) -> character forward (+Z)
      r.body.add(r.rig.gun)
    }
  }
  if (w.helmet !== p.helmet) {
    w.helmet = p.helmet
    disposeTree(r.helm)
    r.helm = wearHelmet(r.body.nodes ?? {}, p.helmet)
  }
  if (w.chest !== p.chest) {
    w.chest = p.chest
    disposeTree(r.chest)
    r.chest = wearChest(r.body.nodes ?? {}, p.chest)
  }
}

// Name, title, aura and pets live outside the character, so a new look keeps them.
function decorate(r, p) {
  if (r.name !== p.username) {
    r.name = p.username
    disposeLabel(r.nameTag)
    r.nameTag = label(p.username.slice(0, 20) || 'Player', 0.62, { color: '#ffffff', outline: '#10142b' })
    r.group.add(r.nameTag)
  }
  if (r.title !== p.title) {
    r.title = p.title
    disposeLabel(r.titleTag)
    r.titleTag = null
    const t = TITLES.find((x) => x.id === p.title)
    if (t && t.id !== 'rookie') {
      r.titleTag = label(t.name, 0.5, { color: t.color, outline: '#10142b' })
      r.group.add(r.titleTag)
    }
  }
  const lift = headLift(r.body) // an uploaded character can be taller
  r.group.userData.lift = lift
  r.nameTag.position.y = (r.titleTag ? 2.6 : 2.25) + lift // just over the head, above a title
  if (r.titleTag) r.titleTag.position.y = 2.2 + lift
  if (r.aura !== p.aura) {
    r.aura = p.aura
    if (r.auraFx) removeEmitter(r.auraFx)
    const a = AURAS.find((x) => x.id === p.aura)
    r.auraFx = a ? auraEmitter(r.group, a) : null
  }
  if (r.petList !== p.pets) {
    r.petList = p.pets
    r.pets.forEach(disposeTree)
    const kinds = p.pets.split(',').filter((k) => Object.hasOwn(PET, k))
    r.pets = kinds.map((k, i) => {
      const g = petMesh(PET[k])
      g.scale.setScalar(0.85)
      // An arc behind the owner (the turner carries them round with the heading).
      const a = Math.PI + (kinds.length === 1 ? 0 : (i / (kinds.length - 1) - 0.5) * 1.6)
      g.position.set(Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2)
      r.turner.add(g)
      return g
    })
  }
}

function place(r, p) {
  r.group.position.set(p.x, p.y, p.z)
  r.turner.rotation.y = p.yaw
}

function create(p) {
  const group = new Group() // position: labels and aura
  const turner = new Group() // heading: the character and pets
  group.add(turner)
  root.add(group)
  const r = { group, turner, body: null, rig: { gun: null }, worn: {}, pets: [], generation: 0, avatarJson: null, animator: null, phase: Math.random() * 6, uid: '', emote: makeEmotePlayer(), emoteKey: '', cooldown: Math.random() * COMBAT.fireInterval, recoil: 0 }
  place(r, p)
  setBody(r, buildDefaultCharacter()) // visible at once; the real rig swaps in
  loadCharacter(r, p.avatar)
  return r
}

function remove(id) {
  const r = remotes.get(id)
  r.gone = true
  r.disposeLook?.()
  disposeAnimator(r.animator)
  disposeTree(r.rig.gun)
  disposeTree(r.helm)
  disposeTree(r.chest)
  r.pets.forEach(disposeTree)
  if (r.auraFx) removeEmitter(r.auraFx)
  disposeLabel(r.nameTag)
  disposeLabel(r.titleTag)
  r.group.removeFromParent()
  remotes.delete(id)
}

function update(r, p, dt) {
  const at = r.group.position
  // Back in view, or a teleport: appear there instead of sliding across the map.
  if (!r.group.visible || Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) > 8) place(r, p)
  r.group.visible = true
  if (r.avatarJson !== p.avatar) loadCharacter(r, p.avatar)
  const k = 1 - Math.exp(-dt * 12)
  const rise = (p.y - at.y) * k
  at.x += (p.x - at.x) * k
  at.y += rise
  at.z += (p.z - at.z) * k
  const turn = Math.atan2(Math.sin(p.yaw - r.turner.rotation.y), Math.cos(p.yaw - r.turner.rotation.y))
  r.turner.rotation.y += turn * k
  r.uid = p.uid
  decorate(r, p)
  dress(r, p)
  const vy = dt > 0 ? rise / dt : 0
  r.animator?.update(dt, { grounded: Math.abs(vy) < 5, speed: p.speed, verticalVelocity: vy, turn: 0 })
  if (r.emoteKey !== p.emote) {
    r.emoteKey = p.emote
    if (p.emote) r.emote.play(p.emote.split(':')[0])
    else r.emote.stop()
  }
  if (p.speed > 0.5) r.emote.stop()
  const emoting = r.emote.update(r.body, dt)
  if (r.rig.gun) r.rig.gun.visible = !emoting
  r.recoil = Math.max(0, r.recoil - dt * 10)
  if (!emoting) holdGun(r.rig, dt, p.speed > 1, r.recoil)
  // Auto-fire while they stand in a training lane, at the same rate as yours.
  r.cooldown = Math.max(0, r.cooldown - dt)
  if (!emoting && r.rig.gun && r.cooldown === 0 && remoteFire(at, r.rig.gun, p.gun)) {
    r.cooldown = COMBAT.fireInterval
    r.recoil = 1
  }
  r.phase += dt * (p.speed > 1 ? 12 : 3)
  const hop = p.speed > 1 ? Math.abs(Math.sin(r.phase)) * 0.35 : Math.sin(r.phase) * 0.05 + 0.05
  for (const pet of r.pets) pet.position.y = hop
}

// A drawn player's root object by Boxity account id (for chat bubbles), or null.
export function remoteRoot(uid) {
  for (const r of remotes.values()) if (uid && r.uid === uid && r.group.visible) return r.group
  return null
}

export function installRemotes(scene) {
  root = new Group()
  root.name = 'remotes'
  scene.add(root)
}

// `me`: the local player's feet position.
export function updateRemotes(dt, me) {
  const players = net.connected ? net.room?.state?.players : null
  for (const id of remotes.keys()) if (!players?.get(id)) remove(id)
  players?.forEach((p, id) => {
    if (id === net.room.sessionId) return
    let r = remotes.get(id)
    if (p.area !== 'hub' || Math.hypot(p.x - me.x, p.z - me.z) >= (COARSE_POINTER ? PRESENCE.rangeTouch : PRESENCE.range)) {
      if (r) r.group.visible = false
      return
    }
    try {
      if (!r) remotes.set(id, (r = create(p)))
      update(r, p, dt)
    } catch (err) {
      console.warn('[remotes] could not draw a player', err)
    }
  })
}
