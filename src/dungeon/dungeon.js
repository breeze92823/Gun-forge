import { Box3, CylinderGeometry, DodecahedronGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Ray, Vector3 } from 'three'
import { DUNGEON, ORES } from '../config.js'
import { player, resetPlayer } from '../player.js'
import { getYaw, syncYawToPlayer } from '../camera.js'
import { getMode, isFirstPerson, setMode } from '../modes.js'
import { isLocked } from '../input.js'
import { segmentClear } from '../physics.js'
import { addCash, addOre, addXp, set, state, tutorialReached, unlockStage } from '../state.js'
import { STEP } from '../tutorial.js'
import { label } from '../propkit.js'
import { beamMaterial } from '../fx/shaders.js'
import { burst } from '../fx/particles.js'
import { addSpot } from '../hub/interact.js'
import { cashMult, maxHp, shotDamage } from '../meta/bonus.js'
import * as hud from '../hud/hud.js'
import * as sfx from '../audio/sfx.js'
import * as dsfx from './dsfx.js'
import * as juice from './juice.js'
import { LANE_END, buildArena, isBossStage, toWorld, zoneAt, zoneBack, zoneFace, zoneFront } from './arena.js'
import { HEIGHT, RADIUS, makeEnemy } from './enemy.js'
import { drawShot, installWeapon, updateWeapon } from './weapon.js'
import { makeSign } from './sign.js'

// The dungeon: walk into the hub's DUNGEON gate to fight in a lane of DUNGEON.zones stages.
//  - The lane (arena.js) is built once, far from the hub; entering teleports the player to the
//    yard of their highest unlocked stage, in first person, with the dungeon HUD.
//  - The zone the player stands in is the live stage: its enemies walk out of the glowing room
//    and chase the player; in melee range they swing. HP regenerates after a quiet spell; at 0
//    the player is knocked back to the lobby. Walking into another zone swaps the wave.
//  - The gun auto-fires while the crosshair is on an enemy (touch and mouse alike); holding the
//    mouse button (pointer locked) fires anyway. Magazine + reload. Shots can crit.
//  - Every kill bursts the enemy into bricks (juice.js) and drops an ore (the last kill of a wave
//    drops the stage's best; bosses drop two of it plus one of the next tier). E collects every
//    ore in reach. Kills chain into streaks (DOUBLE KILL...).
//  - Killing the wave clears the stage: the room turns green, Cash + XP, the next stage unlocks
//    (first clear: the room becomes passable into the next zone) and the exit portal opens.
//    The wave returns after DUNGEON.respawn s to farm again. Every bossEvery-th stage is a boss.
// The tutorial (tutorial.js) advances on entering, clearing, collecting and leaving by the portal.
const E = DUNGEON.enemy
const G = DUNGEON.gun
const O = DUNGEON.origin
const N = DUNGEON.zones
const KINDS = E.kinds

export const stageName = (k) => `${KINDS[(k - 1) % KINDS.length].name}${isBossStage(k) ? ' King' : ''}`
const bossScale = (k) => DUNGEON.bossScale + (k / DUNGEON.bossEvery - 1) * 0.08

export function createDungeon(scene, { gate }) {
  const arena = buildArena(scene)
  installWeapon(scene)
  juice.installJuice(scene)

  let active = false
  let stage = 1 // the zone the player is in
  let enemies = []
  let total = 0
  let killed = 0
  let phase = 'fight' // 'fight' | 'cleared' | 'ko'
  const timers = new Map() // zone -> s until its cleared wave respawns
  let koT = 0
  let hpMax = DUNGEON.player.hp
  let hp = hpMax
  let sinceHit = 99
  let ammo = G.magazine
  let reloadT = 0
  let cooldown = 0
  let idleT = 0
  let held = false
  let prevMode = 'character'
  let lastName = ''
  let entryCooldown = 0 // s before the hub gate may pull the player in again
  let portalOpen = false // the exit portal, once a stage has been cleared this visit
  let streak = 0
  let sinceKill = 99
  let slow = 0 // hit-stop: s of slowed enemies after a kill
  const objective = { text: null, sub: '' } // main.js shows it (the tutorial's text wins)
  const setObj = (text, sub = '') => {
    objective.text = text
    objective.sub = sub
  }

  // Mouse: holding the button while the pointer is locked fires (the first click only locks).
  window.addEventListener('pointerdown', (e) => {
    if (active && e.button === 0 && e.pointerType === 'mouse' && isLocked()) held = true
  })
  window.addEventListener('pointerup', (e) => e.button === 0 && (held = false))
  window.addEventListener('blur', () => (held = false))

  // --- Hub gate: "STAGE N" on the curtain, walk in to enter ----------------------------
  const gateSign = makeSign(13, 6.5)
  gateSign.mesh.position.set(gate.x - 0.15, 6.6, gate.z)
  gateSign.mesh.rotation.y = -Math.PI / 2
  scene.add(gateSign.mesh)
  const drawGate = () =>
    gateSign.draw([
      { text: `STAGE ${state.stage}`, size: 0.32, y: 0.42, color: '#ffffff', outline: '#7a1aa8', alpha: 0.85 },
      { text: `Suggested Damage: ${hud.formatNum(DUNGEON.suggested(state.stage))}`, size: 0.12, y: 0.68, color: '#ffe3ff', outline: '#5a0f80', alpha: 0.85 },
    ])
  const hubReturn = { x: gate.x - 9, y: 0.2, z: gate.z }

  // --- Ores on the ground -----------------------------------------------------------------
  const ores = [] // { group, rock, def, tier, x, z, vy, y, landed, t, pick }
  const oreSpot = addSpot({
    x: 0, y: 0, z: 0, radius: 3.4, height: 2.2, text: 'Collect',
    enabled: () => active && nearestOre(3.4) !== null,
    action: () => collectNear(),
  })
  const leaveSpot = addSpot({
    x: arena.portal.x, y: 0, z: arena.portal.z, radius: 3.4, height: 3, text: 'Leave',
    enabled: () => active && portalOpen && phase !== 'ko',
    action: () => leave('portal'),
  })

  const oreGeo = new DodecahedronGeometry(0.6, 0)
  const shardGeo = new OctahedronGeometry(0.2, 0)
  const oreMats = new Map()
  function oreMaterials(def) {
    let m = oreMats.get(def.id)
    if (!m) {
      m = {
        rock: new MeshStandardMaterial({ color: def.color, roughness: 0.7, flatShading: true, emissive: def.color, emissiveIntensity: def.r >= 4 ? 0.25 : 0.05 }),
        shard: new MeshStandardMaterial({ color: def.glow, emissive: def.glow, emissiveIntensity: 0.9 + def.r * 0.15, roughness: 0.3, flatShading: true }),
      }
      oreMats.set(def.id, m)
    }
    return m
  }

  // Throws an ore of tier `tier` out of (x, y, z); it arcs, bounces and settles in the lane.
  function dropOre(tier, x, y, z) {
    const def = ORES[Math.max(0, Math.min(ORES.length - 1, tier))]
    while (ores.length >= DUNGEON.groundOres) removeOre(ores.find((o) => !o.pick) ?? ores[0])
    const mats = oreMaterials(def)
    const group = new Group()
    const rock = new Mesh(oreGeo, mats.rock)
    rock.castShadow = true
    const shards = 4 + Math.min(4, def.r)
    for (let i = 0; i < shards; i++) {
      const s = new Mesh(shardGeo, mats.shard)
      const ang = (i / shards) * Math.PI * 2
      s.position.set(Math.cos(ang) * 0.45, 0.2 + (i % 2) * 0.28, Math.sin(ang) * 0.45)
      s.scale.y = 1.8 + def.r * 0.15
      rock.add(s)
    }
    const beamH = 7 + def.r * 2.5
    const beam = new Mesh(new CylinderGeometry(0.5 + def.r * 0.05, 0.5 + def.r * 0.05, beamH, 16, 1, true), beamMaterial(def.glow, 1.2 + def.r * 0.25, 0.45))
    beam.position.y = beamH / 2
    beam.scale.y = 0.01
    const name = label(def.name, 0.75, { color: '#ffffff', outline: '#10142b' })
    name.position.y = 2.55
    const value = label(`$${hud.formatNum(def.value)}`, 0.6, { color: '#9cff3a', outline: '#10142b' })
    value.position.y = 1.95
    group.add(rock, beam, name, value)
    // Never inside a wall; anywhere along the zone.
    let tx = x + (Math.random() - 0.5) * 3
    let tz = z + (Math.random() - 0.5) * 3
    // Not in the player's face: at least 4 m away, pushed out along the line from the player.
    const px = player.position.x
    const pz = player.position.z
    const pd = Math.hypot(tx - px, tz - pz)
    if (pd < 4) {
      const ux = pd > 0.01 ? (tx - px) / pd : 0
      const uz = pd > 0.01 ? (tz - pz) / pd : -1
      tx = px + ux * 4
      tz = pz + uz * 4
    }
    const lx = Math.max(-DUNGEON.halfWidth + 2, Math.min(DUNGEON.halfWidth - 2, tx - O.x))
    const lz = Math.max(zoneBack(stage) + 2, Math.min(zoneFront(stage) - 2, tz - O.z))
    const w = toWorld(lx, lz)
    const o = { group, rock, beam, def, tier: ORES.indexOf(def), x: w.x, z: w.z, sx: x, sz: z, y, vy: 6 + Math.random() * 2, t: 0, landed: false, pick: 0 }
    group.position.set(x, y, z)
    scene.add(group)
    ores.push(o)
    return o
  }
  function removeOre(o) {
    if (!o) return
    const i = ores.indexOf(o)
    if (i >= 0) ores.splice(i, 1)
    o.group.removeFromParent()
    o.group.traverse((c) => {
      if (c.isSprite) {
        c.material.map?.dispose()
        c.material.dispose()
      }
      if (c === o.beam) {
        c.geometry.dispose()
        c.material.dispose?.()
      }
    })
  }
  function clearOres() {
    while (ores.length) removeOre(ores[0])
  }
  function nearestOre(radius = Infinity) {
    const p = player.position
    let best = null
    let bd = radius
    for (const o of ores) {
      if (!o.landed || o.pick) continue
      const d = Math.hypot(o.x - p.x, o.z - p.z)
      if (d < bd) {
        bd = d
        best = o
      }
    }
    return best
  }
  // E: every ore within reach flies into the backpack (until it is full).
  function collectNear() {
    const p = player.position
    const near = ores.filter((o) => o.landed && !o.pick && Math.hypot(o.x - p.x, o.z - p.z) < 3.6).sort((a, b) => b.tier - a.tier)
    let got = 0
    for (const o of near) {
      if (!addOre(o.def.id)) {
        if (!got) {
          sfx.denied()
          hud.toast('Your backpack is full! Take your ores to the Forge.', 'bad')
        }
        break
      }
      o.pick = 0.0001
      const delay = got * 70
      setTimeout(() => dsfx.oreCollect(o.tier), delay)
      hud.popWorld(o.x, 2.6, o.z, `+1 ${o.def.name}`, 'cash ore', 1.2)
      burst(o.x, 1, o.z, { count: 24 + o.def.r * 6, speed: 6, up: 4, spread: 1, life: 0.9, gravity: 9, size: 0.28, color: [o.def.glow, '#ffffff', '#ffd21f'], intensity: 2.6 })
      got++
    }
    if (got) {
      sfx.claim()
      tutorialReached(STEP.collect + 1)
    }
  }
  function updateOres(dt, t) {
    const p = player.position
    for (let i = ores.length - 1; i >= 0; i--) {
      const o = ores[i]
      o.t += dt
      if (o.pick) {
        // Sucked into the player.
        o.pick += dt
        const k = Math.min(1, o.pick / 0.28)
        o.group.position.set(o.x + (p.x - o.x) * k * k, 1 + k * 0.6, o.z + (p.z - o.z) * k * k)
        o.group.scale.setScalar(1 - k * 0.85)
        if (k >= 1) removeOre(o)
        continue
      }
      if (!o.landed) {
        // Arc from the kill point to its resting spot.
        const k = Math.min(1, o.t / 0.55)
        o.vy -= 22 * dt
        o.y = Math.max(0, o.y + o.vy * dt)
        o.group.position.set(o.sx + (o.x - o.sx) * k, o.y, o.sz + (o.z - o.sz) * k)
        o.rock.rotation.x += dt * 9
        if (k >= 1 && o.y <= 0.01) {
          o.landed = true
          o.rock.rotation.x = 0
          dsfx.oreDrop(o.x, o.z, o.tier)
          burst(o.x, 0.4, o.z, { count: 10 + o.def.r * 5, speed: 4, up: 2, spread: 1, life: 0.7, gravity: 10, size: 0.22, color: [o.def.glow, '#ffffff'], intensity: 2.2 })
          if (o.def.r >= 5) juice.shockwave(o.x, o.z, { color: o.def.glow, radius: 3.5, life: 0.6, intensity: 2 })
        }
        continue
      }
      o.beam.scale.y = Math.min(1, o.beam.scale.y + dt * 3)
      o.rock.rotation.y += dt * 1.4
      o.rock.position.y = 0.9 + Math.sin(t * 2.4 + i) * 0.15
    }
    const near = nearestOre()
    if (near) {
      oreSpot.x = near.x
      oreSpot.z = near.z
    }
  }

  // --- Waves ----------------------------------------------------------------------------
  function disposeEnemies() {
    for (const e of enemies) e.dispose()
    enemies = []
  }
  function spawnWave() {
    disposeEnemies()
    const boss = isBossStage(stage)
    total = boss ? 1 : DUNGEON.enemies(stage)
    killed = 0
    phase = 'fight'
    const kind = KINDS[(stage - 1) % KINDS.length]
    const hp1 = DUNGEON.suggested(stage) * DUNGEON.hpShots
    for (let i = 0; i < total; i++) {
      const e = boss ? makeEnemy(kind, hp1 * DUNGEON.bossHp, { boss: true, scale: bossScale(stage) }) : makeEnemy(kind, hp1)
      const w = boss ? toWorld(0, zoneFace(stage) - 5) : toWorld((i - (total - 1) / 2) * 3.2, zoneFace(stage) - 3 - Math.random() * 3)
      e.group.position.set(w.x, 0, w.z)
      e.delay = boss ? 1.2 : 0.4 + i * 0.7 // staggered so they don't arrive as one blob
      e.struck = true
      scene.add(e.group)
      enemies.push(e)
    }
    arena.setRoom(stage, 'live')
    setObj(boss ? 'Defeat the Boss!' : 'Kill the Enemies!')
    if (boss) {
      const p = enemies[0].group.position
      dsfx.bossRoar(p.x, p.z)
      juice.shake(0.45)
      juice.callout('BOSS FIGHT!', `${stageName(stage)}`, 4)
      hud.setEnemyCounter('0/1 Boss')
    } else hud.setEnemyCounter(`${killed}/${total} ${total === 1 ? 'Enemy' : 'Enemies'}`)
  }

  // The player walked into zone k: swap the wave (a cleared zone keeps its respawn timer).
  function goZone(k) {
    disposeEnemies()
    stage = k
    arena.showAround(k)
    if ((timers.get(k) ?? 0) > 0) {
      phase = 'cleared'
      arena.setRoom(k, 'clear')
      hud.setEnemyCounter(null)
      setObj(k < state.stage ? 'Onward!' : 'Back to the Lobby!')
    } else spawnWave()
  }

  // --- Enter / leave ----------------------------------------------------------------------
  function enter(n) {
    if (active) return
    active = true
    stage = Math.max(1, Math.min(N, n))
    hpMax = maxHp()
    hp = hpMax
    sinceHit = 99
    ammo = G.magazine
    reloadT = 0
    held = false
    streak = 0
    clearOres()
    portalOpen = false
    arena.setPortal(false)
    arena.setLock(state.stage)
    prevMode = getMode()
    setMode('player')
    resetPlayer({ x: O.x, y: 0.2, z: O.z + zoneFront(stage) - DUNGEON.spawnBack }, Math.PI)
    syncYawToPlayer()
    hud.setDungeonHud(true)
    goZone(stage)
    sfx.portalWhoosh()
    tutorialReached(STEP.gate + 1)
  }

  function leave(how) {
    if (!active) return
    active = false
    held = false
    disposeEnemies()
    clearOres()
    arena.setPortal(false)
    hud.setDungeonHud(false)
    hud.setEnemyCounter(null)
    setObj(null)
    setMode(prevMode)
    resetPlayer(hubReturn, -Math.PI / 2)
    syncYawToPlayer()
    entryCooldown = 1.5
    sfx.portalWhoosh()
    if (how === 'portal' && state.tutorial === STEP.leave) tutorialReached(STEP.leave + 1)
  }

  function cleared() {
    phase = 'cleared'
    timers.set(stage, DUNGEON.respawn)
    arena.setRoom(stage, 'clear')
    portalOpen = true
    arena.setPortal(true, stage)
    leaveSpot.x = arena.portal.x
    leaveSpot.z = arena.portal.z
    sfx.stageClear()
    const cash = Math.round(DUNGEON.cash(stage) * cashMult())
    addCash(cash)
    const p = player.position
    hud.popWorld(p.x, p.y + 2.6, p.z - 3, `+${hud.formatNum(cash)} Cash`, 'cash', 1.6)
    const fresh = stage === state.stage && stage < N && unlockStage(stage + 1)
    hud.setEnemyCounter(null)
    if (fresh) {
      arena.setLock(state.stage)
      setObj('Next stage unlocked!', `Walk through the green wall to Stage ${stage + 1}`)
      setTimeout(() => {
        if (!active) return
        dsfx.unlocked()
        juice.callout(`STAGE ${stage + 1} UNLOCKED!`, `Suggested ⚔ ${hud.formatNum(DUNGEON.suggested(stage + 1))}`, 3)
      }, 900)
    } else setObj('Back to the Lobby!', stage === N && state.stage === N ? 'You conquered every stage!' : '')
    hud.banner(`Eliminated <span class="red">${lastName}</span>`)
    tutorialReached(STEP.kill + 1)
  }

  // --- Combat ---------------------------------------------------------------------------
  function hurtPlayer(n) {
    if (phase === 'ko') return
    hp = Math.max(0, hp - n)
    sinceHit = 0
    hud.hurtFlash()
    sfx.hurt()
    juice.shake(Math.min(0.5, 0.15 + (n / hpMax) * 0.8))
    if (hp <= 0) {
      phase = 'ko'
      koT = 1.6
      held = false
      hud.toast('You were knocked out! Upgrade your damage and try again.', 'bad', 3)
    }
  }

  function kill(e) {
    e.alive = false
    killed++
    lastName = stageName(stage)
    const p = e.group.position
    // Streak: kills within 2.5 s of each other chain.
    streak = sinceKill < 2.5 ? streak + 1 : 1
    sinceKill = 0
    set('kills', { ...state.kills, [stage]: (state.kills[stage] ?? 0) + 1 })
    // The burst: bricks, a ring, sparks, a puff, coins.
    const s = e.scale
    const dx = p.x - player.position.x
    const dz = p.z - player.position.z
    const dl = Math.hypot(dx, dz) || 1
    juice.debris(p.x, 1.3 * s, p.z, e.colors, { scale: s, count: e.boss ? 46 : 18, power: e.boss ? 1 : 0, dirX: dx / dl, dirZ: dz / dl })
    juice.shockwave(p.x, p.z, { color: e.boss ? '#ffd21f' : '#ffffff', radius: e.boss ? 14 : 5.5, life: e.boss ? 0.9 : 0.45 })
    burst(p.x, 1.4 * s, p.z, { count: e.boss ? 60 : 26, speed: e.boss ? 9 : 5, up: 3, spread: 1, life: 0.8, gravity: 6, size: 0.7 * s, color: '#ffffff', intensity: 0.6, sprite: 'puff' })
    burst(p.x, 1.6 * s, p.z, { count: e.boss ? 70 : 22, speed: e.boss ? 12 : 8, up: 5, spread: 1, life: 1, gravity: 14, size: 0.26, color: ['#ffd21f', '#fff1a0', '#ffffff'], intensity: 3 })
    juice.killmarker()
    juice.shake(e.boss ? 0.95 : 0.32)
    juice.punch(e.boss ? 10 : 3.5)
    slow = e.boss ? 0.28 : 0.07
    dsfx.killPop(p.x, p.z, streak, e.boss)
    if (e.boss) {
      juice.flash('#ffd21f')
      juice.callout('BOSS DEFEATED!', lastName, 5)
    } else if (juice.streak(streak)) dsfx.streakSting(streak)
    if (addXp(DUNGEON.xp(stage) * (e.boss ? 3 : 1))) {
      sfx.levelUp()
      hud.toast(`Level ${state.level}!`, 'good')
    }
    // Loot: the last kill of the wave drops the stage's best ore; others roll a tier or two lower.
    const best = DUNGEON.oreTier(stage)
    const y = 1.4 * s
    if (e.boss) {
      dropOre(best, p.x, y, p.z)
      dropOre(best, p.x, y, p.z)
      dropOre(Math.min(ORES.length - 1, best + 1), p.x, y, p.z)
    } else if (killed >= total) dropOre(best, p.x, y, p.z)
    else {
      const r = Math.random()
      const [a, b] = DUNGEON.oreOdds
      dropOre(best - (r < a ? 0 : r < a + b ? 1 : 2), p.x, y, p.z)
    }
    if (killed >= total) cleared()
    else hud.setEnemyCounter(`${killed}/${total} Enemies`)
  }

  const ray = new Ray()
  const box = new Box3()
  const hitP = new Vector3()
  const bestP = new Vector3()
  const end = new Vector3()

  // The enemy under the crosshair (nearest, in range, not behind a wall), or null.
  function aimed(camera) {
    camera.getWorldPosition(ray.origin)
    camera.getWorldDirection(ray.direction)
    let best = null
    let bestD = G.range
    for (const e of enemies) {
      if (!e.alive) continue
      const p = e.group.position
      const r = RADIUS * e.scale
      box.min.set(p.x - r, p.y, p.z - r)
      box.max.set(p.x + r, p.y + HEIGHT * e.scale, p.z + r)
      if (!ray.intersectBox(box, hitP)) continue
      const d = hitP.distanceTo(ray.origin)
      if (d >= bestD) continue
      if (segmentClear(ray.origin.x, ray.origin.y, ray.origin.z, hitP.x, hitP.y, hitP.z) < 0.999) continue
      best = e
      bestD = d
      bestP.copy(hitP)
    }
    return best
  }

  function shoot(target) {
    ammo--
    cooldown = G.fireInterval
    idleT = 0
    sfx.gunshot(state.equipped)
    dsfx.shotPunch()
    if (!isFirstPerson()) player.facing = getYaw() + Math.PI // the avatar turns to shoot
    if (target) {
      drawShot(bestP, state.equipped)
      const crit = Math.random() < DUNGEON.crit.chance
      const dmg = Math.round(shotDamage('fight', !!target.boss) * (crit ? DUNGEON.crit.mult : 1))
      target.setHp(target.hp - dmg)
      target.flash = 1
      target.knock = 1
      target.squash = 1
      // Knockback: shoved away from the player (bosses barely budge).
      const g = target.group.position
      const dx = g.x - player.position.x
      const dz = g.z - player.position.z
      const dl = Math.hypot(dx, dz) || 1
      const push = (crit ? 0.45 : 0.22) * (target.boss ? 0.15 : 1)
      g.x += (dx / dl) * push
      g.z += (dz / dl) * push
      hud.popWorld(bestP.x, bestP.y + 0.5, bestP.z, hud.formatNum(dmg), crit ? 'crit' : target.boss ? 'boss' : 'hitn', crit ? 1.1 : 0.8)
      burst(bestP.x, bestP.y, bestP.z, { count: crit ? 22 : 12, speed: crit ? 9 : 6, spread: 0.9, life: 0.4, gravity: 10, size: 0.2, color: ['#fff1a0', '#ffb02e', '#ffffff'], intensity: 3 })
      burst(bestP.x, bestP.y, bestP.z, { count: 6, speed: 3.5, spread: 1, life: 0.5, gravity: 12, size: 0.16, color: target.colors, intensity: 1, sprite: 'dot' })
      juice.hitmarker(crit)
      dsfx.hitTick(crit)
      if (crit) juice.shake(0.12)
      sfx.enemyHit(bestP.x, bestP.z)
      if (target.hp <= 0) kill(target)
    } else {
      // A miss: the shot stops at the first wall (or the range).
      end.copy(ray.direction).multiplyScalar(G.range).add(ray.origin)
      const k = segmentClear(ray.origin.x, ray.origin.y, ray.origin.z, end.x, end.y, end.z)
      end.copy(ray.direction).multiplyScalar(G.range * k).add(ray.origin)
      drawShot(end, state.equipped)
      if (k < 1) burst(end.x, end.y, end.z, { count: 7, speed: 3.5, spread: 1, life: 0.35, gravity: 8, size: 0.15, color: ['#e8d8b0', '#ffffff'], intensity: 1.2 })
    }
    if (ammo <= 0) startReload()
  }
  function startReload() {
    if (reloadT > 0 || ammo >= G.magazine) return
    reloadT = G.reload
    sfx.reload(G.reload)
  }

  function updateEnemies(dt) {
    const p = player.position
    const speed = E.speed(stage)
    const zMin = O.z + zoneBack(stage) + 1
    const zMax = O.z + zoneFront(stage) - 1
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i]
      if (!e.alive) {
        if (e.fall(dt)) {
          e.dispose()
          enemies.splice(i, 1)
        }
        continue
      }
      const g = e.group.position
      const dx = p.x - g.x
      const dz = p.z - g.z
      const d = Math.hypot(dx, dz)
      const reach = E.reach * (e.boss ? e.scale * 0.85 : 1)
      const sp = speed * (e.boss ? 0.8 : 1)
      e.group.rotation.y = Math.atan2(dx, dz)
      let moving = 0
      if (e.delay > 0) e.delay -= dt
      else if (phase === 'fight' && d > reach + 0.05) {
        // Walks up to just inside its reach (so float error can't park it short of a swing).
        const step = Math.min(d - reach + 0.02, sp * dt * (1 - e.knock * 0.8))
        g.x = Math.max(O.x - DUNGEON.halfWidth + 1, Math.min(O.x + DUNGEON.halfWidth - 1, g.x + (dx / d) * step))
        g.z = Math.max(zMin, Math.min(zMax, g.z + (dz / d) * step))
        moving = sp
      } else if (phase === 'fight') {
        e.attackT -= dt
        if (e.attackT <= 0) {
          e.attackT = E.hitEvery(stage) * (e.boss ? 1.25 : 1)
          e.swing = 1
          e.struck = false
          sfx.enemySwing(g.x, g.z)
        }
      }
      if (e.swing > 0) {
        e.swing = Math.max(0, e.swing - dt * 2.6)
        if (!e.struck && e.swing < 0.5) {
          e.struck = true
          if (d < reach + 0.8) {
            hurtPlayer(Math.round(E.hit(stage) * (e.boss ? DUNGEON.bossHit : 1)))
            if (e.boss) juice.shockwave(g.x, g.z, { color: '#ff3b5a', radius: 4, life: 0.4 })
          }
        }
      }
      // Keep apart, so a wave fans out around the player instead of stacking into one body.
      for (const f of enemies) {
        if (f === e || !f.alive) continue
        const ox = g.x - f.group.position.x
        const oz = g.z - f.group.position.z
        const od = Math.hypot(ox, oz)
        const min = RADIUS * (e.scale + f.scale) * 1.1
        if (od > 0.001 && od < min) {
          const k = ((min - od) / od) * 0.5
          g.x += ox * k
          g.z += oz * k
        }
      }
      e.animate(dt, moving)
    }
  }

  // --- Signs ------------------------------------------------------------------------------
  function drawSigns() {
    const fmt = hud.formatNum
    for (const k of [stage - 1, stage, stage + 1]) {
      const s = arena.signFor(k, stage)
      if (!s) continue
      const boss = isBossStage(k)
      const head = boss ? [{ text: 'Boss Fight', size: 0.12, y: 0.13, color: '#ff3b5a', outline: '#3a0610', alpha: 0.9 }] : []
      if (k === stage && phase === 'cleared') {
        s.draw([
          { text: 'CLEAR', size: 0.34, y: 0.3, color: '#7dff5a', outline: '#0c3a10', alpha: 0.95 },
          { text: `Suggested: ⚔ ${fmt(DUNGEON.suggested(Math.min(N, k + 1)))}`, size: 0.11, y: 0.56, color: '#5a8cff', outline: '#0c1a4a', alpha: 0.95 },
          { text: `Respawning in ${Math.ceil(timers.get(k) ?? 0)}s`, size: 0.09, y: 0.74, color: '#ffffff', outline: '#0c3a10', alpha: 0.9 },
        ])
      } else if (k === stage || k >= state.stage) {
        s.draw([
          ...head,
          { text: `STAGE ${k}`, size: 0.3, y: 0.38, color: '#ffffff', outline: '#8a0a14', alpha: k === stage ? 0.75 : 0.6 },
          { text: `Suggested: ⚔ ${fmt(DUNGEON.suggested(k))}`, size: 0.1, y: 0.62, color: '#ffd0d4', outline: '#6a0810', alpha: 0.8 },
          ...(k > state.stage ? [{ text: 'LOCKED', size: 0.09, y: 0.78, color: '#ffffff', outline: '#3a0610', alpha: 0.8 }] : []),
        ])
      } else {
        s.draw([
          { text: 'CLEAR', size: 0.3, y: 0.34, color: '#7dff5a', outline: '#0c3a10', alpha: 0.8 },
          { text: `STAGE ${k}`, size: 0.12, y: 0.6, color: '#ffffff', outline: '#0c3a10', alpha: 0.7 },
        ])
      }
    }
    // Rooms near the player: green once passable (or this zone's wave is down), else red.
    for (let k = Math.max(1, stage - 1); k <= Math.min(N, stage + 3); k++) {
      if (k === stage) arena.setRoom(k, phase === 'cleared' ? 'clear' : 'live')
      else arena.setRoom(k, k < state.stage || (timers.get(k) ?? 0) > 0 ? 'clear' : 'live')
    }
  }

  // --- Frame ---------------------------------------------------------------------------
  function update(dt, t, camera) {
    juice.updateJuice(dt)
    if (!active) {
      drawGate()
      updateWeapon(dt, camera, false, state.equipped, 0)
      entryCooldown = Math.max(0, entryCooldown - dt)
      const p = player.position
      if (entryCooldown <= 0 && p.x > gate.x + 0.35 && Math.abs(p.z - gate.z) < gate.halfWidth - 0.6 && p.y < 2) enter(state.stage)
      return
    }
    arena.update(dt, t)

    // Which zone is the player in? Walking into another swaps the wave.
    const lz = Math.max(LANE_END, player.position.z - O.z)
    const k = zoneAt(lz)
    if (k !== stage && phase !== 'ko') goZone(k)

    // Respawn timers of cleared zones.
    for (const [z, left] of timers) {
      const next = left - dt
      if (next > 0) timers.set(z, next)
      else {
        timers.delete(z)
        if (z === stage && phase === 'cleared') spawnWave()
      }
    }

    slow = Math.max(0, slow - dt)
    updateEnemies(slow > 0 ? dt * 0.08 : dt)

    // The player: regen after a quiet spell; knocked out -> back to the lobby.
    sinceHit += dt
    sinceKill += dt
    if (phase !== 'ko' && sinceHit > DUNGEON.player.regenDelay) hp = Math.min(hpMax, hp + DUNGEON.player.regen * (hpMax / DUNGEON.player.hp) * dt)
    if (phase === 'ko') {
      koT -= dt
      if (koT <= 0) return leave('ko')
    }

    // The gun.
    cooldown -= dt
    idleT += dt
    if (reloadT > 0) {
      reloadT -= dt
      if (reloadT <= 0) ammo = G.magazine
    }
    const target = phase === 'ko' ? null : aimed(camera)
    if ((target || held) && phase !== 'ko' && cooldown <= 0 && reloadT <= 0) {
      if (ammo > 0) shoot(target)
      else startReload()
    }
    if (!target && !held && idleT > 2.5 && ammo < G.magazine) startReload() // top up when quiet
    const speed = Math.hypot(player.velocity.x, player.velocity.z)
    updateWeapon(dt, camera, true, state.equipped, speed)

    updateOres(dt, t)
    drawSigns()

    hud.setHp(hp, hpMax)
    hud.setAmmo(ammo, G.magazine, reloadT > 0)
    hud.setCrosshair(!!target)
    juice.applyCamera(camera, dt) // last: the crosshair ray above used the unshaken view
  }

  // R / the respawn button inside the dungeon: back to this zone's entrance.
  function respawnInside() {
    resetPlayer({ x: O.x, y: 0.2, z: O.z + zoneFront(stage) - DUNGEON.spawnBack }, Math.PI)
    syncYawToPlayer()
  }

  return {
    get active() {
      return active
    },
    objective,
    // Dev console (__game.dungeon.debug): the live fight state; goto(k) jumps to an unlocked zone.
    get debug() {
      return { phase, hp, hpMax, ammo, stage, streak, ores: ores.map((o) => ({ id: o.def.id, x: o.x, z: o.z, landed: o.landed })), enemies: enemies.map((e) => ({ alive: e.alive, boss: e.boss, hp: e.hp, delay: e.delay, x: e.group.position.x - O.x, z: e.group.position.z - O.z })) }
    },
    goto(k) {
      if (!active) return
      resetPlayer({ x: O.x, y: 0.2, z: O.z + zoneFront(Math.max(1, Math.min(state.stage, k))) - DUNGEON.spawnBack }, Math.PI)
      syncYawToPlayer()
    },
    enter,
    leave,
    update,
    respawnInside,
    // What the tutorial guide points at in here.
    guideCtx: () => {
      const o = active ? nearestOre() : null
      return { ore: o ? { x: o.x, y: 0, z: o.z } : null, portal: active && portalOpen ? arena.portal : null }
    },
    // Footsteps in the lane: the tile path is brick, the rest sand.
    surfaceAt: (x) => (Math.abs(x - O.x) < 5.6 ? 'brick' : 'grass'),
  }
}
