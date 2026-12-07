// Tells the server what the other players need to draw you in the hub (backend presence.ts):
// `pose` about 10x a second while you move, `loadout` when your look or area changes, `setAvatar`
// for your Bloxity avatar. All of it also goes out with the join, and again after a rejoin.
import { PRESENCE } from '../config.js'
import { net, sendServer, setJoinExtras } from '../net.js'
import { player } from '../player.js'
import { state } from '../state.js'
import { trainGunId } from '../meta/bonus.js'
import { emoteWire } from '../platform/emotes.js'
import { outfitKey } from '../platform/look.js'
import { getEquippedAvatar, getProportions, getSkinTextureUrl, onAvatarChanged, onProportionsChanged, subscribeAuth } from '../bloxity.js'

const AVATAR_MAX = 3000 // the backend's AVATAR_MAX_LEN

let inDungeon = () => false
const round = (v) => Math.round(v * 100) / 100
const pose = () => ({
  x: round(player.position.x),
  y: round(player.position.y),
  z: round(player.position.z),
  yaw: round(player.facing),
  speed: round(Math.hypot(player.velocity.x, player.velocity.z)),
})

// A forged gun travels as what its model is built from; the others have no copy of your backpack.
function gunLook() {
  const id = inDungeon() ? state.equipped : trainGunId()
  if (!id.startsWith('f-')) return id
  const g = state.forged.find((x) => x.id === id)
  return g ? `f:${g.t}:${g.r}:${g.o}:${g.s}` : 'starter'
}
const loadout = () => ({
  area: inDungeon() ? 'dungeon' : 'hub',
  gun: gunLook(),
  title: state.title,
  aura: state.aura,
  helmet: state.showHelmet ? state.helmet : '',
  chest: state.showChest ? state.chest : '',
  pets: state.pets.filter((p) => p.e).map((p) => p.k),
  emote: emoteWire(),
})

function avatarJson() {
  const equipped = getEquippedAvatar()
  if (!equipped) return ''
  const json = JSON.stringify({ equipped, proportions: getProportions(), skin: getSkinTextureUrl(), outfitKey: outfitKey() })
  return json.length <= AVATAR_MAX ? json : ''
}

let room = null // the room the values below were last sent to
let sentPose = ''
let sentLook = ''
let sentAvatar = ''
let poseT = 0
let lookT = 0

function sendAvatar() {
  const avatar = avatarJson()
  if (avatar !== sentAvatar && sendServer('setAvatar', { avatar })) sentAvatar = avatar
}

export function installPresence(opts) {
  inDungeon = opts.inDungeon
  setJoinExtras(() => ({ pose: pose(), loadout: loadout(), avatar: avatarJson() }))
  onAvatarChanged(sendAvatar)
  onProportionsChanged(sendAvatar)
  subscribeAuth((s) => s.ready && sendAvatar())
}

export function updatePresence(dt) {
  if (!net.connected) return
  if (net.room !== room) {
    room = net.room
    sentPose = sentLook = sentAvatar = ''
    sendAvatar()
  }
  poseT -= dt
  if (poseT <= 0) {
    poseT = PRESENCE.poseEvery
    const p = pose()
    const key = JSON.stringify(p)
    if (key !== sentPose && sendServer('pose', p)) sentPose = key
  }
  lookT -= dt
  if (lookT <= 0) {
    lookT = PRESENCE.lookEvery
    const l = loadout()
    const key = JSON.stringify(l)
    if (key !== sentLook && sendServer('loadout', l)) sentLook = key
  }
}
