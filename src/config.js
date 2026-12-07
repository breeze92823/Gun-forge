// Every tunable constant lives here; the rest of src/ holds no theme values.

// --- Identity -------------------------------------------------------------
// The matchmaker is case-sensitive: this must equal LEGION_GAME_ID exactly, or no player reaches a
// server (everyone plays alone on the browser save).
export const GAME_SLUG = 'gun-forge' // slug registered on bloxity.io (also the backend's LEGION_GAME_ID)
export const GAME_TITLE = 'Gun Forge'

// Forces the Bloxity SDK and avatar CDN to be treated as unavailable (see .env.example).
export const DEV_MODE = import.meta.env.VITE_DEV_MODE === 'true'

// --- Server (net.js; ../Gun-forge-backend, room "world") -----------------------------
// Dev builds talk to a local backend (VITE_SERVER_URL_DEV overrides); production resolves the
// endpoint through the Bloxity SDK. No server reachable: the game plays on the browser save.
export const SERVER_URL = import.meta.env.DEV ? import.meta.env.VITE_SERVER_URL_DEV || 'ws://localhost:2567' : ''
export const NET = {
  saveEvery: 5, // s: progress is sent at most this often (and when the tab hides or closes)
  retry: 2, // s before the first reconnect; doubles after each failure...
  retryMax: 30, // ...up to this
  rejoin: 1, // s before joining again after the room closed
  replacedCode: 4100, // close code: this account joined elsewhere (backend REPLACED_CODE)
  localKey: 'gun-forge.save.v2', // + ':' + user id: the browser save (guests, or no server)
  legacyKey: 'gun-forge.save.v1', // the pre-server browser save, migrated once
  guestKey: 'gun-forge.guest',
  devKey: 'gun-forge.dev',
}

// --- Other players in the hub (multiplayer/) --------------------------------------------
export const PRESENCE = {
  poseEvery: 0.1, // s between position updates
  lookEvery: 0.5, // s between checks for a changed loadout
  range: 90, // m: farther players are not drawn...
  rangeTouch: 50, // ...and sooner on phones and tablets
}

// --- World (metres: +X east, +Z south, +Y up) -------------------------------
export const GROUND_Y = 0
// The ground (world.js): one convex slab of land in a sea. The shoreline sweeps from
// the front edge (-Z) back toward +Z on both wings.
export const BEACH = {
  front: -46, // z of the shoreline at the front edge
  back: 90, // z of the back edge
  halfWidth: 75, // x extent of the wings
  wingZ: 24, // z of the shoreline at the far left/right ends
  gateEdge: 21.5, // half-width of the straight shoreline at the front edge
  depth: 4, // slab thickness above the sea floor
  tile: 18, // m per sand texture tile
  fenceHeight: 3, // invisible wall around the sand so nobody walks into the sea
}
export const WATER = { level: -0.6, size: 1400, color: '#12a9e6', shallow: '#7ff0ff' }
export const SPAWN = { x: 0, y: 0.3, z: 50 }
export const SPAWN_FACING = Math.PI // yaw the character faces on spawn (PI = toward -Z)

// --- Player modes (modes.js) -------------------------------------------------
// 'character' = third-person chase cam with the avatar on screen.
// 'player' = first-person, the camera is the player's eyes and the avatar is hidden.
export const MODES = ['character', 'player']
export const START_MODE = 'character'

// --- Physics (physics.js, player.js) ------------------------------------------
export const PHYSICS = {
  gravity: -22, // m/s^2 for dynamic bodies and the player
  fixedStep: 1 / 60, // s per physics tick; rendering interpolates between ticks
  maxSubSteps: 5, // a long frame never runs more ticks than this
  walkSpeed: 8, // m/s
  sprintSpeed: 14, // m/s with Shift held
  accel: 70, // m/s^2 toward the target velocity on the ground
  airAccel: 22, // m/s^2 steering while airborne
  decel: 60, // m/s^2 when no key is held
  turnSpeed: 12, // rad/s the body turns toward its heading
  jumpSpeed: 8.5, // m/s
  coyoteTime: 0.1, // s after leaving a ledge a jump still counts
  jumpBuffer: 0.12, // s a jump pressed before landing is remembered
  stepHeight: 0.45, // m autostep
  maxSlope: 50, // degrees the player can walk up
  snapToGround: 0.4, // m the controller stays glued to downward steps and slopes
  pushMass: 80, // kg the character weighs when shoving crates
  killY: -6, // sank this far: respawn
}
export const PLAYER_DIMS = { radius: 0.75, height: 1.8 } // capsule the character controller moves

// --- Look ------------------------------------------------------------------
export const RENDER = { exposure: 1.0 }
export const FOG = { near: 160, far: 520 }
// The two lighting moods lighting.js blends between (key N toggles).
export const TIME_OF_DAY = {
  transition: 2.5, // s to blend day <-> night
  day: {
    zenith: '#1576f0',
    horizon: '#a9e2ff',
    sunColor: '#fff4de',
    // Sun + hemi + env together keep the pale sand (#eed39c) near its own tan;
    // much more and ACES washes it (and the props) out to grey-white.
    sunIntensity: 2.4,
    sunElevation: 55, // degrees above the horizon
    sunAzimuth: 35, // degrees, 0 = from +Z
    hemiSky: '#e4f2ff',
    hemiGround: '#d8c39a',
    hemiIntensity: 0.8,
    envIntensity: 0.45,
    lampIntensity: 0,
    stars: 0,
    exposure: 0.95,
  },
  night: {
    zenith: '#050b22',
    horizon: '#24345e',
    sunColor: '#9fb4ff', // the moon
    sunIntensity: 0.55,
    sunElevation: 38,
    sunAzimuth: -60,
    hemiSky: '#3a4c80',
    hemiGround: '#1a1a22',
    hemiIntensity: 0.35,
    envIntensity: 0.25,
    lampIntensity: 30,
    stars: 1,
    exposure: 1.15,
  },
}
export const LIGHT = {
  shadowRange: 40, // half-width of the sun's shadow box around the player
  lampColor: '#ffb35c',
  lampDistance: 22,
}

// Default (fallback) character look, used only when player.glb cannot load.
export const CHARACTER_COLORS = { skin: '#f2c79a', suit: '#2f6fd0', hair: '#4a2f1c' }

export const MATERIAL_PBR = {
  PLAYER: { roughness: 0.7, metalness: 0 },
  GROUND: { roughness: 0.95, metalness: 0 },
}

// --- Graphics presets, picked by the Bloxity graphics_quality setting ----------
export const GRAPHICS_PRESETS = {
  Low: { shadows: false, shadowMap: 512, antialias: false, dpr: 1, bloom: false, particles: 0.35 },
  Medium: { shadows: true, shadowMap: 1024, antialias: false, dpr: 1.25, bloom: false, particles: 0.6 },
  High: { shadows: true, shadowMap: 2048, antialias: true, dpr: 2, bloom: true, particles: 1 },
  Ultra: { shadows: true, shadowMap: 4096, antialias: true, dpr: 2, bloom: true, particles: 1 },
}

// Bloom (postfx.js): only HDR-bright pixels (above threshold, linear, before
// tone mapping) glow: neon rails, waterfall, VIP gate, particles. Sunlit sand
// stays under the threshold.
export const BLOOM = { strength: 0.6, radius: 0.35, threshold: 2.0 }
// Neon materials (propkit.js): k = HDR colour multiplier with bloom on; with
// bloom off they are capped at plainMax so they stay coloured, not white.
export const NEON = { k: 3.5, plainMax: 1.2 }

// Phones and tablets default to a lighter preset when the portal sends no value,
// and any preset is capped there (a phone at DPR 3 renders 9x the pixels; bloom
// is a full-screen multi-pass blur, so it stays off on phones).
export const COARSE_POINTER = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
export const DEFAULT_GRAPHICS = COARSE_POINTER ? 'Medium' : 'High'
export const MOBILE_GRAPHICS_CAP = { dpr: 1.5, shadowMap: 1024, particles: 0.6 }

// The preset to render with on this device.
export function graphicsPreset(name) {
  const p = GRAPHICS_PRESETS[name] ?? GRAPHICS_PRESETS[DEFAULT_GRAPHICS]
  if (!COARSE_POINTER) return p
  const cap = MOBILE_GRAPHICS_CAP
  return { ...p, dpr: Math.min(p.dpr, cap.dpr), shadowMap: Math.min(p.shadowMap, cap.shadowMap), bloom: false, particles: Math.min(p.particles, cap.particles) }
}

// --- Touch controls (touch.js) --------------------------------------------------
export const TOUCH = {
  deadZone: 0.12, // fraction of the joystick radius that does nothing
  lookScale: 1.5, // touch drag pixels -> look, relative to a mouse pixel
  pinchPixelsPerNotch: 30, // finger spread change that equals one wheel notch
}

// --- Camera (camera.js) -------------------------------------------------------
export const CAMERA = {
  fov: 70,
  near: 0.1,
  far: 1200,
  startPitch: 0.14, // radians above the horizon (low chase cam)
  minPitch: -0.35,
  maxPitch: 1.25,
  firstPersonPitch: 1.45, // |pitch| limit looking up/down in player mode
  eyeHeight: 0.92, // eye height as a fraction of player height (player mode)
  distance: 12.4, // resting boom length, m
  minDistance: 2.5, // wheel in past this enters player mode
  maxDistance: 26,
  followLerp: 14, // 1/s: the one smoothing stage, on the point the camera follows
  targetHeight: 1.2, // look-at point as a fraction of player height
  lookSensitivity: 0.0026, // rad per pixel of mouse movement
  zoomStep: 0.9, // m per wheel notch
  zoomEase: 12, // 1/s the zoom glides to its target
  speedFov: 6, // degrees the FOV widens at sprint speed
  speedEase: 3, // 1/s the speed framing eases in and out
  clearEase: 6, // 1/s the boom eases back out once a wall stops blocking it
}

// --- Bloxity (bloxity.js, avatar/) -------------------------------------------------
// SDK setting keys this game listens for; registering a listener makes the control
// appear in the portal's settings menu.
// Log in / Friends / Invite / Avatar buttons (platform/social-ui.js). Boxity draws these itself and
// refuses to publish a game that repeats them, so inside Boxity they stay off.
export const PLATFORM_BUTTONS = { insideBloxity: false }

export const SETTINGS = {
  master_volume: { def: '80', type: 'number', min: 0, max: 100 },
  graphics_quality: { def: DEFAULT_GRAPHICS, type: 'enum', values: ['Low', 'Medium', 'High', 'Ultra'] },
  camera_sensitivity: { def: '1', type: 'number', min: 0.1, max: 5 },
  show_fps: { def: 'false', type: 'bool' },
  fullscreen: { def: 'false', type: 'bool' },
}

// The base rig, measured from player.glb: origin at the feet, 6.4 units tall at bind pose.
export const RIG_HEIGHT = 6.4
// Bind-pose values of the rig nodes the SDK proportions drive.
export const RIG = { armOffsetX: 2, legOffsetX: 0.6, neckOffsetY: 0.6 }
// getProportions() ranges, straight from the SDK spec; clamped before they reach the scene graph.
export const PROPORTIONS = {
  height: { def: 1, min: 0.5, max: 1.6 },
  shoulderWidth: { def: 1, min: 0.5, max: 1.5 },
  armLength: { def: 1, min: 0.05, max: 3 },
  legOffsetX: { def: 1, min: -0.7, max: 5 },
  torsoScaleX: { def: 1, min: 0.3, max: 2 },
  neckHeight: { def: 1, min: 0.94, max: 1.2 },
  headScale: { def: 1, min: 0.3, max: 2.6 },
}

// Procedural animation (avatar/animator.js), ported from Clean Leaves for Loot.
// Rotations are radians in CHARACTER space: +X swings a limb backward, +Y yaws, +Z rolls.
const deg = (d) => (d * Math.PI) / 180
export const ANIM = {
  airborneDelay: 0.07, // s off the ground before the air pose (ignores a step down a ledge)
  // Walk -> run is one cycle at two depths; phase advances with distance travelled.
  locomotion: {
    minFrequency: 0.7,
    maxFrequency: 3.6,
    strideDistance: 3.8, // m per cycle
    idleSpeed: 0.6,
    walkSpeed: 2.5,
    runSpeed: 8,
    sprintSpeed: 13,
    hipSwing: { walk: deg(22), run: deg(42), sprint: deg(56) },
    kneeBend: { walk: deg(30), run: deg(58), sprint: deg(72) },
    armSwing: { walk: deg(18), run: deg(36), sprint: deg(52) },
    elbowBend: { walk: deg(14), run: deg(44), sprint: deg(70) },
    torsoTwist: { walk: deg(4), run: deg(7), sprint: deg(9) },
    torsoLean: { walk: deg(3), run: deg(10), sprint: deg(18) },
    headCounterTwist: { walk: deg(2), run: deg(4), sprint: deg(5) },
    torsoRoll: { walk: deg(2), run: deg(3), sprint: deg(3) },
    bob: { walk: 0.03, run: 0.07, sprint: 0.09 }, // m, on the avatar root
    bankAngle: deg(9),
    bankRate: 8,
  },
  idle: {
    breathFrequency: 0.35,
    breathAmount: deg(1.8),
    breathBob: 0.007,
    basePose: {
      ArmL1: { x: deg(-4), z: deg(8) },
      ArmL2: { x: deg(12) },
      ArmR1: { x: deg(-4), z: deg(-8) },
      ArmR2: { x: deg(12) },
      LegL1: { x: deg(-4) },
      LegR1: { x: deg(4) },
    },
  },
  airborne: {
    rise: {
      LegL1: { x: deg(-38) }, LegR1: { x: deg(8) }, LegL2: { x: deg(62) }, LegR2: { x: deg(40) },
      ArmL1: { x: deg(-40), z: deg(34) }, ArmR1: { x: deg(-30), z: deg(-34) },
      ArmL2: { x: deg(30) }, ArmR2: { x: deg(30) }, Spine1: { x: deg(6) },
    },
    fall: {
      LegL1: { x: deg(-14) }, LegR1: { x: deg(10) }, LegL2: { x: deg(22) }, LegR2: { x: deg(18) },
      ArmL1: { x: deg(-70), z: deg(40) }, ArmR1: { x: deg(-60), z: deg(-40) },
      ArmL2: { x: deg(20) }, ArmR2: { x: deg(20) }, Spine1: { x: deg(-4) },
    },
    velocityReference: 8, // m/s vertical speed that reads as fully rising / falling
  },
  landing: {
    duration: 0.16,
    pose: {
      LegL1: { x: deg(-34) }, LegR1: { x: deg(-34) }, LegL2: { x: deg(58) }, LegR2: { x: deg(58) },
      ArmL1: { x: deg(-18), z: deg(20) }, ArmR1: { x: deg(-18), z: deg(-20) }, Spine1: { x: deg(14) },
    },
    bobY: -0.2,
  },
  transitions: { toLocomotion: 0.14, toAirborne: 0.12, toLanding: 0.06 }, // s to blend a pose change
}

export const FONT_FAMILY = 'Fredoka'

export function clamp(n, min, max) {
  return n < min ? min : n > max ? max : n
}

// Coerce one raw SDK string against its SETTINGS entry.
export function coerceSetting(key, raw) {
  const spec = SETTINGS[key]
  if (!spec) return raw
  const value = raw === '' || raw == null ? spec.def : raw
  if (spec.type === 'bool') return value === 'true' || value === true
  if (spec.type === 'enum') return spec.values.includes(value) ? value : spec.def
  const n = Number(value)
  return clamp(Number.isFinite(n) ? n : Number(spec.def), spec.min, spec.max)
}

// --- Audio (audio/) ------------------------------------------------------------------
export const AUDIO = {
  volume: 0.8,
  storageKey: 'gun-forge.sound',
  buses: { ui: 0.8, sfx: 0.9, amb: 0.6, engine: 0.5 }, // per-bus levels before the master
  duck: 0.45, // world (ambience) level while a menu window is open
  maxVoices: 48, // one-shot sounds at once before low-priority ones are skipped
  maxVoicesTouch: 24,
  latency: 0.04, // s output buffer (AudioContext latencyHint)
  latencyTouch: 0.07,
  lead: 0.02, // s every one-shot is scheduled ahead
  // Generated impulse response: a stone courtyard (bright early reflections off the walls, medium tail).
  reverb: { seconds: 2.2, preDelay: 0.014, early: [[23, 0.55], [37, 0.4], [58, 0.32], [83, 0.22], [121, 0.15]], decay: 1.7, tail: 0.2, darken: 1.4, send: 0.8 },
  // Positional loops (audio/ambience.js): distance (m) at which a source is at half level, max range.
  falloff: { half: 9, range: 55 },
  ambience: { wind: 0.05, birds: 0.05, birdEvery: [5, 14], jingleEvery: [16, 30] },
}

// --- Economy (state.js) ----------------------------------------------------------------
// Every price in the game is in Cash (earned by playing). Nothing is ever bought with a premium currency.
export const ECONOMY = {
  storageKey: 'gun-forge.save.v1',
  startCash: 0,
  startDamage: 12,
  backpackSize: 4,
  // Bottom-bar damage upgrades: +damage for a Cash price (prices grow with every purchase).
  upgrades: [
    { add: 5, cost: 19, color: 'green' },
    { add: 31, cost: 59, color: 'blue' },
    { add: 105, cost: 169, color: 'purple' },
    { add: 316, cost: 449, color: 'gold' },
  ],
  upgradeGrowth: 1.18, // price multiplier after each purchase of the same upgrade
  xpBase: 15, // xp needed for level 2; grows by xpGrowth per level
  xpGrowth: 1.3,
  // Training: every hit on a lane dummy adds lane power x (1 + Training Boost) to your base Damage
  // (fractions carry over). Cash comes from the Dungeon, selling ore/guns and Daily Rewards.
  trainPerHit: 1,
  // The Train gun's power counts as power^trainGunPow (meta/bonus.js trainGain), so a strong gun helps
  // training without the two multiplying each other into a runaway.
  trainGunPow: 0.2,
}

// --- Combat (hub/shooting.js) ----------------------------------------------------------
export const COMBAT = {
  fireInterval: 0.32, // s between auto shots at a training dummy
  range: 20, // m: the nearest unlocked dummy within this range (and inside its lane) is the target
  tracerSpeed: 140, // m/s
  damageNumberLife: 0.9, // s
}

// --- Hub layout (hub/*.js). Metres, +X east, +Z south; the forge is at the origin. ------
export const HUB = {
  // The courtyard inside the castle walls.
  bounds: { minX: -78, maxX: 78, minZ: -96, maxZ: 70 },
  wall: { height: 13, thickness: 4, towerEvery: 39, towerSize: 9, towerHeight: 24 },
  forge: { x: 0, z: -2, plazaRadius: 15 },
  floorCell: 4, // m per green checker cell
  labelRange: 85, // m beyond which floating labels are hidden
  // Training lanes: the lower row (ground level) and the terrace row behind it.
  // power = reward multiplier; cost = Cash to unlock (0 = free).
  lanes: {
    lower: { z: -33, depth: 16, width: 8.5, gap: 1.2 },
    upper: { z: -70, depth: 17, width: 10, gap: 1.6, height: 5 },
    list: [
      { row: 'lower', kind: 'target', name: 'Target', power: 1, cost: 0, floor: '#b9c0cc' },
      { row: 'lower', kind: 'scarecrow', name: 'Straw Dummy', power: 2, cost: 0, floor: '#4f9df2' },
      { row: 'lower', kind: 'jelly', name: 'Jelly King', power: 4, cost: 120, floor: '#9a5ee6' },
      { row: 'lower', kind: 'frost', name: 'Frost Goblin', power: 8, cost: 450, floor: '#d8f2ff' },
      { row: 'lower', kind: 'magma', name: 'Magma Orb', power: 15, cost: 1500, floor: '#f09a3c' },
      { row: 'lower', kind: 'skull', name: 'Crystal Skull', power: 25, cost: 4200, floor: '#1aa3c9' },
      { row: 'lower', kind: 'storm', name: 'Storm Cloud', power: 40, cost: 9500, floor: '#2b4fd6' },
      { row: 'lower', kind: 'pumpkin', name: 'Hex Pumpkin', power: 60, cost: 18000, floor: '#8c3fd1' },
      { row: 'upper', kind: 'mimic', name: 'Mimic Chest', power: 90, cost: 35000, floor: '#232a52' },
      { row: 'upper', kind: 'eye', name: 'Watcher Eye', power: 150, cost: 70000, floor: '#e05bb5' },
      { row: 'upper', kind: 'shroom', name: 'Spore Lord', power: 250, cost: 140000, floor: '#173a3a' },
      { row: 'upper', kind: 'saucer', name: 'Saucer Pilot', power: 500, cost: 300000, floor: '#16433a' },
      { row: 'upper', kind: 'golem', name: 'Gilded Golem', power: 1000, cost: 600000, floor: '#141824' },
    ],
  },
  // Weapon showroom (east side). Prices in Cash only.
  showroom: [
    { name: 'Peppermint AR', perk: '+200% Damage', price: 49900, gun: 'candy', note: '1% Chroma Chance' },
    { name: 'Lava Launcher', perk: '+375% Damage', price: 167900, gun: 'magma', note: '88/500 LEFT' },
    { name: 'Glacier Minigun', perk: '+375% Damage', price: 199900, gun: 'ice', note: '1% Chroma Chance' },
    { name: 'Aurora Rifle', perk: '+200% Damage', price: 27900, gun: 'aurora', note: '1% Chroma Chance' },
    { name: 'Nightwing Pack', perk: 'Limited Bundle', price: 111900, gun: 'void', note: 'LIMITED!' },
  ],
  freeGun: { name: 'Radish Blaster', gun: 'radish' },
  limited: [
    { name: 'Ember Viper', left: 230, unlock: 'Unlocks at Rebirth 5', gun: 'viper' },
    { name: 'Crown Hornet', left: 230, unlock: 'Unlocks at Rebirth 5', gun: 'hornet' },
  ],
}

// --- Tutorial (tutorial.js) -------------------------------------------------------------
// New players are walked through one dungeon run: the yellow chevron trail and the floating
// marker ONLY show while it runs. `tutorial` in the save = steps completed (the backend's
// TUTORIAL_DONE = steps.length); it never goes back.
export const TUTORIAL = {
  steps: [
    { id: 'gate', text: 'Enter the Dungeon!' }, // hub: trail to the DUNGEON gate
    { id: 'kill', text: 'Kill the Enemy!' }, // dungeon
    { id: 'collect', text: 'Collect the Ore!' }, // dungeon: trail + marker to the dropped ore
    { id: 'leave', text: 'Back to the Lobby!' }, // dungeon: trail + marker to the exit portal
    { id: 'forge', text: 'Open the Forge!' }, // hub: trail to the forge
    { id: 'craft', text: 'Forge a Gun!' }, // forge: ring on Auto, then Forge (done: a gun forged)
    { id: 'equip', text: 'Equip your Gun!' }, // ring on Equip / Backpack -> card -> Equip
    { id: 'upgrade', text: 'Upgrade your Ore Bag!' }, // trail to the Upgrade stall, ring on Ore Bag
    { id: 'train', text: 'Go Train!' }, // trail to the first training lane (done: a few hits)
  ],
  trainHits: 8, // training hits that finish the 'train' step
}
export const TUTORIAL_DONE = TUTORIAL.steps.length

// --- Ores (dungeon drops, carried in the backpack to the Forge) ---------------------------
// Lowest to highest tier; the dungeon drops tier floor((stage - 1) / 2) at its best (DUNGEON.ore).
// r = rarity tier for the Index (FORGE.rarities scale), value = Cash when sold,
// pow = forged-gun power multiplier when it is the crucible's main (rarest) ore.
export const ORES = [
  { id: 'stone', name: 'Stone', color: '#8f8aa3', glow: '#d9d4ff', r: 0, value: 4, pow: 1 },
  { id: 'copper', name: 'Copper', color: '#d9773a', glow: '#ffb27a', r: 0, value: 12, pow: 1 },
  { id: 'iron', name: 'Iron', color: '#b9c4d6', glow: '#ffffff', r: 1, value: 30, pow: 1 },
  { id: 'frost', name: 'Frost Crystal', color: '#5fd2ff', glow: '#bff3ff', r: 1, value: 75, pow: 1 },
  { id: 'gold', name: 'Gold', color: '#ffc21a', glow: '#fff1a0', r: 2, value: 180, pow: 1 },
  { id: 'void', name: 'Void Shard', color: '#8a3fff', glow: '#d9b8ff', r: 2, value: 450, pow: 1 },
  { id: 'emberstone', name: 'Emberstone', color: '#ff5a2a', glow: '#ffb08a', r: 3, value: 1100, pow: 1.5 },
  { id: 'verdantite', name: 'Verdantite', color: '#2fd46a', glow: '#b8ffcf', r: 3, value: 2700, pow: 2.2 },
  { id: 'stormglass', name: 'Stormglass', color: '#3a7aff', glow: '#bfe0ff', r: 4, value: 6500, pow: 3.2 },
  { id: 'moonsilver', name: 'Moonsilver', color: '#d8e4ff', glow: '#ffffff', r: 4, value: 16000, pow: 4.6 },
  { id: 'solarium', name: 'Solarium', color: '#ffb21a', glow: '#fff3b0', r: 5, value: 40000, pow: 6.6 },
  { id: 'dragonscale', name: 'Dragonscale', color: '#c8202e', glow: '#ffd21f', r: 5, value: 100000, pow: 9.5 },
  { id: 'nebulite', name: 'Nebulite', color: '#c04aff', glow: '#ffb0ff', r: 5, value: 250000, pow: 14 },
  { id: 'prismite', name: 'Prismite', color: '#5ff4ff', glow: '#ffffff', r: 6, value: 600000, pow: 20 },
  { id: 'starheart', name: 'Starheart', color: '#fff1a0', glow: '#ffffff', r: 6, value: 1500000, pow: 30 },
]

// --- Dungeon (dungeon/) ------------------------------------------------------------------
// One long lane of `zones` stages, built once far from the hub (beyond CAMERA.far), so the hub is
// never drawn from inside it. Local coordinates: +Z toward the entrance; the lane runs toward -Z.
// Zone k (1-based) is a yard (`yard` m) and then its barrier room (`room` m), `segment` m in all:
// its front edge is at z = startZ - (k - 1) * segment and its barrier face `yard` m further on.
// Enemies wait in the glowing room and walk out; once the stage has ever been cleared the room is
// passable and leads into the next zone's yard. Every `theme` (5 zones) gets its own look.
const ZONE_G = (n) => Math.pow(1.85, n - 1) * Math.pow(1.005, (n - 1) * (n - 1)) // accelerating growth
export const DUNGEON = {
  origin: { x: 0, z: 4000 },
  halfWidth: 13, // m, inner lane
  wallHeight: 14,
  zones: 30,
  startZ: 30, // zone 1's front edge (local z)
  segment: 44,
  yard: 28,
  room: 16,
  spawnBack: 4, // m behind a zone's front edge where you arrive
  portal: { x: 8.5, back: 14 }, // exit portal in a cleared zone's yard (x, m behind the front edge)
  // The gold Win pad in every zone's yard (x, m in front of the barrier room). Clearing the stage arms it
  // for this visit; claiming pays `share` x the stage's Cash on top and returns you to the lobby.
  winPad: { x: -3.5, front: 5, share: 0.5 },
  respawn: 30, // s before a cleared stage's enemies come back (farm it again)
  // Rebirths needed to unlock stage n (every 5 stages): stages 6-10 need Rebirth 1, ... 26-30 Rebirth 5.
  // Clearing the stage before a gate unlocks it only once you have these rebirths. Paced together
  // with REBIRTH.levels so each block of 5 stages takes a little longer than the one before.
  rebirthGates: [0, 1, 2, 3, 4, 5],
  rebirthGate: (n) => DUNGEON.rebirthGates[Math.min(DUNGEON.rebirthGates.length - 1, Math.floor((n - 1) / 5))],
  // Stage n scaling: exponential and steepening (stage 10 ~4.5K, 20 ~9M, 30 ~44B suggested damage).
  suggested: (n) => Math.round(12 * ZONE_G(n)),
  hpShots: 6, // an enemy's hp = this many shots at the suggested damage
  enemies: (n) => Math.min(6, 1 + Math.floor(n / 2)),
  cash: (n) => Math.round(5 * Math.pow(1.62, n - 1)),
  xp: (n) => Math.round(3 + n * 2 + n * n * 0.15),
  // The stage's best ore (bosses drop it plus one of the next tier); the others drop a tier or two lower.
  oreTier: (n) => Math.min(ORES.length - 1, Math.floor((n - 1) / 2)),
  ore: (n) => ORES[DUNGEON.oreTier(n)].id,
  oreOdds: [0.55, 0.3, 0.15], // a non-final kill drops the best ore / one tier lower / two lower
  groundOres: 14, // most ores lying in the lane at once (the oldest vanishes)
  crit: { chance: 0.12, mult: 2 }, // critical shots
  themes: [
    { name: 'Brick Yard', sand: '#d9b77c', wall: '#c66a30', wallDark: '#a8551f', pillar: '#3d5db5', cap: '#2f4a99', tile: '#a9b9e8', tile2: '#9cade0', prop: '#2f7fe0' },
    { name: 'Frostbite Alley', sand: '#e4eef8', wall: '#7fb6e0', wallDark: '#5f96c0', pillar: '#f4f8ff', cap: '#9fd0f5', tile: '#cfe0f5', tile2: '#bcd2ee', prop: '#5fd2ff' },
    { name: 'Overgrown Ruins', sand: '#7fae4a', wall: '#7a8a5a', wallDark: '#5a6a3a', pillar: '#8a5a2a', cap: '#5f3f1f', tile: '#c8c3a8', tile2: '#b8b398', prop: '#c98d4b' },
    { name: 'Sunscorch Dunes', sand: '#f0d08a', wall: '#d8a85a', wallDark: '#b8883a', pillar: '#c8402e', cap: '#a8301e', tile: '#f4e6c8', tile2: '#e8d8b0', prop: '#ffb02e' },
    { name: 'Magma Depths', sand: '#4a3a3a', wall: '#3a2a2e', wallDark: '#2a1a1e', pillar: '#ff6a1a', cap: '#c8401a', tile: '#6a5a5e', tile2: '#5a4a4e', prop: '#ff4a1a' },
    { name: 'Void Rift', sand: '#2e2848', wall: '#3a2a6a', wallDark: '#2a1a4a', pillar: '#8a3fff', cap: '#5ff4ff', tile: '#5a4a8a', tile2: '#4a3a7a', prop: '#c04aff' },
  ],
  enemy: {
    speed: (n) => 3.1 + 0.07 * (n - 1), // m/s
    reach: 2.0, // m: melee range
    hitEvery: (n) => Math.max(0.72, 1.1 - 0.013 * (n - 1)), // s between swings
    hit: (n) => Math.round(8 * Math.pow(1.08, n - 1)), // damage to the player per swing
    // Looks + names cycle by stage (all original).
    kinds: [
      { name: 'Shambler', skin: '#8ee39a', shirt: '#6b3f22', pants: '#4f2d18', face: 'zombie' },
      { name: 'Pale Brute', skin: '#eef0f4', shirt: '#b8323a', pants: '#8a222a', face: 'grin' },
      { name: 'Bog Walker', skin: '#7bbf5a', shirt: '#2f5d8a', pants: '#24364f', face: 'zombie' },
      { name: 'Frost Ghoul', skin: '#bfefff', shirt: '#3a3f6e', pants: '#23264a', face: 'grin' },
      { name: 'Mire Lurker', skin: '#5f8f4a', shirt: '#3b2a52', pants: '#22182f', face: 'zombie' },
      { name: 'Cinder Imp', skin: '#ff8a5a', shirt: '#2a1a1a', pants: '#4a1c10', face: 'grin' },
      { name: 'Bone Rattler', skin: '#f4efd8', shirt: '#55606e', pants: '#2e333a', face: 'grin' },
      { name: 'Moss Hulk', skin: '#7fbf6a', shirt: '#6b5a2a', pants: '#3f3418', face: 'zombie' },
      { name: 'Gloom Stalker', skin: '#9a8ac9', shirt: '#1d1a33', pants: '#120f22', face: 'grin' },
      { name: 'Rust Knight', skin: '#e0b48a', shirt: '#9a4a1c', pants: '#5a2a10', face: 'zombie' },
      { name: 'Dune Wraith', skin: '#f0d89a', shirt: '#b8862a', pants: '#6e4e14', face: 'grin' },
      { name: 'Ember Brute', skin: '#ffb08a', shirt: '#c8202e', pants: '#5a0f16', face: 'zombie' },
    ],
  },
  // Every bossEvery-th stage is a boss: one big enemy ("<kind> King") with bossHp x a wave's hp.
  bossEvery: 5,
  bossHp: 3,
  bossScale: 1.5, // stage 30's boss is bigger still (dungeon.js grows it with the stage)
  bossHit: 2.5, // x a normal swing's damage
  player: { hp: 100, regen: 6, regenDelay: 4 }, // hp, hp/s after regenDelay s without a hit
  gun: { magazine: 12, reload: 1.4, fireInterval: 0.2, range: 70, spread: 0.004 },
}

// --- Forge (forge/) -------------------------------------------------------------------------
// Ores from the backpack go into the crucible; the forge rolls a rarity from the ores' odds, the
// hammer mini-game sets the quality (stars), and the gun lands in the backpack. A forged gun is a
// damage multiplier on the player's base damage. Everything is earned or sold for Cash: the cinematic
// Skip costs Cash (never a premium currency).
export const FORGE = {
  stage: { x: -4000, z: 0 }, // the forging cinematic's set, far beyond CAMERA.far from the hub
  slots: 4, // distinct ore kinds in the crucible at once
  maxOres: 6, // ores in the crucible at once, all kinds together (Auto takes the best)
  maxGuns: 24, // forged guns the backpack holds
  skipCost: 35, // Cash: skip the cinematic (hammer quality counts as GREAT)
  rarities: [
    { id: 'common', name: 'Common', color: '#d9dde6', glow: '#ffffff', mult: [1.1, 1.4], value: 40 },
    { id: 'uncommon', name: 'Uncommon', color: '#5be06e', glow: '#a8ffb4', mult: [1.5, 2.1], value: 110 },
    { id: 'rare', name: 'Rare', color: '#3fa2ff', glow: '#9fd4ff', mult: [2.2, 3.2], value: 320 },
    { id: 'epic', name: 'Epic', color: '#b45bff', glow: '#dcb2ff', mult: [3.5, 5], value: 950 },
    { id: 'legendary', name: 'Legendary', color: '#ffb12e', glow: '#ffe08a', mult: [5.5, 8], value: 2800 },
    { id: 'mythic', name: 'Mythic', color: '#ff4f7a', glow: '#ffb0c4', mult: [9, 13], value: 8500 },
    { id: 'exotic', name: 'Exotic', color: '#3fffe0', glow: '#d2fff8', mult: [15, 24], value: 26000 },
  ],
  // Rarity weights per ore (same order as `rarities`). Mixed ores average by count.
  odds: {
    stone: [92, 8, 0, 0, 0, 0, 0],
    copper: [55, 35, 9, 1, 0, 0, 0],
    iron: [30, 40, 24, 5, 1, 0, 0],
    frost: [10, 30, 38, 17, 4, 1, 0],
    gold: [2, 12, 32, 33, 16, 4, 1],
    void: [0, 3, 15, 34, 30, 13, 5],
    emberstone: [0, 1, 10, 32, 34, 17, 6],
    verdantite: [0, 0, 6, 26, 36, 22, 10],
    stormglass: [0, 0, 3, 20, 36, 27, 14],
    moonsilver: [0, 0, 1, 14, 34, 32, 19],
    solarium: [0, 0, 0, 9, 30, 36, 25],
    dragonscale: [0, 0, 0, 5, 25, 38, 32],
    nebulite: [0, 0, 0, 2, 20, 38, 40],
    prismite: [0, 0, 0, 0, 14, 36, 50],
    starheart: [0, 0, 0, 0, 8, 32, 60],
  },
  extraOreShift: 0.04, // every ore past the first moves this share of each tier's weight one tier up
  oreValue: Object.fromEntries(ORES.map((o) => [o.id, o.value])), // Cash when sold (ORES[].value)
  // Hammer mini-game: a ring shrinks onto the target; tap when they meet.
  hammer: { taps: 5, ringTime: 1.05, speedUp: 0.9, perfect: 0.11, great: 0.26, scores: { perfect: 1, great: 0.65, ok: 0.3, late: 0.1 } },
  qualityWeight: 0.65, // share of the damage roll decided by hammer quality (the rest is luck)
  flawless: 1.1, // all-PERFECT bonus multiplier
  // Cinematic beats (s).
  beats: { drop: 0.45, melt: 2.1, pour: 2.3, carry: 0.7, quench: 1.9, roulette: 1.7 },
}

// --- Upgrade stall (shop/upgrades.js): permanent boosts bought with Cash ------------------------
// cost = base * growth^level. Effects: bag = +1 ore slot per level, luck = better forge odds,
// train = more Damage per training hit, speed = faster walking.
export const BOOSTS = [
  { id: 'bag', name: 'Ore Bag', desc: 'Carry more ore each run', max: 40, cost: 50, growth: 1.34, per: 1, unit: '', color: '#e8892f' },
  { id: 'luck', name: 'Luck Boost', desc: 'Better odds at the forge', max: 25, cost: 300, growth: 1.42, per: 2, unit: '%', color: '#2fae4a' },
  { id: 'train', name: 'Training Boost', desc: 'More power from training pads', max: 25, cost: 300, growth: 1.42, per: 2, unit: '%', color: '#2a6fe0' },
  { id: 'speed', name: 'Walk Speed', desc: 'Run around the hub faster', max: 10, cost: 200, growth: 1.6, per: 4, unit: '%', color: '#f0b01a' },
]

// --- Daily Rewards (shop/daily.js) -----------------------------------------------------------------
// A 28-day calendar on the server's clock (one new day per UTC day; the backend's DAILY_DAYS must
// match). Without a server (or for guests) it runs on this browser's clock. Skips cost Cash.
// Reward kinds (meta/rewards.js): cash, ore (n of an ore id; past the bag's room it pays the ore's
// Cash value), damage (+n base Damage), gun (a fixed forged gun; rarity index into FORGE.rarities),
// item (n of an ITEMS id: potions, eggs), armor / aura / pet (a catalog id).
export const DAILY = {
  skip1: 1500, // Cash: unlock the next day now
  skip7: 9000, // Cash: unlock the next seven days now
  days: [
    { kind: 'cash', n: 150 }, { kind: 'item', id: 'dmgMini', n: 1 }, { kind: 'ore', ore: 'iron', n: 2 }, { kind: 'damage', n: 25 },
    { kind: 'cash', n: 400 }, { kind: 'item', id: 'luckMini', n: 1 },
    { kind: 'gun', name: 'Nova Striker', t: 'rifle', o: 'void', r: 3 },
    { kind: 'item', id: 'cashMini', n: 2 }, { kind: 'ore', ore: 'frost', n: 1 }, { kind: 'item', id: 'dragonEgg', n: 1 }, { kind: 'cash', n: 900 },
    { kind: 'damage', n: 120 }, { kind: 'item', id: 'luck', n: 1 },
    { kind: 'armor', id: 'tideCrest' },
    { kind: 'cash', n: 1500 }, { kind: 'ore', ore: 'gold', n: 2 }, { kind: 'item', id: 'dmg', n: 2 }, { kind: 'damage', n: 250 },
    { kind: 'item', id: 'cash', n: 1 }, { kind: 'item', id: 'luckMini', n: 3 },
    { kind: 'armor', id: 'aquaScales' },
    { kind: 'damage', n: 400 }, { kind: 'ore', ore: 'void', n: 1 }, { kind: 'item', id: 'dmg', n: 3 }, { kind: 'cash', n: 4000 },
    { kind: 'item', id: 'luck', n: 2 }, { kind: 'ore', ore: 'void', n: 2 },
    { kind: 'gun', name: 'Riptide Breaker', t: 'launcher', o: 'frost', r: 5 },
  ],
}

// --- FARM button (shop/farm.js) -----------------------------------------------------------------
export const FARM = { key: 'KeyF' } // teleports to your best unlocked training lane

// =================================================================================================
// Progression systems (src/meta/): items + potions, armor, auras, pets + eggs, titles, the Index,
// Rebirth + offline training, the Lucky Wheel and the Advent Calendar. Every price is Cash.
// Rarity tiers everywhere index FORGE.rarities (0 Common .. 6 Exotic).
// =================================================================================================

// --- Rebirth (meta/rebirth.js): resets Power (base Damage, the bottom upgrades) and Level -------
// r = rebirths done so far.
export const REBIRTH = {
  // Level needed for the next rebirth: levels[r] for the first ones (a quick first rebirth, then
  // even steps through the Dungeon's rebirth gates), +3 per rebirth after the table.
  levels: [12, 21, 25, 28, 30],
  level: (r) => (r < REBIRTH.levels.length ? REBIRTH.levels[r] : REBIRTH.levels.at(-1) + 3 * (r - REBIRTH.levels.length + 1)),
  damage: (r) => (r <= 0 ? 1 : 1.5 * Math.pow(1.25, r - 1)), // damage multiplier after r rebirths
  train: (r) => Math.pow(1.6, r), // training pad power after r rebirths
  offlineHours: (r) => 3 + r, // offline training is paid for at most this long
  skipCost: (r) => Math.round(2500 * Math.pow(3.2, r)), // Cash: rebirth without the Level
  autoCost: 45000, // Cash, once: Auto Rebirth (rebirths by itself as soon as the Level is reached)
  secondGun: 5, // rebirths that open the second weapon slot...
  secondGunShare: 0.5, // ...which adds this share of its gun's power
  tokens: 1, // rebirth tokens per rebirth
}
// Offline training: while away (at least minAway s), your best training pad keeps going at `rate`
// hits per second, up to REBIRTH.offlineHours.
export const OFFLINE = { minAway: 120, rate: 0.35 }

// --- Items (meta/items.js): potions are timed boosts; eggs hatch into pets ----------------------
// effect damage/cash: x mult while active; luck: +add to the forge's luck. Using a potion that is
// already running adds its time.
export const ITEMS = {
  dmgMini: { name: 'Mini Damage Potion', kind: 'potion', effect: 'damage', mult: 1.5, secs: 300, r: 0, color: '#ff4a5a' },
  dmg: { name: 'Damage Potion', kind: 'potion', effect: 'damage', mult: 2, secs: 900, r: 2, color: '#ff2a4a' },
  luckMini: { name: 'Mini Luck Potion', kind: 'potion', effect: 'luck', add: 0.25, secs: 300, r: 0, color: '#3fcf5a' },
  luck: { name: 'Luck Potion', kind: 'potion', effect: 'luck', add: 0.6, secs: 900, r: 2, color: '#2fbf4a' },
  cashMini: { name: 'Mini Cash Potion', kind: 'potion', effect: 'cash', mult: 1.5, secs: 300, r: 0, color: '#ffb02e' },
  cash: { name: 'Cash Potion', kind: 'potion', effect: 'cash', mult: 2, secs: 900, r: 2, color: '#ff9a1a' },
  brickEgg: { name: 'Brick Egg', kind: 'egg', r: 0, color: '#d9773a', spots: '#ffd21f' },
  frostEgg: { name: 'Frost Egg', kind: 'egg', r: 2, color: '#7fdcff', spots: '#ffffff' },
  nebulaEgg: { name: 'Nebula Egg', kind: 'egg', r: 4, color: '#6a3aff', spots: '#5ff4ff' },
  dragonEgg: { name: 'Dragon Egg', kind: 'egg', r: 3, color: '#d8302b', spots: '#ffd21f' },
}
export const ITEM_MAX = 9999 // of one item

// --- Pets (meta/pets.js): hatched from eggs, up to `slots` follow you and add Damage ---------------
export const PETS = {
  slots: 3, // equipped at once (+1 at Rebirth 3)
  slotsRebirth: 3,
  max: 60, // owned
  // bonus = +Damage fraction while equipped. Looks: body/belly colours, ears, extras.
  list: [
    { id: 'pup', name: 'Brick Pup', r: 0, bonus: 0.04, body: '#c98d4b', belly: '#f1d3a6', ears: 'flop' },
    { id: 'kitten', name: 'Pebble Cat', r: 0, bonus: 0.05, body: '#9a9aa8', belly: '#e9e9f2', ears: 'point' },
    { id: 'chick', name: 'Sunny Chick', r: 0, bonus: 0.05, body: '#ffd21f', belly: '#fff1a0', ears: 'none', beak: '#ff8a1a' },
    { id: 'bunny', name: 'Clover Bunny', r: 1, bonus: 0.08, body: '#f4f4f8', belly: '#ffd0e0', ears: 'long' },
    { id: 'fox', name: 'Copper Fox', r: 1, bonus: 0.09, body: '#e8762e', belly: '#fff1e0', ears: 'point', tail: true },
    { id: 'piglet', name: 'Mud Piglet', r: 1, bonus: 0.08, body: '#ff9ab8', belly: '#ffc8d8', ears: 'flop' },
    { id: 'penguin', name: 'Ice Waddler', r: 2, bonus: 0.13, body: '#23264a', belly: '#ffffff', ears: 'none', beak: '#ffb02e' },
    { id: 'owl', name: 'Night Owl', r: 2, bonus: 0.14, body: '#7a5a3a', belly: '#e8d2a6', ears: 'tuft', beak: '#ffd21f' },
    { id: 'frostFox', name: 'Frost Fox', r: 2, bonus: 0.15, body: '#bfefff', belly: '#ffffff', ears: 'point', tail: true },
    { id: 'bear', name: 'Honey Bear', r: 3, bonus: 0.22, body: '#8a5a2a', belly: '#e8b878', ears: 'round' },
    { id: 'drake', name: 'Ember Drake', r: 3, bonus: 0.25, body: '#d8302b', belly: '#ffb02e', ears: 'horn', wings: '#ff8a1a' },
    { id: 'glacier', name: 'Glacier Drake', r: 4, bonus: 0.4, body: '#5fd2ff', belly: '#e8fbff', ears: 'horn', wings: '#ffffff' },
    { id: 'phoenix', name: 'Sun Phoenix', r: 4, bonus: 0.45, body: '#ffb02e', belly: '#fff1a0', ears: 'tuft', wings: '#ff4a2a', beak: '#ff4a2a' },
    { id: 'voidCat', name: 'Void Lynx', r: 5, bonus: 0.75, body: '#2a1a5a', belly: '#8a3fff', ears: 'tuft', tail: true, glow: '#d9b8ff' },
    { id: 'starDrake', name: 'Star Wyrm', r: 6, bonus: 1.2, body: '#1a1a3a', belly: '#5ff4ff', ears: 'horn', wings: '#d2fff8', glow: '#5ff4ff' },
  ],
  // Hatch odds (weights) per egg, by pet id. Eggs are sold for Cash at the Pets stall / Nebula Egg.
  eggs: {
    brickEgg: { cost: 2500, odds: { pup: 40, kitten: 30, chick: 20, bunny: 6, fox: 3, piglet: 1 } },
    frostEgg: { cost: 30000, odds: { bunny: 30, piglet: 22, penguin: 22, frostFox: 14, owl: 9, bear: 3 } },
    dragonEgg: { cost: 0, odds: { fox: 30, owl: 28, bear: 22, drake: 15, glacier: 4, phoenix: 1 } },
    nebulaEgg: { cost: 180000, odds: { owl: 30, bear: 28, drake: 22, glacier: 12, phoenix: 6, voidCat: 1.8, starDrake: 0.2 } },
  },
}

// --- Armor (meta/gear.js): one helmet + one chest; +Max HP and +Damage in the dungeon -------------
export const ARMOR = [
  { id: 'leatherCap', name: 'Leather Cap', slot: 'helmet', r: 0, hp: 0.1, dmg: 0.02, color: '#8a5a2a', trim: '#c98d4b', src: 'Index Lv 2' },
  { id: 'paddedVest', name: 'Padded Vest', slot: 'chest', r: 0, hp: 0.15, dmg: 0.02, color: '#6b5a3a', trim: '#c9b88a', src: 'Index Lv 4' },
  { id: 'ironHelm', name: 'Rivet Helm', slot: 'helmet', r: 1, hp: 0.2, dmg: 0.04, color: '#b9c4d6', trim: '#55606e', src: 'Buy', cost: 18000 },
  { id: 'ironPlate', name: 'Rivet Plate', slot: 'chest', r: 1, hp: 0.3, dmg: 0.04, color: '#b9c4d6', trim: '#55606e', src: 'Buy', cost: 26000 },
  { id: 'frostHelm', name: 'Frostbite Helm', slot: 'helmet', r: 3, hp: 0.35, dmg: 0.08, color: '#bfefff', trim: '#2f8bff', src: 'Advent Day 7' },
  { id: 'snowGuard', name: 'Snowdrift Guard', slot: 'chest', r: 3, hp: 0.5, dmg: 0.08, color: '#ffffff', trim: '#5fd2ff', src: 'Advent Day 14' },
  { id: 'tideCrest', name: 'Tide Crest', slot: 'helmet', r: 4, hp: 0.5, dmg: 0.12, color: '#3fd2ff', trim: '#ffd21f', src: 'Daily Day 14' },
  { id: 'aquaScales', name: 'Aqua Scales', slot: 'chest', r: 4, hp: 0.75, dmg: 0.12, color: '#1aa3c9', trim: '#ffd21f', src: 'Daily Day 21' },
  { id: 'starCrown', name: 'Starlit Crown', slot: 'helmet', r: 5, hp: 0.8, dmg: 0.2, color: '#ffd21f', trim: '#ff4f7a', src: 'Advent Day 21' },
]

// --- Auras (meta/gear.js): one equipped, a particle halo around you + a small bonus ---------------
export const AURAS = [
  { id: 'starlight', name: 'Starlight', src: 'Rebirth once', need: { rebirths: 1 }, dmg: 0.05, luck: 0, colors: ['#ffffff', '#fff1a0'], sprite: 'sparkle' },
  { id: 'ember', name: 'Ember Halo', src: 'Rebirth 3 times', need: { rebirths: 3 }, dmg: 0.1, luck: 0, colors: ['#ff8a1a', '#ffd21f'], sprite: 'dot' },
  { id: 'frostPetals', name: 'Frost Petals', src: 'Index Lv 6', dmg: 0.06, luck: 0.1, colors: ['#bfefff', '#ffffff'], sprite: 'flake' },
  { id: 'snowfall', name: 'Snowfall', src: 'Advent Day 25', dmg: 0.15, luck: 0.15, colors: ['#ffffff', '#5fd2ff'], sprite: 'flake' },
  { id: 'clover', name: 'Lucky Clover', src: 'Buy', cost: 120000, dmg: 0, luck: 0.25, colors: ['#3fcf5a', '#c8ffb0'], sprite: 'sparkle' },
  { id: 'voidVortex', name: 'Void Vortex', src: 'Buy', cost: 1500000, dmg: 0.3, luck: 0.2, colors: ['#8a3fff', '#d9b8ff', '#2a1a5a'], sprite: 'sparkle' },
]

// --- Titles (meta/gear.js): shown over your head; unlocked by milestones ----------------------------
export const TITLES = [
  { id: 'rookie', name: 'Rookie', need: 'Start playing', color: '#ffffff' },
  { id: 'delver', name: 'Dungeon Delver', need: 'Reach Stage 5', color: '#7dff5a', test: (s) => s.stage >= 5 },
  { id: 'kingslayer', name: 'Kingslayer', need: 'Defeat a boss', color: '#ff6b6b', test: (s) => Object.keys(s.kills).some((k) => +k % 5 === 0) },
  { id: 'smith', name: 'Forgehand', need: 'Own 5 forged guns', color: '#ffb12e', test: (s) => s.forged.length >= 5 },
  { id: 'reborn', name: 'Reborn', need: 'Rebirth once', color: '#c07bff', test: (s) => s.rebirths >= 1 },
  { id: 'tamer', name: 'Beast Tamer', need: 'Own 5 pets', color: '#5ff4ff', test: (s) => s.pets.length >= 5 },
  { id: 'scholar', name: 'Scholar', need: 'Index Lv 5', color: '#3fa2ff', test: (s, idx) => idx.level >= 5 },
  { id: 'festive', name: 'Festive Spirit', need: 'Open 10 Advent doors', color: '#ff4f7a', test: (s, idx, adv) => adv >= 10 },
  { id: 'legend', name: 'Living Legend', need: 'Rebirth 10 times', color: '#ffd21f', test: (s) => s.rebirths >= 10 },
]

// --- Index (meta/indexbook.js): discover things, tap them for XP, level up for rewards -------------
// XP per discovery by rarity tier. Monsters have their own % track (World 1 = stages 1..monsters).
export const INDEX = {
  xp: [10, 15, 20, 30, 40, 60, 90],
  levels: [25, 70, 140, 240, 380, 560, 800, 1100, 1500, 2000, 2700, 3600], // total XP per level
  // One reward per level (level n = levels[n-1]): bag slots, +Damage / +Luck fractions, gear.
  rewards: [
    { kind: 'bag', n: 1 }, { kind: 'armor', id: 'leatherCap' }, { kind: 'dmgPct', n: 0.05 }, { kind: 'armor', id: 'paddedVest' },
    { kind: 'luckPct', n: 0.05 }, { kind: 'aura', id: 'frostPetals' }, { kind: 'bag', n: 2 }, { kind: 'dmgPct', n: 0.1 },
    { kind: 'luckPct', n: 0.1 }, { kind: 'bag', n: 2 }, { kind: 'dmgPct', n: 0.15 }, { kind: 'item', id: 'nebulaEgg', n: 1 },
  ],
  monsters: 30, // World 1 entries (one per stage: DUNGEON.zones)
  // Monster milestones: share discovered -> reward; the share is also +Boss Damage (bossPer per 1%).
  monsterRewards: [
    { at: 0.1, reward: { kind: 'item', id: 'dmg', n: 2 } },
    { at: 0.25, reward: { kind: 'item', id: 'luck', n: 2 } },
    { at: 0.5, reward: { kind: 'item', id: 'frostEgg', n: 1 } },
    { at: 0.75, reward: { kind: 'item', id: 'cash', n: 3 } },
    { at: 1, reward: { kind: 'item', id: 'nebulaEgg', n: 1 } },
  ],
  bossPer: 0.5, // +Boss Damage % per 1% of monsters discovered
}

// --- Lucky Wheel (meta/wheel.js; the backend rolls: its SPIN_WEDGES ids + weights must match) ------
// Free spins accrue on the server (one every 15 min, up to 5). More spins are bought with Cash.
// The exclusive is guaranteed after `pity` spins without it.
export const WHEEL = {
  pity: 100,
  // Clockwise from the top. prize: a reward (meta/rewards.js); label: what the wedge shows.
  wedges: [
    { id: 'exclusive', weight: 0.5, label: '???', prize: { kind: 'gun', name: 'Prism Reaper', t: 'launcher', o: 'void', r: 6 }, bg: 'ex' },
    { id: 'cash', weight: 40.5, label: '+800', prize: { kind: 'cash', n: 800 }, bg: 'red' },
    { id: 'luck', weight: 14, label: '3x', prize: { kind: 'item', id: 'luck', n: 3 }, bg: 'cream' },
    { id: 'ore', weight: 10, label: '5x', prize: { kind: 'ore', ore: 'best', n: 5 }, bg: 'red' },
    { id: 'potions', weight: 3, label: '+3', prize: { kind: 'bundle', list: [{ kind: 'item', id: 'dmgMini', n: 3 }, { kind: 'item', id: 'luckMini', n: 3 }, { kind: 'item', id: 'cashMini', n: 3 }] }, bg: 'cream' },
    { id: 'damagePot', weight: 17, label: '2x', prize: { kind: 'item', id: 'dmg', n: 2 }, bg: 'red' },
    { id: 'spin', weight: 10, label: '+1', prize: { kind: 'spin', n: 1 }, bg: 'cream' },
    { id: 'power', weight: 5, label: '+13%', prize: { kind: 'powerPct', n: 0.13 }, bg: 'red' },
  ],
  buy: [
    { n: 1, cost: 1800, deal: 900 }, // the deal price once per day (Daily Deal!)
    { n: 3, cost: 5000 },
    { n: 10, cost: 15000 },
  ],
}

// --- Advent Calendar (meta/advent.js; the backend's clock decides the day) -------------------------
// Doors 1..25 open on their December day (UTC). A missed day freezes; thawing it costs Cash. The
// four presents (days 7, 14, 21, 25) open once every door up to their day is open.
export const ADVENT = {
  days: 25,
  thawCost: (day) => 2500 + day * 500,
  // Door grid (8 columns x 5 rows): [day, col, row, colSpan, rowSpan, colour].
  layout: [
    [7, 1, 1, 2, 2, 'blue'], [11, 3, 1, 1, 1, 'purple'], [2, 4, 1, 1, 1, 'teal'], [19, 5, 1, 1, 1, 'purple'], [8, 6, 1, 1, 1, 'teal'], [14, 7, 1, 2, 2, 'blue'],
    [16, 3, 2, 1, 1, 'ice'], [23, 4, 2, 1, 1, 'gold'], [3, 5, 2, 1, 1, 'green'], [12, 6, 2, 1, 1, 'teal'],
    [18, 1, 3, 1, 1, 'blue'], [5, 2, 3, 1, 1, 'blue'], [22, 3, 3, 1, 1, 'purple'], [25, 4, 3, 2, 3, 'gold'], [1, 6, 3, 1, 1, 'blue'], [10, 7, 3, 1, 1, 'white'], [20, 8, 3, 1, 1, 'white'],
    [21, 1, 4, 2, 2, 'blue'], [9, 3, 4, 1, 1, 'green'], [4, 6, 4, 1, 1, 'ice'], [24, 7, 4, 1, 1, 'white'], [15, 8, 4, 1, 2, 'gold'],
    [6, 3, 5, 1, 1, 'gold'], [17, 6, 5, 1, 1, 'green'], [13, 7, 5, 1, 1, 'gold'],
  ],
  rewards: {
    1: { kind: 'cash', n: 500 }, 2: { kind: 'item', id: 'dmgMini', n: 2 }, 3: { kind: 'ore', ore: 'frost', n: 2 }, 4: { kind: 'item', id: 'luckMini', n: 2 },
    5: { kind: 'damage', n: 80 }, 6: { kind: 'item', id: 'brickEgg', n: 2 },
    7: { kind: 'gun', name: 'Peppermint Popper', t: 'smg', o: 'frost', r: 3 },
    8: { kind: 'cash', n: 1500 }, 9: { kind: 'item', id: 'cashMini', n: 3 }, 10: { kind: 'ore', ore: 'gold', n: 2 }, 11: { kind: 'item', id: 'dmg', n: 2 },
    12: { kind: 'damage', n: 300 }, 13: { kind: 'item', id: 'frostEgg', n: 1 },
    14: { kind: 'gun', name: 'Sleigh Bell Blaster', t: 'shotgun', o: 'gold', r: 4 },
    15: { kind: 'cash', n: 4000 }, 16: { kind: 'item', id: 'luck', n: 2 }, 17: { kind: 'ore', ore: 'void', n: 2 }, 18: { kind: 'item', id: 'cash', n: 2 },
    19: { kind: 'damage', n: 900 }, 20: { kind: 'item', id: 'dmg', n: 3 },
    21: { kind: 'gun', name: 'Frostfall Sniper', t: 'sniper', o: 'frost', r: 5 },
    22: { kind: 'cash', n: 12000 }, 23: { kind: 'item', id: 'nebulaEgg', n: 1 }, 24: { kind: 'item', id: 'luck', n: 3 },
    25: { kind: 'gun', name: 'Snow Globe Cannon', t: 'launcher', o: 'frost', r: 6 },
  },
  gifts: {
    7: { kind: 'armor', id: 'frostHelm' },
    14: { kind: 'armor', id: 'snowGuard' },
    21: { kind: 'armor', id: 'starCrown' },
    25: { kind: 'bundle', list: [{ kind: 'aura', id: 'snowfall' }, { kind: 'pet', id: 'glacier' }] },
  },
}

// --- Quests (meta/quests.js; the hub's Quests board + the HUD's quest button) ----------------------
// Three daily quests (picked from `pool` by the UTC date) and a weekly chain (one step at a time,
// counted from the start of the UTC week, Monday). Progress is counted by state.track(kind, n).
// Kinds: kill (dungeon enemies), boss (dungeon bosses), clear (dungeon waves cleared), forge (guns
// forged), train (training hits), hatch (eggs hatched), spin (Lucky Wheel spins), enchant (rolls),
// workshop (gun upgrades). cash = the reward in Cash as a multiple of one clear of your best
// stage (DUNGEON.cash), so it keeps up with your progress; item = an extra reward (meta/rewards.js).
export const QUESTS = {
  daily: 3,
  pool: [
    { id: 'kill', kind: 'kill', text: 'Defeat {n} dungeon enemies', n: 40, cash: 3 },
    { id: 'clear', kind: 'clear', text: 'Clear {n} dungeon waves', n: 12, cash: 3 },
    { id: 'boss', kind: 'boss', text: 'Defeat {n} bosses', n: 3, cash: 4 },
    { id: 'forge', kind: 'forge', text: 'Forge {n} guns', n: 4, cash: 4 },
    { id: 'train', kind: 'train', text: 'Land {n} training hits', n: 500, cash: 2 },
    { id: 'hatch', kind: 'hatch', text: 'Hatch {n} eggs', n: 2, cash: 3 },
    { id: 'spin', kind: 'spin', text: 'Spin the Lucky Wheel {n} times', n: 2, cash: 2 },
    { id: 'enchant', kind: 'enchant', text: 'Enchant a gun {n} times', n: 3, cash: 3 },
    { id: 'workshop', kind: 'workshop', text: 'Upgrade a gun at the Workshop {n} times', n: 2, cash: 3 },
  ],
  // All three dailies claimed: this bonus.
  dailyBonus: { kind: 'item', id: 'luck', n: 1 },
  weekly: [
    { kind: 'kill', text: 'Defeat {n} dungeon enemies', n: 250, cash: 10, item: { kind: 'item', id: 'dmg', n: 2 } },
    { kind: 'forge', text: 'Forge {n} guns', n: 20, cash: 12, item: { kind: 'item', id: 'luck', n: 2 } },
    { kind: 'boss', text: 'Defeat {n} bosses', n: 20, cash: 15, item: { kind: 'item', id: 'frostEgg', n: 1 } },
    { kind: 'enchant', text: 'Enchant a gun {n} times', n: 15, cash: 18, item: { kind: 'item', id: 'cash', n: 2 } },
    { kind: 'train', text: 'Land {n} training hits', n: 6000, cash: 25, item: { kind: 'item', id: 'nebulaEgg', n: 1 } },
  ],
}

// --- Workshop (meta/workshop.js; the hub's Workshop): upgrade a forged gun level by level ----------
// Each level adds `per` to the gun's power (x (1 + per x level)). A level costs Cash (the gun's
// rarity value x cashK x growth^level) and `fodder` other forged guns of at least the same rarity
// (never locked or equipped ones), so spare guns are merged instead of sold.
export const WORKSHOP = {
  max: 20,
  per: 0.05,
  cashK: 6,
  growth: 1.32,
  fodder: (level) => (level < 5 ? 1 : level < 12 ? 2 : 3),
}

// --- Enchant (meta/enchant.js; the hub's Enchant stall): random perks on a forged gun -----------------
// A gun has 1 perk slot (2 from Legendary up). A roll re-rolls every slot; its Cash cost grows with
// every roll of that gun (cost x growth^rolls). Each perk rolls a tier (weights) for its value.
// Perks act while the gun is your Fight gun (meta/bonus.js): dmg = +Damage, crit = +crit chance,
// boss = +Boss Damage, cash = +dungeon Cash, ore = chance of an extra ore per kill.
export const ENCHANT = {
  slots: (rarity) => (rarity >= 4 ? 2 : 1),
  cost: (rarity) => Math.round(400 * Math.pow(3.2, rarity)),
  growth: 1.18,
  tiers: [
    { name: 'I', weight: 50, k: 1 },
    { name: 'II', weight: 30, k: 2 },
    { name: 'III', weight: 14, k: 3.2 },
    { name: 'IV', weight: 5, k: 4.6 },
    { name: 'V', weight: 1, k: 7 },
  ],
  perks: [
    { id: 'dmg', name: 'Sharpened', desc: 'Damage', base: 0.06, color: '#ff5a5a' },
    { id: 'crit', name: 'Keen', desc: 'Crit chance', base: 0.02, color: '#ffd21f' },
    { id: 'boss', name: 'Kingslayer', desc: 'Boss Damage', base: 0.1, color: '#ff8a1a' },
    { id: 'cash', name: 'Greedy', desc: 'Dungeon Cash', base: 0.08, color: '#3fcf5a' },
    { id: 'ore', name: 'Prospector', desc: 'Extra ore chance', base: 0.03, color: '#5fd2ff' },
  ],
}
