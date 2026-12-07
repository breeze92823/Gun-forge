// A player's whole Boxity look on a character: their own uploaded character if they wear one, else
// the platform character kit (skin, parts and every accessory in one file), else the manual path
// (avatar/loader.js). Never throws; the worst case is the default avatar.
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { loadBaseCharacter, loadCharacterGlb } from '../avatar/character.js'
import { applyProportions, attachCharacterAccessories, attachEquippedAccessories } from '../avatar/loader.js'
import { PLAYER_DIMS, RIG_HEIGHT } from '../config.js'
import { call } from './safe.js'

// The game's armor is sized for player.glb: where each piece's bone sits there (model units).
const ARMOR_BONES = { Neck1: [0, 4.8, 0], Spine1: [0, 2.4, 0] }

// The player's uploaded character wearing their items, or null (none worn, taken down, or it failed).
async function customCharacter(equipped) {
  const id = equipped?.characterId
  if (!id || id === '-1') return null
  try {
    const character = await call((SDK) => SDK.avatar.getCharacterFor?.(equipped), null)
    if (!character?.glbUrl) return null
    const body = await loadCharacterGlb(character.glbUrl)
    const fitFor = (bone) => call((SDK) => SDK.avatar.characterAccessoryMatrix?.(character, bone), null)
    await attachCharacterAccessories(body, await loadBaseCharacter(), character, equipped, fitFor)
    for (const [name, at] of Object.entries(ARMOR_BONES)) {
      const fit = fitFor(name)
      if (fit && body.nodes[name]) body.nodes[name].userData.armorFit = new THREE.Matrix4().fromArray(fit).multiply(new THREE.Matrix4().makeTranslation(...at))
    }
    // Height in metres, so name tags and bubbles clear a tall character.
    const tall = Number(character.rig?.height)
    if (tall > 0) body.top = tall * (PLAYER_DIMS.height / RIG_HEIGHT)
    return body
  } catch (err) {
    console.warn('[bloxity] custom character failed; showing the regular avatar', err?.message ?? err)
    return null
  }
}

// How far above the standard head (metres) a character's own head reaches.
export const headLift = (body) => Math.max(0, (body?.top ?? PLAYER_DIMS.height) - PLAYER_DIMS.height)

async function dressWithKit(body, outfitKey) {
  if (!outfitKey) return null
  try {
    // proportions 'game': applyProportions below keeps shaping the bones, as it does without the kit.
    return await call((SDK) => SDK.character?.dress({ THREE, GLTFLoader, root: body, outfitKey, proportions: 'game' }), null)
  } catch {
    return null
  }
}

// look: { equipped, proportions, skin, outfitKey } or null (the default avatar).
// Resolves { body, dispose, custom }.
export async function buildLook(look) {
  const custom = await customCharacter(look?.equipped)
  if (custom) return { body: custom, dispose: () => {}, custom: true } // no skin or sliders on these
  const body = await loadBaseCharacter()
  if (!look) return { body, dispose: () => {}, custom: false }
  const kit = await dressWithKit(body, look.outfitKey)
  if (!kit) await attachEquippedAccessories(body, look.equipped, { skinTextureUrl: look.skin })
  applyProportions(body, look.proportions)
  return { body, dispose: () => call(() => kit?.dispose()), custom: false }
}

export const outfitKey = () => call((SDK) => SDK.avatar.getOutfitKey?.(), '')
