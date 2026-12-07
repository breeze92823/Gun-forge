import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three'
import { CHARACTER_COLORS } from '../config.js'
import { gunMesh, GUN_GLOW } from '../hub/guns.js'
import { avatarMuzzle, kickAvatarGun } from '../hub/shooting.js'
import { isFirstPerson } from '../modes.js'
import { burst } from '../fx/particles.js'

// The dungeon gun, seen and felt: the first-person viewmodel (the equipped gun in a blocky hand,
// bottom right, with idle bob, walk sway and recoil kick), the muzzle flash and the tracers.
// The shot itself (what it hits) is dungeon.js's job: fire(to) only draws it.
let scene = null
const vm = new Group() // follows the camera
const holder = new Group() // offset + bob + recoil inside vm
let gun = null
let gunKind = ''
let kick = 0
let bobT = 0

const tracers = []
const tracerGeo = new CylinderGeometry(0.035, 0.035, 1, 6, 1, true).rotateX(Math.PI / 2)
let flash = null
let flashLife = 0
let flashSize = 1
const muzzle = new Vector3()
const port = new Vector3()
const right = new Vector3()
const a = new Vector3()
const b = new Vector3()

export function installWeapon(s) {
  scene = s
  vm.add(holder)
  holder.position.set(0.26, -0.26, -0.62)
  holder.rotation.y = 0.1 // the barrel angles in toward the crosshair
  // The hand round the grip, and the sleeve running back off screen.
  const skin = new MeshStandardMaterial({ color: CHARACTER_COLORS.skin, roughness: 0.6 })
  const sleeve = new MeshStandardMaterial({ color: '#23263a', roughness: 0.8 })
  const hand = new Mesh(new BoxGeometry(0.09, 0.1, 0.14), skin)
  hand.position.set(0, -0.05, 0.02)
  const arm = new Mesh(new BoxGeometry(0.12, 0.12, 0.5), sleeve)
  arm.position.set(0.02, -0.1, 0.3)
  arm.rotation.x = 0.25
  holder.add(hand, arm)
  vm.visible = false
  scene.add(vm)
  for (let i = 0; i < 10; i++) {
    const m = new Mesh(tracerGeo, new MeshBasicMaterial({ color: '#ffe680', transparent: true, blending: AdditiveBlending, depthWrite: false }))
    m.visible = false
    m.frustumCulled = false
    scene.add(m)
    tracers.push({ m, from: new Vector3(), to: new Vector3(), t: 0, dur: 0, live: false })
  }
  flash = new Mesh(new SphereGeometry(0.12, 10, 8), new MeshBasicMaterial({ color: new Color('#fff1a0').multiplyScalar(4), transparent: true, blending: AdditiveBlending, depthWrite: false }))
  flash.visible = false
  scene.add(flash)
}

function setGun(kind) {
  if (kind === gunKind) return
  gunKind = kind
  if (gun) {
    gun.removeFromParent()
    gun.geometry.dispose()
  }
  gun = gunMesh(kind, 0.55)
  gun.rotation.y = Math.PI / 2 // barrel (+X) -> camera forward (-Z)
  gun.castShadow = false
  holder.add(gun)
}

// shown: dungeon + first person. speed: the player's ground speed (sway).
export function updateWeapon(dt, camera, shown, kind, speed) {
  vm.visible = shown && isFirstPerson()
  if (vm.visible) {
    setGun(kind)
    vm.position.copy(camera.position)
    vm.quaternion.copy(camera.quaternion)
    bobT += dt * (speed > 1 ? 9 : 1.6)
    const amp = speed > 1 ? 0.018 : 0.006
    kick = Math.max(0, kick - dt * 9)
    // Narrow (portrait) screens: the gun moves in so it stays on screen.
    const side = 0.26 * Math.min(1, Math.max(0.4, camera.aspect / 1.4))
    holder.position.set(side + Math.cos(bobT * 0.5) * amp, -0.26 + Math.abs(Math.sin(bobT * 0.5)) * amp - kick * 0.02, -0.62 + kick * 0.07)
    holder.rotation.x = kick * 0.22
  }
  for (const tr of tracers) {
    if (!tr.live) continue
    tr.t += dt
    const k = Math.min(1, tr.t / tr.dur)
    a.lerpVectors(tr.from, tr.to, k)
    b.lerpVectors(tr.from, tr.to, Math.max(0, k - 0.4))
    tr.m.position.lerpVectors(a, b, 0.5)
    tr.m.lookAt(a)
    tr.m.scale.set(1, 1, Math.max(0.01, a.distanceTo(b)))
    if (k >= 1) {
      tr.live = false
      tr.m.visible = false
    }
  }
  if (flashLife > 0) {
    flashLife -= dt
    flash.visible = flashLife > 0
    flash.scale.setScalar((0.7 + flashLife * 14) * flashSize)
  }
}

// The muzzle in world space: the viewmodel's in first person, the avatar's otherwise.
export function muzzleWorld(out) {
  if (vm.visible && gun) {
    vm.updateMatrixWorld(true)
    return gun.localToWorld(out.set(gun.userData.muzzle, 0.15, 0))
  }
  return avatarMuzzle(out)
}

// Draws one shot from the muzzle to `to` (world).
export function drawShot(to, kind) {
  const from = muzzleWorld(muzzle)
  if (!from) return
  kick = 1
  kickAvatarGun()
  const glow = GUN_GLOW[kind] ?? '#ffe680'
  const tr = tracers.find((t) => !t.live)
  if (tr) {
    tr.from.copy(from)
    tr.to.copy(to)
    tr.t = 0
    tr.dur = Math.max(0.02, from.distanceTo(to) / 160)
    tr.live = true
    tr.m.visible = true
    tr.m.material.color.set(glow).multiplyScalar(3)
  }
  flash.position.copy(from)
  flash.visible = true
  flashLife = 0.06
  flashSize = 0.8 + Math.random() * 0.7
  flash.rotation.z = Math.random() * Math.PI
  burst(from.x, from.y, from.z, { count: 6, speed: 3.5, spread: 0.5, life: 0.16, gravity: 0, size: 0.14, color: ['#fff1a0', glow, '#ffffff'], intensity: 3.5 })
  // A brass casing flicks out of the ejection port, up and to the right.
  if (vm.visible && gun) {
    gun.localToWorld(port.set(gun.userData.muzzle * 0.3, 0.06, 0))
    right.set(1, 0.9, 0.25).applyQuaternion(vm.quaternion).normalize()
    burst(port.x, port.y, port.z, { count: 1, speed: 3.2, spread: 0.12, dir: [right.x, right.y, right.z], life: 0.55, gravity: 16, drag: 0.5, size: 0.06, color: '#e8b84a', intensity: 1.6, sprite: 'dot' })
  }
}
