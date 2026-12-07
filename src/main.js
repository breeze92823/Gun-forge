import { NeutralToneMapping, Clock, Group, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { AUDIO, CAMERA, graphicsPreset, RENDER } from './config.js'
import * as bloxity from './bloxity.js'
import { install as installInput, onKey } from './input.js'
import { installTouch } from './touch.js'
import { createPlayerBody, interpolate as interpolatePlayer, player, resetPlayer, respawn } from './player.js'
import { setCameraSensitivity, syncYawToPlayer, update as updateCamera } from './camera.js'
import { onModeChanged, toggleMode } from './modes.js'
import { bodyCount, initPhysics, stepPhysics } from './physics.js'
import { createLighting } from './lighting.js'
import { addClouds } from './world.js'
import { buildHub } from './hub/index.js'
import { uTime } from './fx/shaders.js'
import { initBursts, setParticleDensity, updateParticles } from './fx/particles.js'
import { createPostFx } from './postfx.js'
import { setNeonBloom } from './propkit.js'
import { buildDefaultCharacter } from './avatar/character.js'
import { applyProportions } from './avatar/loader.js'
import { installPlatform, updatePlatform } from './platform/index.js'
import { adBreak } from './platform/ads.js'
import { myEmote } from './platform/emotes.js'
import { buildLook, headLift, outfitKey } from './platform/look.js'
import { disposeAnimator, makeAnimator } from './avatar/animator.js'
import { installAudio, setMuted, setVolume } from './audio/core.js'
import { updateAmbience } from './audio/ambience.js'
import * as sfx from './audio/sfx.js'
import { installHud, updateHud } from './hud/hud.js'
import { installInteract, updateInteract } from './hub/interact.js'
import { attachGun, equipGun, installShooting, poseArm, showGun, updateShooting } from './hub/shooting.js'
import { addPlaytime, onChange, set, state } from './state.js'
import { burst } from './fx/particles.js'
import { initNet, onServer } from './net.js'
import { installSaveBadge } from './savebadge.js'
import { installPresence, updatePresence } from './multiplayer/presence.js'
import { installRemotes, updateRemotes } from './multiplayer/remotes.js'
import { installGuide, updateGuide } from './guide.js'
import { tutorialGuide } from './tutorial.js'
import { createDungeon } from './dungeon/dungeon.js'
import { forgeOpen, installForge, updateForge } from './forge/index.js'
import { installShop } from './shop/index.js'
import { installCoach, updateCoach } from './coach.js'
import { installMeta, setGearAvatar, updateMeta } from './meta/index.js'
import { trainGunId } from './meta/bonus.js'
import { setCameraLabel, setObjective, toast } from './hud/hud.js'

// Boot order: Bloxity SDK -> renderer -> Rapier (async wasm) -> ground + sky + lighting,
// player body -> avatar (async, swaps in when ready) -> loop. The SDK is optional at every step.
let lighting = null
let renderer = null
let postfx = null
let quality = null

// Settings come from the portal's settings menu (or their defaults offline).
function applySetting(key, value) {
  if (key === 'camera_sensitivity') setCameraSensitivity(value)
  else if (key === 'fullscreen') bloxity.requestFullscreen(value)
  else if (key === 'master_volume') setVolume((AUDIO.volume * value) / 80) // 80 = the portal's default
  else if (key === 'graphics_quality' && renderer) {
    quality = value
    const next = graphicsPreset(value)
    setParticleDensity(next.particles)
    renderer.shadowMap.enabled = next.shadows
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, next.dpr))
    lighting?.setShadows(next)
    postfx?.configure(next)
    setNeonBloom(next.bloom)
    postfx?.setSize(window.innerWidth, window.innerHeight)
  }
}
bloxity.onSetting(applySetting)
bloxity.init()

// --- Renderer ---------------------------------------------------------------
const preset = graphicsPreset(bloxity.settings.graphics_quality)
renderer = new WebGLRenderer({ antialias: preset.antialias, powerPreference: 'high-performance' })
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = NeutralToneMapping
renderer.toneMappingExposure = RENDER.exposure
renderer.shadowMap.enabled = preset.shadows
renderer.shadowMap.type = PCFSoftShadowMap
renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.dpr))
document.body.appendChild(renderer.domElement)
installInput(() => bloxity.showMenu(), renderer.domElement) // Esc opens the portal menu

const scene = new Scene()
const camera = new PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far)
postfx = createPostFx(renderer, scene, camera)
postfx.configure(preset)

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight)
  postfx.setSize(window.innerWidth, window.innerHeight)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)
resize()

for (const key of Object.keys(bloxity.settings)) applySetting(key, bloxity.settings[key])

// --- Physics + ground + sky --------------------------------------------------
bloxity.loadingStep('Starting physics')
await initPhysics()

let dungeon = null
// Progress comes from, and goes to, the server only (net.js).
installPresence({ inDungeon: () => !!dungeon?.active }) // before the first join
onServer('replaced', () => toast('Your account is open in another tab: online features are off here', 'bad', 6))
initNet()
installSaveBadge()

lighting = createLighting(scene, renderer, preset)
addClouds(scene)
initBursts(scene)
setParticleDensity(preset.particles)
installAudio()
const platformMenu = bloxity.isEmbedded()
if (platformMenu) setMuted(false) // no mute button in there: the portal's volume rules
const equip = (kind) => {
  if (state.equipped !== kind) set('equipped', kind)
  equipGun(kind)
  sfx.purchase()
}
installHud({
  platformMenu,
  onEquip: equipGun,
  onBack: () => dungeon?.leave('back'),
  onCam: () => toggleMode(),
  getQuality: () => quality ?? bloxity.settings.graphics_quality,
  setQuality: (q) => {
    perf.steps = 2 // the player chose: no more automatic changes
    applySetting('graphics_quality', q)
  },
})
installInteract()
const hub = buildHub(scene, { equip })
installShooting(scene)
installForge(scene, { onEquip: equipGun })
installShop({ farmEnabled: () => !dungeon?.active && !forgeOpen() })
installCoach()
installGuide(scene)
installRemotes(scene)
dungeon = createDungeon(scene, { gate: hub.gate })
const gateSpot = { x: hub.gate.x - 2.5, y: 0, z: hub.gate.z }
// The avatar holds the Train gun in the hub and the Fight gun in the dungeon (meta/backpack.js
// loadouts); a save that loads later (the server's answer) may hold other guns.
let shownGun = state.equipped
const wantGun = () => (dungeon?.active ? state.equipped : trainGunId())
function syncGun() {
  const g = wantGun()
  if (g === shownGun) return
  shownGun = g
  equipGun(g)
}
onChange(syncGun)
createPlayerBody()
syncYawToPlayer()

// --- Player avatar ----------------------------------------------------------
// The Bloxity base rig (player.glb; procedural fallback if it fails), dressed
// with the signed-in player's equipped cosmetics and body proportions. It
// rebuilds on customizer edits and sign-in/out.
const playerGroup = new Group()
scene.add(playerGroup)
installMeta(scene, { playerGroup }) // after the Forge + Shop: its Backpack replaces the Forge's
let avatar = null
let animator = null
let generation = 0
let avatarReady = false

function setAvatar(next) {
  if (avatar) playerGroup.remove(avatar)
  disposeAnimator(animator)
  avatar = next
  playerGroup.add(avatar)
  playerGroup.userData.lift = headLift(avatar)
  attachGun(avatar) // before the animator: the arm is still at rest
  shownGun = state.equipped
  syncGun()
  setGearAvatar(avatar)
  animator = makeAnimator(avatar)
}

setAvatar(buildDefaultCharacter()) // visible immediately; replaced once the rig loads

let disposeLook = () => {}
let customCharacter = false
async function loadAvatar() {
  // The SDK fires twice per change (optimistic + confirmed); only the newest load may land.
  const mine = ++generation
  try {
    // Guests wear their look too (they can customise before signing in).
    const equipped = bloxity.getEquippedAvatar()
    const look = await buildLook(equipped ? { equipped, proportions: bloxity.getProportions(), skin: bloxity.getSkinTextureUrl(), outfitKey: outfitKey() } : null)
    if (mine !== generation) return look.dispose()
    disposeLook()
    disposeLook = look.dispose
    customCharacter = look.custom
    setAvatar(look.body)
  } finally {
    if (mine === generation) avatarReady = true
  }
}

let who = null
bloxity.subscribeAuth((s) => {
  const now = s.user ? 'user' : s.ready ? 'guest' : 'unknown'
  if (now !== who) {
    who = now
    loadAvatar() // also runs once at start to swap in the real rig
  }
})
bloxity.onAvatarChanged(loadAvatar)
bloxity.onProportionsChanged(() => !customCharacter && applyProportions(avatar, bloxity.getProportions()))
// Respawn inside the dungeon goes back to its entrance, not the hub.
const respawnHere = () => (dungeon.active ? dungeon.respawnInside() : respawn())
bloxity.onRespawnRequest(() => (dungeon.active ? dungeon.reset() : respawn()))

// --- Modes + keys --------------------------------------------------------------
onModeChanged((mode) => {
  playerGroup.visible = mode !== 'player' // first person: you are the camera
  setCameraLabel(mode === 'player')
})
onKey('KeyV', toggleMode)
onKey('KeyN', () => lighting.toggleDayNight())
onKey('KeyR', respawnHere)
installTouch({ mode: toggleMode, day: () => lighting.toggleDayNight(), respawn: respawnHere })
installPlatform({ playerGroup })

// --- Loop -------------------------------------------------------------------
const clock = new Clock()
let shownLoading = true
let readySince = 0
// Footsteps / jump / land, from the controller state.
let wasGrounded = true
let fallSpeed = 0
let stride = 0
function playerSounds(dt) {
  const speed = Math.hypot(player.velocity.x, player.velocity.z)
  const p = player.renderPosition
  if (player.grounded && !wasGrounded) {
    sfx.land(fallSpeed / 12)
    if (fallSpeed > 6) burst(p.x, p.y + 0.1, p.z, { count: 12, speed: 3, dir: [0, 0.2, 0], spread: 1, life: 0.5, gravity: 2, size: 0.6, color: '#ffffff', intensity: 0.5, sprite: 'puff' })
    stride = 0
  } else if (!player.grounded && wasGrounded && player.velocity.y > 2) sfx.jump()
  if (!player.grounded) fallSpeed = Math.max(0, -player.velocity.y)
  wasGrounded = player.grounded
  if (player.grounded && speed > 1) {
    stride += speed * dt
    const every = speed > 11 ? 2.3 : 1.85 // m per footfall
    if (stride >= every) {
      stride -= every
      sfx.footstep(dungeon.active ? dungeon.surfaceAt(p.x) : hub.surfaceAt(p.x, p.z), speed)
    }
  }
}

// Adaptive quality: if this device can't hold ~45 fps on the current preset, step down
// one preset (at most twice per session). Throttled frames (hidden tab, > 0.2 s) are ignored.
const PRESET_ORDER = ['Low', 'Medium', 'High', 'Ultra']
const perf = { t: 0, frames: 0, steps: 0, warmup: 4 }
function watchPerformance(raw) {
  if (raw > 0.2 || perf.steps >= 2) return
  if (perf.warmup > 0) {
    perf.warmup -= raw // shaders compile, textures upload: give it a few seconds
    return
  }
  perf.t += raw
  perf.frames++
  if (perf.t < 4) return
  const fps = perf.frames / perf.t
  perf.t = 0
  perf.frames = 0
  const current = quality ?? bloxity.settings.graphics_quality
  const i = PRESET_ORDER.indexOf(current)
  if (fps < 45 && i > 0) {
    perf.steps++
    perf.warmup = 2
    applySetting('graphics_quality', PRESET_ORDER[i - 1])
    console.info(`[perf] ${fps.toFixed(0)} fps on ${current}: switched to ${PRESET_ORDER[i - 1]}`)
  }
}

renderer.setAnimationLoop(() => {
  const raw = clock.getDelta()
  if (adBreak.active) return // an ad covers the game: nothing moves
  watchPerformance(raw)
  const dt = Math.min(raw, 0.1) // clamp huge frames (tab switch, breakpoint)
  const elapsed = clock.elapsedTime

  stepPhysics(dt) // runs the player controller + world at the fixed rate, interpolates bodies
  interpolatePlayer()
  updateShooting(dt) // may turn the player toward a dummy

  const p = player.renderPosition
  playerGroup.position.set(p.x, p.y, p.z)
  playerGroup.rotation.y = player.facing
  animator?.update(dt, {
    grounded: player.grounded,
    speed: Math.hypot(player.velocity.x, player.velocity.z),
    verticalVelocity: player.velocity.y,
    turn: 0,
  })
  const moving = Math.hypot(player.velocity.x, player.velocity.z)
  if (moving > 0.5 || !player.grounded) myEmote.stop()
  const emoting = myEmote.update(avatar, dt)
  showGun(!emoting)
  if (!emoting) poseArm(dt, moving > 1)

  updateCamera(camera, dt)
  uTime.value = elapsed
  dungeon.update(dt, elapsed, camera) // after the camera: the crosshair ray is the view
  hub.update(dt, elapsed, p)
  // Objective + guide arrows: the tutorial's (only while it runs), else the dungeon's goal.
  const guide = tutorialGuide({ inDungeon: dungeon.active, gate: gateSpot, ...dungeon.guideCtx() })
  if (dungeon.active) {
    const own = dungeon.objective
    const text = guide.objective ?? own.text
    setObjective(text, text === own.text ? own.sub : '')
  } else setObjective(guide.objective)
  updateGuide(elapsed, p, guide.target)
  updateForge(dt, elapsed, camera) // while the Forge is open, its cinematic owns the camera
  updateCoach()
  syncGun()
  updateMeta(dt, elapsed)
  updatePresence(dt)
  updateRemotes(dt, p)
  updatePlatform(dt, { inDungeon: dungeon.active })
  if (!document.hidden) addPlaytime(dt)
  updateParticles(elapsed, renderer.domElement.height)
  updateInteract(camera)
  updateHud(camera, dt)
  updateAmbience(dt, camera)
  playerSounds(dt)
  lighting.update(dt, playerGroup.position)
  postfx.render()

  // Loading ends once the scene has drawn and the avatar has had its chance (max ~5 s).
  if (shownLoading) {
    readySince += dt
    if (avatarReady || readySince > 5) {
      shownLoading = false
      bloxity.notifyFirstFrame()
    }
  }
})

window.addEventListener('beforeunload', bloxity.teardown)

// Dev-only console hook, e.g. __game.teleport(-24, 0, 6, Math.PI / 2)
if (import.meta.env.DEV) {
  const teleport = (x, y, z, facing = player.facing) => {
    resetPlayer({ x, y, z }, facing)
    syncYawToPlayer()
  }
  window.__game = { player, scene, renderer, camera, postfx, bodies: bodyCount, toggleMode, teleport, state, dungeon }
}
