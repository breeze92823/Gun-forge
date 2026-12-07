// The Boxity features that sit on top of the game: ads, leaderboards, overhead chat bubbles,
// emotes, friend-join toasts, ribbon fanfare, pointer lock and the show_fps setting.
import * as THREE from 'three'
import './platform.css'
import { onPlayerEvent, onSetting, settings } from '../bloxity.js'
import { net } from '../net.js'
import { forgeOpen } from '../forge/index.js'
import * as sfx from '../shop/sfx.js'
import { remoteRoot } from '../multiplayer/remotes.js'
import { installAds, showScreen } from './ads.js'
import { installLeaderboards } from './leaderboards.js'
import { myEmote, playMine } from './emotes.js'
import { installSocialUi } from './social-ui.js'
import { call } from './safe.js'

// --- Chat bubbles: Boxity owns the chat, the game only knows where the heads are ----------
function installChat(playerGroup) {
  call((SDK) =>
    SDK.chat.onMessage((m) => {
      call(() => {
        const target = m.isLocalPlayer ? playerGroup : remoteRoot(m.userId)
        if (!target) return
        // Others carry a name tag (and maybe a title) above the head.
        SDK.chat.attachBubble(THREE, target, SDK.chat.bubbleText(m), { height: (m.isLocalPlayer ? 2.6 : 3.4) + (target.userData.lift ?? 0) })
      })
    }),
  )
}

// --- "X joined you": report the room's players; the portal only toasts the player's friends ------
let joinRoom = null
const known = new Set()
let settled = false
function reportJoins() {
  const players = net.connected ? net.room?.state?.players : null
  if (!players) return
  if (net.room !== joinRoom) {
    joinRoom = net.room
    known.clear()
    settled = false
  }
  if (!players.get(joinRoom.sessionId)) return // the roster has not arrived yet
  players.forEach((p, id) => {
    if (id === joinRoom.sessionId || known.has(id) || !p.username) return
    known.add(id)
    call((SDK) => (settled ? SDK.game.playerJoined(p.username) : SDK.game.playerInRoom(p.username)))
  })
  settled = true
}

// --- FPS counter (the portal's show_fps) ------------------------------------------------------
let fpsEl = null
let frames = 0
let since = 0
function showFps(on) {
  if (on && !fpsEl) {
    fpsEl = document.createElement('div')
    fpsEl.className = 'pf-fps'
    document.body.appendChild(fpsEl)
  } else if (!on) {
    fpsEl?.remove()
    fpsEl = null
  }
}

export function installPlatform({ playerGroup }) {
  installAds()
  installLeaderboards()
  installSocialUi()
  installChat(playerGroup)
  showFps(settings.show_fps === true)
  onSetting((key, value) => key === 'show_fps' && showFps(value))
  onPlayerEvent((event, data) => {
    if (event === 'play_emote') playMine(data)
    else if (event === 'stop_emote') myEmote.stop()
    else if (event === 'pointer_lock_changed' && data === false) document.exitPointerLock?.()
  })
  // Boxity draws the ribbon's popup; the game only celebrates.
  call((SDK) => SDK.badges?.onEarned(() => sfx.fanfare()))
}

export function updatePlatform(dt, { inDungeon }) {
  reportJoins()
  showScreen(forgeOpen() ? null : document.querySelector('.win-back') ? 'panel' : 'gameplay')
  if (inDungeon && myEmote.id) myEmote.stop()
  if (fpsEl) {
    frames++
    since += dt
    if (since >= 0.5) {
      fpsEl.textContent = `${Math.round(frames / since)} FPS`
      frames = 0
      since = 0
    }
  }
}
