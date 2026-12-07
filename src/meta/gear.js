import { ARMOR, AURAS, TITLES } from '../config.js'
import { onChange, set, spend, state } from '../state.js'
import { formatNum, toast } from '../hud/hud.js'
import { player } from '../player.js'
import { label } from '../propkit.js'
import { createEmitter } from '../fx/particles.js'
import * as hubSfx from '../audio/sfx.js'
import { ARMOR_BY_ID, chestMesh, helmetMesh } from './models.js'

// Gear on the player: armor (helmet + chest drawn on the avatar's bones, each with an eye toggle),
// the equipped aura (a particle halo that follows you) and the title over your head.

const AURA_BY = Object.fromEntries(AURAS.map((a) => [a.id, a]))
const TITLE_BY = Object.fromEntries(TITLES.map((t) => [t.id, t]))

// --- Equip -------------------------------------------------------------------------------------------
export function equipArmor(id) {
  const a = ARMOR_BY_ID[id]
  if (!a || !state.armor.includes(id)) return
  const on = state[a.slot] === id
  set(a.slot, on ? '' : id)
  hubSfx.purchase()
}
export function buyArmor(id) {
  const a = ARMOR_BY_ID[id]
  if (!a?.cost || state.armor.includes(id)) return false
  if (!spend(a.cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(a.cost - state.cash)} more Cash`, 'bad')
    return false
  }
  set('armor', [...state.armor, id])
  set(a.slot, id)
  hubSfx.purchase()
  toast(`${a.name} equipped!`, 'good')
  return true
}
export const toggleShow = (slot) => set(slot === 'helmet' ? 'showHelmet' : 'showChest', !(slot === 'helmet' ? state.showHelmet : state.showChest))

// Auras: some unlock by rebirths (claimed automatically), some are bought with Cash.
export function auraUnlocked(a) {
  if (state.auras.includes(a.id)) return true
  return !!a.need && state.rebirths >= (a.need.rebirths ?? Infinity)
}
export function equipAura(id) {
  const a = AURA_BY[id]
  if (!a) return
  if (!state.auras.includes(id)) {
    if (auraUnlocked(a)) set('auras', [...state.auras, id])
    else if (a.cost) {
      if (!spend(a.cost)) {
        hubSfx.denied()
        toast(`Need ${formatNum(a.cost - state.cash)} more Cash`, 'bad')
        return
      }
      set('auras', [...state.auras, id])
      toast(`${a.name} Aura unlocked!`, 'good')
    } else {
      hubSfx.denied()
      toast(`Unlock: ${a.src}`, 'bad')
      return
    }
  }
  set('aura', state.aura === id ? '' : id)
  hubSfx.purchase()
}

// Titles unlock by milestones (TITLES[].test); ctx = { idx (Index view), advent (doors opened) }.
export const titleUnlocked = (t, ctx) => !t.test || !!t.test(state, ctx.idx, ctx.advent)
export function equipTitle(id) {
  if (!TITLE_BY[id]) return
  set('title', id)
  hubSfx.purchase()
}

// --- Visuals ------------------------------------------------------------------------------------------
let scene = null
let avatar = null
let helm = null
let chest = null
let shown = { helmet: '', chest: '' }
let titleSprite = null
let titleShown = ''
let auraFx = null
let auraShown = ''
let playerGroup = null

function clearMesh(m) {
  if (!m) return null
  m.removeFromParent()
  m.geometry?.dispose()
  return null
}
// Rig units (the avatar is scaled to metres on its root): the head sits on Neck1 (radius 0.8),
// the torso grows up from Spine1 (1.35 x 2.4 x 0.68).
function syncArmor() {
  const wantH = state.showHelmet ? state.helmet : ''
  const wantC = state.showChest ? state.chest : ''
  const n = avatar?.nodes ?? {}
  if (shown.helmet !== wantH || (helm && helm.parent !== n.Neck1)) {
    helm = clearMesh(helm)
    shown.helmet = wantH
    const def = ARMOR_BY_ID[wantH]
    if (def && n.Neck1) {
      helm = helmetMesh(def)
      helm.scale.setScalar(1.62)
      helm.position.set(0, 0.86, 0)
      n.Neck1.add(helm)
    }
  }
  if (shown.chest !== wantC || (chest && chest.parent !== n.Spine1)) {
    chest = clearMesh(chest)
    shown.chest = wantC
    const def = ARMOR_BY_ID[wantC]
    if (def && n.Spine1) {
      chest = chestMesh(def)
      chest.scale.set(2.15, 1.74, 2.4) // fitted by eye to player.glb's torso
      chest.position.set(0, 1.35, 0)
      n.Spine1.add(chest)
    }
  }
}

function syncTitle() {
  const t = TITLE_BY[state.title]
  const key = t ? t.id : ''
  if (key === titleShown || !playerGroup) return
  titleShown = key
  if (titleSprite) {
    titleSprite.removeFromParent()
    titleSprite.material.map?.dispose()
    titleSprite = null
  }
  if (!t || t.id === 'rookie') return
  titleSprite = label(t.name, 0.42, { color: t.color, outline: '#10142b' })
  titleSprite.position.set(0, 2.55, 0)
  playerGroup.add(titleSprite)
}

function syncAura() {
  const a = AURA_BY[state.aura]
  const key = a ? a.id : ''
  if (key === auraShown || !scene) return
  auraShown = key
  if (auraFx) {
    auraFx.removeFromParent()
    auraFx.geometry?.dispose()
    auraFx = null
  }
  if (!a) return
  auraFx = createEmitter(scene, {
    boxes: [{ x: 0, y: 1.1, z: 0, sx: 0.9, sy: 1.1, sz: 0.9 }],
    count: 46, life: 1.8, velocity: [0, 0.9, 0], spread: [0.3, 0.3, 0.3], swirl: 2.2, center: [0, 0, 0],
    size: 0.26, color: a.colors, intensity: 2.6, twinkle: 6, sprite: a.sprite, seed: 4242, maxPx: 40,
  })
}

export const currentAvatar = () => avatar
export function setGearAvatar(next) {
  avatar = next
  helm = clearMesh(helm)
  chest = clearMesh(chest)
  shown = { helmet: '', chest: '' }
  syncArmor()
}

export function updateGear() {
  if (auraFx) {
    const p = player.renderPosition
    auraFx.position.set(p.x, p.y, p.z)
  }
}

export function installGear(s, group) {
  scene = s
  playerGroup = group
  onChange(() => {
    syncArmor()
    syncTitle()
    syncAura()
  })
}

export { ARMOR }
