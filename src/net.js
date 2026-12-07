// Colyseus link to ../Gun-forge-backend (room "world"): progress saving, server-run rewards,
// leaderboards, and the room the hub's other players come from (multiplayer/).
// On join the server answers `progress` (the saved doc -> state.hydrate), `noProgress`
// ({ persist }: a new account is stored from now on; a guest or a server without a database is
// not) or `serverError` (the save could not be read: never overwrite it). From then on
// state.snapshot() goes out as `saveProgress` whenever it changed, at most every NET.saveEvery s,
// and when the tab hides or closes.
// The browser keeps a copy per identity (localStorage, NET.localKey + ':' + id): it is the only
// save for guests and whenever the server stores nothing, and the starting point for a signed-in
// player until the server answers. The server's tutorial/stage only ever go up ($max).
// Never throws and never blocks play: without a server the game runs on the browser save.
import { Client } from '@colyseus/sdk'
import { DEV_MODE, NET, SERVER_URL } from './config.js'
import { fromLegacy, hydrate, onChange, snapshot } from './state.js'
import { authState, canResolveServer, getToken, launchRoomId, locateRoom, resolveServerEndpoint, subscribeAuth, updateRoom } from './bloxity.js'

export const net = { room: null, connected: false, hydrated: false, persist: false }

// Other modules talk to the server through these (shop/daily.js, meta/, the leaderboard boards):
// onServer(type, fn) hears a server message, sendServer(type, payload) sends one (false when not
// connected). Every type in SERVER_EVENTS is forwarded.
const SERVER_EVENTS = ['daily', 'dailyResult', 'skipDailyResult', 'spins', 'spinResult', 'buySpinsResult', 'advent', 'adventResult', 'leaderboard', 'adRewardResult']
// Extra join options (multiplayer/presence.js: pose, loadout, avatar): the others see a newcomer at once.
let joinExtras = () => ({})
export function setJoinExtras(fn) {
  joinExtras = fn
}
const handlers = new Map()
export function onServer(type, fn) {
  if (!handlers.has(type)) handlers.set(type, new Set())
  handlers.get(type).add(fn)
}
function emit(type, msg) {
  for (const fn of handlers.get(type) ?? []) {
    try {
      fn(msg)
    } catch (err) {
      console.warn('[net] handler failed', type, err)
    }
  }
}
export function sendServer(type, payload) {
  if (!net.connected) return false
  send(type, payload)
  return true
}

// --- Identity ---------------------------------------------------------------------
// Signed-in players use their Bloxity id; everyone else a per-browser guest id (never stored on
// the server). Dev mode (no SDK) plays as a per-browser dev id, so a local server with Mongo
// keeps its progress.
function storedId(key, make) {
  try {
    let id = localStorage.getItem(key)
    if (!id) localStorage.setItem(key, (id = make()))
    return id
  } catch {
    return make()
  }
}
const rand = () => Math.random().toString(36).slice(2, 8)
const GUEST = storedId(NET.guestKey, () => `guest-${rand()}`)
const DEV = DEV_MODE ? storedId(NET.devKey, () => `dev-${rand()}`) : ''

function identity() {
  if (DEV) return { userId: DEV, username: `Dev ${DEV.slice(4)}` }
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  if (!id) return { userId: GUEST, username: authState.guest?.displayName || authState.guest?.username || 'Guest' }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player') }
}
const isGuestId = (id) => id.startsWith('guest-')
export const hasServer = () => !!(SERVER_URL || canResolveServer())

// --- Browser save --------------------------------------------------------------------
const localKey = (id) => `${NET.localKey}:${id}`
function localLoad(id) {
  try {
    const raw = localStorage.getItem(localKey(id))
    if (raw) return JSON.parse(raw)
    // The pre-server save belonged to whoever played in this browser: hand it to the guest
    // (or dev) identity once.
    if (id === (DEV || GUEST)) {
      const legacy = fromLegacy(JSON.parse(localStorage.getItem(NET.legacyKey) || 'null'))
      if (legacy) {
        localStorage.setItem(localKey(id), JSON.stringify(legacy))
        localStorage.removeItem(NET.legacyKey)
      }
      return legacy
    }
  } catch {
    // Corrupt or blocked: start fresh.
  }
  return null
}
let lastLocal = ''
function localSave(id) {
  try {
    const snap = JSON.stringify(snapshot())
    const key = `${id}|${snap}`
    if (key === lastLocal) return
    lastLocal = key
    localStorage.setItem(localKey(id), snap)
  } catch {
    // Private mode / storage full: this session's progress lasts the page.
  }
}

// --- Saving ------------------------------------------------------------------------
let lastSaved = ''
let savedAt = 0
let sentId = '' // the identity the server knows this session as
let playingId = '' // the identity whose progress is loaded right now

function send(type, payload) {
  try {
    net.room?.send(type, payload)
  } catch (err) {
    console.warn('[net] send failed', type, err)
  }
}

function serverSave() {
  if (!net.connected || !net.hydrated || !net.persist || isGuestId(sentId) || sentId !== playingId) return
  const snap = JSON.stringify(snapshot())
  if (snap === lastSaved) return
  lastSaved = snap
  send('saveProgress', JSON.parse(snap))
}

// Saves where the current identity's progress lives: always the browser copy, plus the server
// once it has answered for this identity. Nothing until auth has settled (who is playing decides
// where).
export function saveNow() {
  savedAt = performance.now()
  if (!playingId) return
  localSave(playingId)
  serverSave()
}
let localTimer = 0
function saveSoon() {
  clearTimeout(localTimer)
  localTimer = setTimeout(() => playingId && localSave(playingId), 400)
}

// Switches the loaded progress to identity `id` (its browser copy, or a fresh player).
function play(id) {
  if (id === playingId) return
  if (playingId) saveNow() // the old identity keeps what it had
  playingId = id
  lastSaved = ''
  const saved = localLoad(id)
  carryGuest = !saved && !isGuestId(id) && !DEV
  hydrate(saved)
}

// A guest who signs in to an account with nothing saved keeps what they played (once: the guest
// copy is used up, so it can never fill a second account).
let carryGuest = false
function takeGuestSave() {
  if (!carryGuest) return
  carryGuest = false
  const saved = localLoad(GUEST)
  if (!saved) return
  hydrate(saved)
  try {
    localStorage.removeItem(localKey(GUEST))
  } catch {
    // Storage blocked: nothing was kept anyway.
  }
}

// --- Connection -------------------------------------------------------------------
function attach(room) {
  net.room = room
  net.connected = true
  room.onMessage('progress', (doc) => {
    net.hydrated = true
    net.persist = true
    // A reconnect for the identity already loaded from this server: this tab is newer.
    if (loadedFromServer === sentId) return saveNow()
    loadedFromServer = sentId
    playingId = sentId
    lastSaved = ''
    hydrate(doc)
    saveNow()
  })
  room.onMessage('noProgress', (msg) => {
    net.hydrated = true
    net.persist = msg?.persist === true
    loadedFromServer = sentId
    lastSaved = ''
    if (net.persist) takeGuestSave()
    saveNow() // a new account: its first save (the browser copy's progress comes along)
  })
  room.onMessage('serverError', () => {
    net.hydrated = false
    console.warn('[net] the server could not read the saved progress; server saving is off for this session')
  })
  for (const type of SERVER_EVENTS) room.onMessage(type, (m) => emit(type, m))
  room.onLeave((code) => {
    if (net.room !== room) return
    net.room = null
    net.connected = false
    net.hydrated = false
    updateRoom('')
    // The same account joined somewhere else: rejoining would only throw that one out again.
    if (code === NET.replacedCode) {
      replaced = true
      return emit('replaced')
    }
    setTimeout(connect, NET.rejoin * 1000)
  })
}
let loadedFromServer = ''
let replaced = false

// ?roomId= (the game page's Open Rooms, friend invites): tried once, then normal matchmaking.
let launch = launchRoomId()
async function joinInvited(options) {
  const id = launch
  launch = ''
  if (!id) return null
  try {
    if (SERVER_URL) return { room: await new Client(SERVER_URL).joinById(id.split('~').pop(), options), relay: '' }
    const spot = await locateRoom(id)
    return spot && { room: await new Client(spot.endpoint).joinById(spot.roomId, options), relay: spot.relayRoomId }
  } catch (err) {
    console.info('[net] that room is gone or full; matchmaking instead', err?.message ?? err)
    return null
  }
}

async function joinRoom(options) {
  const invited = await joinInvited(options)
  if (invited) return invited
  if (SERVER_URL) return { room: await new Client(SERVER_URL).joinOrCreate('world', options), relay: '' }
  const { endpoint, relayRoomId } = await resolveServerEndpoint(/^(guest|dev)-/.test(options.userId) ? undefined : options.userId)
  return { room: await new Client(endpoint).joinOrCreate('world', options), relay: relayRoomId }
}

let connecting = false
let retryIn = NET.retry
async function connect() {
  if (!hasServer() || connecting || net.connected || replaced) return
  connecting = true
  try {
    const id = identity()
    sentId = id.userId
    const { room, relay } = await joinRoom({ ...id, token: getToken(), ...joinExtras() })
    retryIn = NET.retry
    attach(room)
    updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
  } catch (err) {
    console.info(`[net] could not reach the server (retrying in ${retryIn}s); playing on the browser save`, err?.message ?? err)
    setTimeout(connect, retryIn * 1000)
    retryIn = Math.min(retryIn * 2, NET.retryMax)
  } finally {
    connecting = false
  }
}

setInterval(() => {
  if (!document.hidden && performance.now() - savedAt >= NET.saveEvery * 1000) saveNow()
}, 1000)

export function initNet() {
  // Play right away on this browser's guest (or dev) save; a signed-in player's own progress
  // replaces it once auth settles (browser copy) and again when the server answers.
  play(DEV || GUEST)
  onChange(saveSoon)
  window.addEventListener('pagehide', () => {
    saveNow()
    // Leave on purpose: otherwise the others see this player standing there until the server's
    // reconnect window runs out.
    net.room?.leave()
  })
  document.addEventListener('visibilitychange', () => document.hidden && saveNow())
  if (!hasServer()) {
    if (!DEV) subscribeAuth((s) => s.ready && play(identity().userId))
    return console.info('[net] no server configured; progress is kept in this browser')
  }
  subscribeAuth((s) => {
    if (!s.ready) return
    const id = identity()
    if (id.userId !== playingId) {
      saveNow() // the old identity's last save, before the switch
      play(id.userId)
    }
    if (!net.connected) return void connect()
    if (id.userId === sentId) return send('identify', { username: id.username })
    net.hydrated = false
    sentId = id.userId
    send('identify', { ...id, token: getToken() })
  })
}
