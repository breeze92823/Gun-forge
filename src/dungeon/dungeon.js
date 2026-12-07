import { Box3, CylinderGeometry, DodecahedronGeometry, Group, Mesh, MeshStandardMaterial, OctahedronGeometry, Ray, Vector3 } from 'three'
import { DUNGEON, ORES, TUTORIAL_DONE } from '../config.js'
import { player, resetPlayer } from '../player.js'
import { getYaw, syncYawToPlayer } from '../camera.js'
import { getMode, isFirstPerson, setMode } from '../modes.js'
import { isLocked } from '../input.js'
import { segmentClear } from '../physics.js'
import { addCash, addOre, addXp, bagSize, set, state, track, tutorialReached, unlockStage } from '../state.js'
import { STEP } from '../tutorial.js'
import { label } from '../propkit.js'
import { beamMaterial } from '../fx/shaders.js'
import { burst } from '../fx/particles.js'
import { addSpot } from '../hub/interact.js'
import { cashMult, critChance, extraOreChance, maxHp, shotDamage } from '../meta/bonus.js'
import * as hud from '../hud/hud.js'
import * as sfx from '../audio/sfx.js'
import * as dsfx from './dsfx.js'
import * as juice from './juice.js'
import { LANE_END, buildArena, isBossStage, toWorld, zoneAt, zoneBack, zoneFace, zoneFront } from './arena.js'
import { HEIGHT, RADIUS, makeEnemy } from './enemy.js'
import { drawShot, installWeapon, updateWeapon } from './weapon.js'
import { makeSign } from './sign.js'
import { openDeathScreen } from '../platform/death.js'
import { hint, power, wallGate, watchReady } from './progress.js'
import { bossBar, bossIntro, createPreview, createShelf, crownPop, themeIsNew, zoneReveal } from './showcase.js'

// The dungeon: walk into the hub's DUNGEON gate to fight in a lane of DUNGEON.zones stages.
//  - The lane (arena.js) is built once, far from the hub; entering always teleports the player to
//    the yard of Stage 1, in first person, with the dungeon HUD (cleared rooms are walked through).
//  - The zone the player stands in is the live stage: its enemies walk out of the glowing room
//    and chase the player; in melee range they swing. HP regenerates after a quiet spell; at 0
//    the death screen opens (platform/death.js): Respawn = back to the lobby, or revive for an ad.
//    Walking into another zone swaps the wave.
//  - The gun fires only while the player holds the mouse button on the game view, or the touch
//    FIRE button. Magazine + reload. Shots can crit.
//  - Every kill bursts the enemy into bricks (juice.js) and drops an ore (the last kill of a wave
//    drops the stage's best; bosses drop two of it plus one of the next tier). E collects every
//    ore in reach. Kills chain into streaks (DOUBLE KILL...).
//  - Killing the wave clears the stage: the room turns green, Cash + XP, the next stage unlocks
//    (first clear: the room becomes passable into the next zone) and the exit portal opens.
//    The wave returns after DUNGEON.respawn s to farm again. Every bossEvery-th stage is a boss.
//  - Each yard has a gold Win pad: once that stage is cleared (this visit), E claims its bonus Cash
//    and returns to the lobby.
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
  const preview = createPreview(scene)
  const shelf = createShelf(scene, gate)
  const revealed = new Set() // themes whose title card played this visit
  let bossSlow = 0 // s of slow-motion debris after a boss kill
  installWeapon(scene)
  juice.installJuice(scene)

  let active = false
  let stage = 1 // the zone the player is in
  let enemies = []
  let total = 0
  let killed = 0
  let phase = 'fight' // 'fight' | 'cleared' | 'ko'
  const timers = new Map() // zone -> s until its cleared wave respawns
  const won = new Set() // zones cleared this visit: their Win pad can be claimed
  let death = null // the open death screen
  let shield = 0 // s without damage after a revive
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

  // Shooting is manual: hold the mouse button on the game view (pointer locked or not), or hold the
  // touch FIRE button. Nothing fires by itself.
  window.addEventListener('pointerdown', (e) => {
    if (active && e.button === 0 && e.pointerType === 'mouse' && (isLocked() || e.target?.tagName === 'CANVAS')) held = true
  })
  window.addEventListener('pointerup', (e) => e.pointerType === 'mouse' && e.button === 0 && (held = false))
  window.addEventListener('blur', () => (held = false))
  const fireBtn = makeFireButton((on) => (held = active && on))

  // --- Hub gate: "STAGE N" on the curtain, walk in to enter ----------------------------
  const gateSign = makeSign(13, 6.5)
  gateSign.mesh.position.set(gate.x - 0.15, 6.6, gate.z)
  gateSign.mesh.rotation.y = -Math.PI / 2
  scene.add(gateSign.mesh)
  // The gate also shows how close you are: a power meter, or the rebirth gate's level ring.
  const drawGate = () => {
    const gate = wallGate()
    const pw = power(state.stage)
    const pct = Math.floor(pw.pct * 100)
    gateSign.draw([
      { text: `STAGE ${state.stage}`, size: 0.28, y: 0.26, color: '#ffffff', outline: '#7a1aa8', alpha: 0.85 },
      { text: `Suggested Damage: ${hud.formatNum(pw.need)}`, size: 0.1, y: 0.49, color: '#ffe3ff', outline: '#5a0f80', alpha: 0.85 },
      ...(gate
        ? [
            { bar: gate.level / gate.levelNeed, y: 0.7, w: 0.72, h: 0.14, color: '#c77dff', alpha: 0.95 },
            { text: `Rebirth ${gate.need} opens Stage ${gate.stage}  ·  Lv ${gate.level}/${gate.levelNeed}`, size: 0.075, y: 0.7, color: '#ffffff', outline: '#3a0a5a' },
            { text: hint(), size: 0.085, y: 0.89, color: '#f0d0ff', outline: '#3a0a5a', alpha: 0.9 },
          ]
        : [
            { bar: pw.pct, y: 0.7, w: 0.72, h: 0.14, color: pw.pct >= 1 ? '#7dff5a' : '#ffd21f', alpha: 0.95 },
            { text: `You ⚔ ${hud.formatNum(pw.have)}  ·  ${pct}%`, size: 0.09, y: 0.7, color: '#ffffff', outline: '#10142b' },
            { text: pw.pct >= 1 ? 'READY! Walk in to fight' : hint(), size: 0.085, y: 0.89, color: pw.pct >= 1 ? '#7dff5a' : '#ffe3ff', outline: '#10142b', alpha: 0.9 },
          ]),
    ])
  }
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

  const winCash = (k) => Math.max(1, Math.round(DUNGEON.cash(k) * DUNGEON.winPad.share * cashMult()))
  // E collects ores first (leaving would lose them), unless the backpack can't take any more.
  const winSpot = addSpot({
    x: 0, y: 0, z: 0, radius: 2.4, fixed: true,
    text: () => (won.has(stage) ? `Claim +${hud.formatNum(winCash(stage))} Cash` : `Clear the stage: +${hud.formatNum(winCash(stage))} Cash`),
    enabled: () => active && phase !== 'ko' && (nearestOre(3.4) === null || state.ores.length >= bagSize()),
    action: () => claimWin(),
  })
  function claimWin() {
    if (!won.has(stage)) {
      sfx.denied()
      hud.toast(`Clear Stage ${stage} to claim this Win pad!`, 'bad')
      return
    }
    won.delete(stage)
    const cash = winCash(stage)
    addCash(cash)
    sfx.claim()
    hud.toast(`+${hud.formatNum(cash)} Cash from the Win pad!`, 'good')
    leave('portal')
  }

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
    bossBar.hide()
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
      juice.punch(6)
      bossIntro(stage)
      bossBar.show(stageName(stage))
      hud.setEnemyCounter('0/1 Boss')
    } else hud.setEnemyCounter(`${killed}/${total} ${total === 1 ? 'Enemy' : 'Enemies'}`)
  }

  // The player walked into zone k: swap the wave (a cleared zone keeps its respawn timer).
  function goZone(k) {
    disposeEnemies()
    stage = k
    arena.showAround(k)
    // First time in a new theme: its title card.
    const theme = Math.floor((k - 1) / 5)
    if (k > 1 && state.tutorial >= TUTORIAL_DONE && !revealed.has(theme) && themeIsNew(k)) {
      revealed.add(theme)
      zoneReveal(theme)
      dsfx.unlocked()
    }
    const pad = arena.winPadAt(k)
    winSpot.x = pad.x
    winSpot.z = pad.z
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
    won.clear()
    revealed.clear()
    portalOpen = false
    arena.setPortal(false)
    arena.setLock(state.stage)
    prevMode = getMode()
    setMode('player')
    resetPlayer({ x: O.x, y: 0.2, z: O.z + zoneFront(stage) - DUNGEON.spawnBack }, Math.PI)
    syncYawToPlayer()
    hud.setDungeonHud(true)
    fireBtn.show(true)
    goZone(stage)
    sfx.portalWhoosh()
    tutorialReached(STEP.gate + 1)
  }

  function leave(how) {
    // Dead players leave through the death screen only (its Respawn waits for Boxity's countdown).
    if (!active || (phase === 'ko' && how === 'back')) return
    death?.close()
    death = null
    active = false
    held = false
    disposeEnemies()
    clearOres()
    arena.setPortal(false)
    hud.setDungeonHud(false)
    fireBtn.show(false)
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
    won.add(stage)
    track('clear')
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
    // Every 5 stages a rebirth gate: the next stage opens only with enough rebirths (DUNGEON.rebirthGate).
    const need = stage < N ? DUNGEON.rebirthGate(stage + 1) : 0
    const gated = stage === state.stage && stage < N && state.rebirths < need
    const fresh = !gated && stage === state.stage && stage < N && unlockStage(stage + 1)
    hud.setEnemyCounter(null)
    if (gated) {
      setObj(`Stage ${stage + 1} needs Rebirth ${need}`, 'Level up, then Rebirth to go further')
      setTimeout(() => {
        if (active) juice.callout('REBIRTH GATE', `Stage ${stage + 1} opens at Rebirth ${need}`, 3)
      }, 900)
    } else if (fresh) {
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
    if (phase === 'ko' || shield > 0) return
    hp = Math.max(0, hp - n)
    sinceHit = 0
    hud.hurtFlash()
    sfx.hurt()
    juice.shake(Math.min(0.5, 0.15 + (n / hpMax) * 0.8))
    if (hp <= 0) {
      phase = 'ko'
      held = false
      death = openDeathScreen({ onRespawn: () => leave('ko'), onRevive: revive, ...nearMiss() })
    }
  }

  // What the death screen says: how much of the boss / wave was left, and one tip.
  function nearMiss() {
    const alive = enemies.filter((e) => e.alive)
    const boss = alive.find((e) => e.boss)
    let left
    let headline
    if (boss) {
      left = boss.hp / boss.maxHp
      headline = `The ${stageName(stage)} had ${Math.max(1, Math.ceil(left * 100))}% HP left!`
    } else {
      const full = total * DUNGEON.suggested(stage) * DUNGEON.hpShots
      left = full > 0 ? alive.reduce((n, e) => n + e.hp, 0) / full : 0
      headline = `Only ${alive.length} of ${total} ${total === 1 ? 'enemy' : 'enemies'} left (${Math.max(1, Math.ceil(left * 100))}% HP)!`
    }
    const pw = power(stage)
    const tip = pw.pct >= 1 ? 'You have the damage: keep moving and keep firing!' : `Your damage: ${pw.pct < 0.01 ? 'under 1' : Math.floor(pw.pct * 100)}% of the suggested. ${hint(stage)}.`
    return { headline, left, tip }
  }

  // An ad revive: full HP at this zone's entrance, the wave as it was.
  function revive() {
    death = null
    if (!active) return
    phase = 'fight'
    hp = hpMax
    sinceHit = 99
    shield = 3
    respawnInside()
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
    track('kill')
    if (e.boss) track('boss')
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
      bossBar.hide()
      bossSlow = 1.2
      crownPop(scene, p.x, HEIGHT * s + 0.5, p.z)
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
    // Enchant (Prospector): a chance of one more ore of the stage's best tier.
    if (Math.random() < extraOreChance()) dropOre(best, p.x, y, p.z)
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
      const crit = Math.random() < critChance()
      const dmg = Math.round(shotDamage('fight', !!target.boss) * (crit ? DUNGEON.crit.mult : 1))
      target.setHp(target.hp - dmg)
      if (target.boss && bossBar.set(target.hp / target.maxHp)) {
        // Into the next third: a roar and a jolt.
        dsfx.bossRoar(target.group.position.x, target.group.position.z)
        juice.shake(0.4)
        juice.flash('#ff3b5a')
      }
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
    const gate = wallGate()
    for (const k of [stage - 1, stage, stage + 1]) {
      const s = arena.signFor(k, stage)
      if (!s) continue
      const boss = isBossStage(k)
      const head = boss ? [{ text: 'Boss Fight', size: 0.12, y: 0.13, color: '#ff3b5a', outline: '#3a0610', alpha: 0.9 }] : []
      if (gate && k === state.stage) {
        // The rebirth gate: a sealed milestone with the level ring towards the next rebirth.
        s.draw([
          { text: 'REBIRTH GATE', size: 0.17, y: 0.14, color: '#e6b8ff', outline: '#3a0a5a', alpha: 0.95 },
          { text: `Rebirth ${gate.need} opens Stages ${gate.stage}–${gate.last}`, size: 0.075, y: 0.31, color: '#ffffff', outline: '#3a0a5a', alpha: 0.95 },
          { ring: gate.level / gate.levelNeed, y: 0.56, r: 0.13, color: gate.ready ? '#7dff5a' : '#c77dff', alpha: 0.95 },
          { text: gate.ready ? 'READY' : `Lv ${gate.level}/${gate.levelNeed}`, size: 0.06, y: 0.56, color: '#ffffff', outline: '#3a0a5a' },
          { text: `You: Rebirth ${state.rebirths}/${gate.need}  ·  ${hint()}`, size: 0.065, y: 0.78, color: '#f0d0ff', outline: '#3a0a5a', alpha: 0.95 },
        ])
      } else if (k === stage && phase === 'cleared') {
        s.draw([
          { text: 'CLEAR', size: 0.34, y: 0.3, color: '#7dff5a', outline: '#0c3a10', alpha: 0.95 },
          { text: `Suggested: ⚔ ${fmt(DUNGEON.suggested(Math.min(N, k + 1)))}`, size: 0.11, y: 0.56, color: '#5a8cff', outline: '#0c1a4a', alpha: 0.95 },
          { text: `Respawning in ${Math.ceil(timers.get(k) ?? 0)}s`, size: 0.09, y: 0.74, color: '#ffffff', outline: '#0c3a10', alpha: 0.9 },
        ])
      } else if (k === stage || k >= state.stage) {
        // Live or locked: the power meter shows how close your damage is to the suggested one.
        const pw = power(k)
        const ok = pw.pct >= 1
        s.draw([
          ...head,
          { text: `STAGE ${k}`, size: 0.26, y: 0.32, color: '#ffffff', outline: '#8a0a14', alpha: k === stage ? 0.75 : 0.6 },
          { text: `Suggested: ⚔ ${fmt(pw.need)}`, size: 0.085, y: 0.5, color: '#ffd0d4', outline: '#6a0810', alpha: 0.8 },
          { bar: pw.pct, y: 0.63, w: 0.62, h: 0.08, color: ok ? '#7dff5a' : '#ffd21f', alpha: 0.9 },
          { text: `You ⚔ ${fmt(pw.have)}  ·  ${Math.floor(pw.pct * 100)}%`, size: 0.055, y: 0.63, color: '#ffffff', outline: '#10142b' },
          k > state.stage
            ? { text: 'LOCKED', size: 0.08, y: 0.79, color: '#ffffff', outline: '#3a0610', alpha: 0.8 }
            : { text: ok ? 'READY!' : hint(k), size: ok ? 0.08 : 0.06, y: 0.79, color: ok ? '#7dff5a' : '#ffffff', outline: '#3a0610', alpha: 0.9 },
        ])
      } else {
        s.draw([
          { text: 'CLEAR', size: 0.3, y: 0.34, color: '#7dff5a', outline: '#0c3a10', alpha: 0.8 },
          { text: `STAGE ${k}`, size: 0.12, y: 0.6, color: '#ffffff', outline: '#0c3a10', alpha: 0.7 },
        ])
      }
    }
    for (let k = Math.max(1, stage - 1); k <= Math.min(N, stage + 3); k++) arena.setWinPad(k, fmt(winCash(k)), won.has(k))
    // Rooms near the player: green once passable (or this zone's wave is down), else red.
    for (let k = Math.max(1, stage - 1); k <= Math.min(N, stage + 3); k++) {
      if (k === stage) arena.setRoom(k, phase === 'cleared' ? 'clear' : 'live')
      else arena.setRoom(k, k < state.stage || (timers.get(k) ?? 0) > 0 ? 'clear' : 'live')
    }
  }

  // --- Frame ---------------------------------------------------------------------------
  function update(dt, t, camera) {
    bossSlow = Math.max(0, bossSlow - dt)
    juice.updateJuice(bossSlow > 0 ? dt * 0.3 : dt) // a beaten boss's bricks hang in slow motion
    preview.update(dt, active)
    shelf.update(dt, t)
    watchReady((s) => {
      dsfx.unlocked()
      if (active) juice.callout('READY!', `Your damage can take Stage ${s}`, 3)
      else hud.toast(`Ready for Stage ${s}! Head into the Dungeon`, 'good', 3.2)
    })
    if (!active) {
      drawGate()
      updateWeapon(dt, camera, false, state.equipped, 0)
      entryCooldown = Math.max(0, entryCooldown - dt)
      const p = player.position
      if (entryCooldown <= 0 && p.x > gate.x + 0.35 && Math.abs(p.z - gate.z) < gate.halfWidth - 0.6 && p.y < 2) enter(1)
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
    shield = Math.max(0, shield - dt)

    // The gun.
    cooldown -= dt
    idleT += dt
    if (reloadT > 0) {
      reloadT -= dt
      if (reloadT <= 0) ammo = G.magazine
    }
    const target = phase === 'ko' ? null : aimed(camera)
    if (held && phase !== 'ko' && cooldown <= 0 && reloadT <= 0) {
      if (ammo > 0) shoot(target)
      else startReload()
    }
    if (!held && idleT > 2.5 && ammo < G.magazine) startReload() // top up when quiet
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
    if (phase === 'ko') return death?.press()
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
    // Boxity's "Reset Character": always instant, even while dead.
    reset: () => (phase === 'ko' ? leave('ko') : respawnInside()),
    // What the tutorial guide points at in here.
    guideCtx: () => {
      const o = active ? nearestOre() : null
      return { ore: o ? { x: o.x, y: 0, z: o.z } : null, portal: active && portalOpen ? arena.portal : null }
    },
    // Footsteps in the lane: the tile path is brick, the rest sand.
    surfaceAt: (x) => (Math.abs(x - O.x) < 5.6 ? 'brick' : 'grass'),
  }
}

// The touch FIRE button (only on touch layouts, only in the dungeon): hold to shoot.
function makeFireButton(onHold) {
  const style = document.createElement('style')
  style.textContent = `
.dgn-fire { position: fixed; right: calc(env(safe-area-inset-right) + 24vmin); bottom: calc(env(safe-area-inset-bottom) + 26vmin); width: clamp(64px, 17vmin, 104px); height: clamp(64px, 17vmin, 104px); border-radius: 50%; border: 4px solid #10142b; background: radial-gradient(circle at 40% 35%, #ff6a7a, #d4142e); color: #fff; font: 700 clamp(14px, 3.6vmin, 20px) Fredoka, sans-serif; z-index: 30; display: none; touch-action: none; user-select: none; -webkit-user-select: none; box-shadow: 0 4px 0 #10142b; }
body.touch-ui .dgn-fire.on { display: block; }
.dgn-fire.down { transform: translateY(3px) scale(0.95); box-shadow: 0 1px 0 #10142b; }`
  document.head.appendChild(style)
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'dgn-fire outline'
  b.textContent = 'FIRE'
  document.body.appendChild(b)
  const set = (on) => {
    b.classList.toggle('down', on)
    onHold(on)
  }
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    try {
      b.setPointerCapture(e.pointerId)
    } catch {
      // Ignore.
    }
    set(true)
  })
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false))
  return {
    show(on) {
      b.classList.toggle('on', on)
      if (!on) set(false)
    },
  }
}
