// Boxity emotes: the portal draws the picker and sends the id; the clip (degree deltas over the
// bind pose) is played on the avatar, and its id travels to the others in the loadout.
import { Euler, Quaternion } from 'three'
import { environment } from '../bloxity.js'

const DEG = Math.PI / 180
const BLEND = 0.1 // s

let catalogue = null // Promise<Map id -> clip>
function clips() {
  catalogue ??= fetch(`${environment().apiUrl}/v1/avatar/emotes`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((j) => new Map((j.emotes ?? []).map((e) => [e.id, e.clip])))
    .catch(() => {
      catalogue = null // try again with the next emote
      return new Map()
    })
  return catalogue
}

function sample(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1)
  const last = keys[keys.length - 1]
  if (t >= last[0]) return last.slice(1)
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]
    const b = keys[i + 1]
    if (t >= a[0] && t <= b[0]) {
      let s = (t - a[0]) / (b[0] - a[0] || 1)
      s = s * s * (3 - 2 * s)
      return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * s)
    }
  }
  return null
}

const q = new Quaternion()
const d = new Quaternion()
const e = new Euler()

// One per character. play(id) / stop(); update(body, dt) after the animator; true while posing.
export function makeEmotePlayer() {
  let clip = null
  let time = 0
  let token = 0
  let posed = null // the body whose bones are off their bind pose

  function restore() {
    if (!posed) return
    for (const name of posed.names) {
      const bone = posed.body.nodes?.[name]
      const rest = posed.body.bind?.[name]
      if (bone && rest) bone.quaternion.copy(rest)
    }
    posed = null
  }
  const player = {
    id: '',
    async play(id) {
      const mine = ++token
      const found = (await clips()).get(id)
      if (mine !== token || !found?.tracks || !(found.len > 0)) return
      restore()
      clip = found
      time = 0
      player.id = id
    },
    stop() {
      token++
      clip = null
      player.id = ''
      restore()
    },
    update(body, dt) {
      if (!clip || !body?.bind) return false
      time += dt
      if (!clip.loop && time >= clip.len) {
        player.stop()
        return false
      }
      const t = clip.loop ? time % clip.len : time
      const weight = Math.min(1, time / BLEND)
      if (posed?.body !== body) posed = { body, names: new Set() }
      try {
        for (const [name, keys] of Object.entries(clip.tracks)) {
          const bone = body.nodes[name]
          const rest = body.bind[name]
          const v = bone && rest && keys.length ? sample(keys, t) : null
          if (!v) continue
          q.copy(rest).multiply(d.setFromEuler(e.set(v[0] * DEG, v[1] * DEG, v[2] * DEG, 'XYZ')))
          bone.quaternion.slerp(q, weight)
          posed.names.add(name)
        }
      } catch {
        player.stop() // a malformed clip is cosmetic: drop it
        return false
      }
      return true
    },
  }
  return player
}

// The local player's emote. `n` makes picking the same emote again travel as a new one.
export const myEmote = makeEmotePlayer()
let n = 0
export const emoteWire = () => (myEmote.id ? `${myEmote.id}:${n}` : '')
export function playMine(id) {
  if (typeof id !== 'string' || !id) return
  n = (n + 1) % 1000
  myEmote.play(id)
}
