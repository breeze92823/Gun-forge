// Dresses the game's Bloxity base rig (avatar/character.js) with a
// signed-in player's equipped cosmetics: skin texture, replaced body parts
// (head/torso/arms/legs) and hat/back .obj items from the avatar CDN. Any
// slot that 404s or fails to parse is skipped, leaving the rig's own default
// mesh in place. Framework-free (no React) so it can be reused outside
// a framework.
//
// Same rule as bloxity.js: nothing here may throw outward. A blocked
// CDN or a failed slot is logged and skipped. Approach ported from
// Ice-Skate's systems/avatarModel.js, which targets the same base rig.
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import {
  Color,
  FrontSide,
  Matrix4,
  MeshStandardMaterial,
  NearestFilter,
  NearestMipmapLinearFilter,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import { MATERIAL_PBR, PLAYER_DIMS, PROPORTIONS, RIG, RIG_HEIGHT, clamp } from '../config.js'
import { AVATAR_SLOTS, assetUrl, composedSkinUrl, describeItem, isEquipped, itemUrls, partUrl, skinUrl } from './cdn.js'

const HAT_LIFT = 0.8

const gltfLoader = new GLTFLoader()
const objLoader = new OBJLoader()
const textureLoader = new TextureLoader()

// The bundled player.glb shares one material between every clone of the base
// rig, so painting a skin onto it would leak onto every other character.
// Give this instance its own copies first; meshes that shared a material
// keep sharing one (the rig's six body meshes all use a single `char`).
function ownMaterials(root) {
  const converted = new Map()
  root.traverse((o) => {
    if (!o.isMesh && !o.isSkinnedMesh) return
    const source = Array.isArray(o.material) ? o.material[0] : o.material
    if (!source) return
    let own = converted.get(source.uuid)
    if (!own) {
      own = new MeshStandardMaterial({
        map: source.map || null,
        color: source.color ? source.color.clone() : new Color(0xffffff),
        side: source.side ?? FrontSide,
        transparent: !!source.transparent,
        alphaTest: source.alphaTest || 0,
        roughness: source.roughness ?? MATERIAL_PBR.PLAYER.roughness,
        metalness: source.metalness ?? MATERIAL_PBR.PLAYER.metalness,
        normalMap: source.normalMap || null,
        roughnessMap: source.roughnessMap || null,
        metalnessMap: source.metalnessMap || null,
      })
      converted.set(source.uuid, own)
    }
    o.material = own
  })
}

// Skins are pixel art and glTF UVs are not flipped, so a plain PNG has to
// match the base rig's convention explicitly.
function configureSkinTexture(texture) {
  texture.flipY = false
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = NearestFilter
  texture.minFilter = NearestMipmapLinearFilter
  texture.anisotropy = 1
  return texture
}

function configureItemTexture(texture) {
  texture.colorSpace = SRGBColorSpace
  texture.magFilter = NearestFilter
  texture.minFilter = NearestMipmapLinearFilter
  texture.anisotropy = 1
  return texture
}

// With no skin equipped the portal still dresses the body in its default skin
// (skins/0.png), so do the same rather than keeping the rig's embedded map.
async function applySkin(root, equipped, skinTextureUrl) {
  const id = equipped.skinId
  const wanted = isEquipped(id)
  let plain = skinUrl(wanted ? id : 0)
  if (wanted) {
    const item = await describeItem(id)
    plain = assetUrl(item?.assetPaths?.texture) || plain
  }
  // The portal's composed skin (face/shirt/pants drawn on) first, then the bare one.
  const candidates = [skinTextureUrl || composedSkinUrl(equipped), plain].filter(Boolean)
  let texture = null
  for (const url of candidates) {
    try {
      texture = configureSkinTexture(await textureLoader.loadAsync(url))
      break
    } catch {
      // try the next candidate
    }
  }
  if (!texture) return // keep the rig's embedded texture
  root.traverse((o) => {
    if (o.isSkinnedMesh && o.material) {
      o.material.map = texture
      o.material.needsUpdate = true
    }
  })
}

// The base rig ships six SkinnedMeshes (default_head, default_torso,
// default_arm_L/R, default_leg_L/R) bound to one shared skeleton. Equipping a
// part swaps *that mesh's geometry* in place, keeping its skeleton binding
// and its (skin-painted) material — the part GLB's own material is dropped.
// The part's skinIndex values are remapped bone-name-by-bone-name into the
// base skeleton's order first, since its own export order usually differs.
async function applyPart(root, slot, id) {
  const item = await describeItem(id)
  const pathKey = slot.side ? `mesh${slot.side}` : 'mesh'
  const url = assetUrl(item?.assetPaths?.[pathKey]) || partUrl(slot, id)
  let gltf
  try {
    gltf = await gltfLoader.loadAsync(url)
  } catch {
    return // slot unavailable: the default_* mesh stays visible
  }
  const target = root.nodes[slot.replaces]
  if (!target || !target.isSkinnedMesh) return

  let skinnedSource = null
  let plainSource = null
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh && !skinnedSource) skinnedSource = o
    else if (o.isMesh && !plainSource) plainSource = o
  })
  if (!skinnedSource && !plainSource) return

  if (!skinnedSource) {
    target.geometry = plainSource.geometry
    return
  }

  const geometry = skinnedSource.geometry.clone()
  if (skinnedSource.skeleton) {
    const baseIndexByName = new Map()
    target.skeleton.bones.forEach((bone, i) => baseIndexByName.set(bone.name, i))
    const remap = new Map()
    skinnedSource.skeleton.bones.forEach((bone, i) => {
      const baseIndex = baseIndexByName.get(bone.name)
      if (baseIndex !== undefined) remap.set(i, baseIndex)
    })
    const skinIndex = geometry.getAttribute('skinIndex')
    if (skinIndex) {
      const array = skinIndex.array
      for (let i = 0; i < array.length; i += 1) {
        const mapped = remap.get(array[i])
        if (mapped !== undefined) array[i] = mapped
      }
      skinIndex.needsUpdate = true
    }
  }
  target.geometry = geometry
}

// A worn item's textured mesh, or null when it can't be loaded.
async function loadItem(slot, id) {
  const item = await describeItem(id)
  const fallback = slot.type ? itemUrls(slot, id) : {}
  const urls = {
    mesh: assetUrl(item?.assetPaths?.mesh) || fallback.mesh,
    texture: assetUrl(item?.assetPaths?.texture) || fallback.texture,
  }
  if (!urls.mesh) return null
  let object
  try {
    object = await objLoader.loadAsync(urls.mesh)
  } catch (err) {
    console.warn('[avatarLoader] accessory failed to load', urls.mesh, err)
    return null
  }
  let texture = null
  try {
    if (!urls.texture) throw new Error('no texture')
    texture = configureItemTexture(await textureLoader.loadAsync(urls.texture))
  } catch {
    // An untextured accessory still reads better than skipping it outright.
  }
  object.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.material = new MeshStandardMaterial(
      texture ? { map: texture, ...MATERIAL_PBR.PLAYER } : { color: '#cccccc', ...MATERIAL_PBR.PLAYER },
    )
  })
  return object
}

async function applyItem(root, slot, id) {
  const anchor = root.nodes[slot.attach]
  if (!anchor) return
  const object = await loadItem(slot, id)
  if (!object) return
  // Hats are authored for the portal rig, whose renderer parents them to the
  // head bone lifted 0.8 up; at the bone origin they sink into the head.
  if (slot.origin) {
    wearAtRest(root, slot.attach, slot.origin, object, false)
    if (slot.mirror) wearAtRest(root, slot.mirror, slot.origin, object.clone(), true)
    return
  }
  if (slot.at) object.position.set(...slot.at)
  else if (slot.key === 'hatId') object.position.set(0, HAT_LIFT, 0)
  anchor.add(object)
}

// Parents an accessory authored in the body's rest pose: restInverse(bone) x [mirror] x translate(origin).
function wearAtRest(root, boneName, origin, object, mirrored) {
  const bone = root.nodes[boneName]
  const rest = root.restInverse?.[boneName]
  if (!bone || !rest) return
  const local = rest.clone()
  if (mirrored) local.multiply(new Matrix4().makeScale(-1, 1, 1))
  local.multiply(new Matrix4().makeTranslation(...origin))
  local.decompose(object.position, object.quaternion, object.scale)
  bone.add(object)
}

// A hat can insist on a head ('-1' = the stock one) because it is modelled
// around it; a custom head would poke through. The portal applies this when
// the hat is equipped, but looks reaching us another way (e.g. a remote
// player's saved JSON) may predate it, so enforce it here too.
async function withForcedHead(equipped) {
  for (const key of ['hatId', 'hairId', 'maskId']) {
    if (!isEquipped(equipped[key])) continue
    const item = await describeItem(equipped[key])
    const forced = item?.forceHeadId
    if (forced !== undefined && forced !== null) return { ...equipped, headId: forced }
  }
  return equipped
}

// `equipped` is the shape SDK.avatar.getEquipped() returns. `root` is a
// character from avatar/character.js, whose `nodes` map names every rig node.
// `signal` (optional AbortSignal) lets a caller cancel a stale load.
export async function attachEquippedAccessories(root, equipped, { signal, skinTextureUrl } = {}) {
  if (!root || !equipped) return
  try {
    ownMaterials(root)
    equipped = await withForcedHead(equipped)
    if (signal?.aborted) return
    await applySkin(root, equipped, skinTextureUrl)
    if (signal?.aborted) return
    // Slots load in parallel; each one swallows its own failure.
    await Promise.all(
      AVATAR_SLOTS.filter((slot) => isEquipped(equipped[slot.key])).map((slot) =>
        slot.kind === 'part' ? applyPart(root, slot, equipped[slot.key]) : applyItem(root, slot, equipped[slot.key]),
      ),
    )
  } catch (err) {
    console.warn('[avatarLoader] equipping avatar failed', err)
  }
}

// Where hats and back items sit in model space (the docs' origins; they hang on Neck1 / Spine2).
const MODEL_ORIGIN = { hatId: [0, 5.6, 0], hairId: [0, 5.6, 0], maskId: [0, 5.6, 0], backId: [0, 4.2, 0] }
const translate = (v) => new Matrix4().makeTranslation(...v)

// Boxity's per-bone size hint: a number, [x, y, z] or { x, y, z }.
function anchorScale(character, bone) {
  const a = character.rig?.anchors?.[bone]
  const v = typeof a === 'number' ? [a, a, a] : Array.isArray(a) ? a : a ? [a.x, a.y, a.z] : []
  return new Matrix4().makeScale(...[0, 1, 2].map((i) => (Number.isFinite(v[i]) && v[i] > 0 ? v[i] : 1)))
}

// The worn items on a player's uploaded character (no skin or body parts there). Head and torso
// items are fitted to its head / torso box (`fitFor(bone)`: Boxity's 16 numbers, or null); hand and
// shoe items, and everything on older characters, are scaled by its anchors on player.glb's rest
// pose (`base`).
export async function attachCharacterAccessories(root, base, character, equipped, fitFor) {
  const slots = AVATAR_SLOTS.filter((slot) => slot.kind === 'item' && isEquipped(equipped?.[slot.key]))
  await Promise.all(
    slots.map(async (slot) => {
      try {
        const object = await loadItem(slot, equipped[slot.key])
        if (!object) return
        const origin = slot.origin ?? MODEL_ORIGIN[slot.key]
        const wear = (boneName, item, mirrored) => {
          const bone = root.nodes[boneName]
          if (!bone) return
          const fit = slot.mirror ? null : fitFor(boneName)
          let local
          if (fit) local = new Matrix4().fromArray(fit)
          else {
            const rest = base.restInverse?.[boneName]
            if (!rest) return
            local = anchorScale(character, boneName).multiply(rest)
            if (mirrored) local.multiply(new Matrix4().makeScale(-1, 1, 1))
          }
          local.multiply(translate(origin)).decompose(item.position, item.quaternion, item.scale)
          bone.add(item)
        }
        // The pair's copy is taken before the first one is placed.
        const other = slot.mirror ? object.clone() : null
        wear(slot.attach, object, false)
        if (other) wear(slot.mirror, other, true)
      } catch (err) {
        console.warn('[avatarLoader] item on custom character failed', slot.key, err)
      }
    }),
  )
}

function prop(proportions, key) {
  const spec = PROPORTIONS[key]
  const raw = Number(proportions?.[key])
  return clamp(Number.isFinite(raw) ? raw : spec.def, spec.min, spec.max)
}

// Rescales an already-built character per SDK.avatar.getProportions(). Safe
// to call repeatedly (e.g. from onProportionsChanged) since it only mutates
// existing node transforms, no reload needed. A null `proportions` resets to
// the defaults.
export function applyProportions(root, proportions) {
  if (!root) return
  const n = root.nodes || {}
  const p = {}
  for (const key of Object.keys(PROPORTIONS)) p[key] = prop(proportions, key)

  if (n.ArmL_Offset) n.ArmL_Offset.position.x = RIG.armOffsetX * p.shoulderWidth
  if (n.ArmR_Offset) n.ArmR_Offset.position.x = -RIG.armOffsetX * p.shoulderWidth
  if (n.ArmL1) n.ArmL1.scale.y = p.armLength
  if (n.ArmR1) n.ArmR1.scale.y = p.armLength
  if (n.LegL_Offset) n.LegL_Offset.position.x = RIG.legOffsetX * p.legOffsetX
  if (n.LegR_Offset) n.LegR_Offset.position.x = -RIG.legOffsetX * p.legOffsetX
  if (n.Spine1) n.Spine1.scale.x = p.torsoScaleX
  if (n.Neck_Offset) n.Neck_Offset.position.y = RIG.neckOffsetY * p.neckHeight
  if (n.Neck1) n.Neck1.scale.setScalar(p.headScale)

  // Rig units -> metres uniformly (must not distort), then the portal's
  // height proportion as a vertical stretch only — a taller character isn't
  // proportionally wider, just taller.
  const unitScale = PLAYER_DIMS.height / RIG_HEIGHT
  root.scale.set(unitScale, unitScale * p.height, unitScale)
}
