// Colyseus link to ../Gun-forge-backend (room "world"): progress saving, server-run rewards,
// leaderboards, and the room the hub's other players come from (multiplayer/).
// Progress is saved on the server and nowhere else: the browser keeps no copy.
// On join the server answers `progress` (the saved doc -> state.hydrate), `noProgress`
// ({ persist }: a new player is stored from now on; a server without a database stores nothing) or
// `serverError` (the save could not be read: never overwrite it). From then on state.snapshot()
// goes out as `saveProgress` whenever it changed, at most every NET.saveEvery s, and when the tab
// hides or closes. localStorage only holds who a guest is (their id, the key to their save).
// Never throws and never blocks play: without a server the game runs, unsaved (savebadge.js says so).
import { Client } from '@colyseus/sdk'
import { DEV_MODE, NET, SERVER_URL } from './config.js'
import { fromLegacy, hydrate, snapshot } from './state.js'
import { authState, canResolveServer, getToken, launchRoomId, locateRoom, resolveServerEndpoint, subscribeAuth, updateRoom } from './bloxity.js'

export const net = { room: null, connected: false, hydrated: false, persist: false, guest: true, failed: false, dropped: false }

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
// Signed-in players use their Bloxity id; everyone else a per-browser guest id, long and random
// because it is the only key to their server save. Dev mode (no SDK) plays as a per-browser dev id.
function stored(key) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function store(key, value) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage blocked: a guest is a new player on every visit.
  }
}
const hex = (bytes) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
function guestId() {
  const old = stored(NET.guestKey)
  if (/^guest-[0-9a-f]{32}$/.test(old)) return old
  const id = `guest-${hex(16)}`
  store(NET.guestKey, id)
  // A browser save made under the old short id follows to the new one (see oldSave).
  const save = old && stored(localKey(old))
  if (save) {
    store(localKey(id), save)
    store(localKey(old), null)
  }
  return id
}
function devId() {
  let id = stored(NET.devKey)
  if (!id) store(NET.devKey, (id = `dev-${hex(3)}`))
  return id
}

// --- Old browser saves ------------------------------------------------------------
// Versions before server-only saving kept progress in localStorage. Such a save is uploaded once,
// to a player the server has nothing for, and removed as soon as the server holds their progress.
const localKey = (id) => `${NET.localKey}:${id}`
const GUEST = guestId()
const DEV = DEV_MODE ? devId() : ''

function oldSave(id) {
  try {
    let raw = stored(localKey(id))
    // A new account with no save of its own takes the guest's (moved, so only once).
    if (!raw && !DEV && id !== GUEST && (raw = stored(localKey(GUEST)))) {
      store(localKey(id), raw)
      store(localKey(GUEST), null)
    }
    if (raw) return JSON.parse(raw)
    // The pre-server save belonged to whoever played in this browser.
    return fromLegacy(JSON.parse(stored(NET.legacyKey) || 'null'))
  } catch {
    return null // corrupt
  }
}
function dropOldSave(id) {
  store(localKey(id), null)
  store(NET.legacyKey, null)
}

function identity() {
  if (DEV) return { userId: DEV, username: `Dev ${DEV.slice(4)}` }
  const u = authState.user
  const id = u && (u._id || u.id || u.userId || u.uid)
  if (!id) return { userId: GUEST, username: authState.guest?.displayName || authState.guest?.username || 'Guest' }
  return { userId: String(id), username: String(u.displayName || u.username || u.name || 'Player') }
}
export const hasServer = () => !!(SERVER_URL || canResolveServer())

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

// Sends the progress to the server, once it has answered for the identity being played.
export function saveNow() {
  savedAt = performance.now()
  if (!net.connected || net.dropped || !net.hydrated || !net.persist || sentId !== playingId) return
  const snap = JSON.stringify(snapshot())
  if (snap === lastSaved) return
  lastSaved = snap
  send('saveProgress', JSON.parse(snap))
}

// Switches to identity `id`: a fresh player until the server sends their save.
function play(id) {
  if (id === playingId) return
  saveNow() // the old identity keeps what it had
  playingId = id
  lastSaved = ''
  loadedFromServer = ''
  net.guest = id === GUEST
  hydrate(null)
}

// --- Connection -------------------------------------------------------------------
function attach(room) {
  net.room = room
  net.connected = true
  net.dropped = false
  // The SDK reconnects a dropped link on its own; until it does, nothing reaches the server.
  room.onDrop(() => {
    net.dropped = true
    net.failed = true
  })
  room.onReconnect(() => {
    net.dropped = false
    net.failed = !net.persist
    lastSaved = '' // anything sent into the drop may be lost: send it all again
    saveNow()
  })
  room.onMessage('progress', (doc) => {
    net.hydrated = true
    net.persist = true
    net.failed = false
    if (typeof doc?.cash === 'number') dropOldSave(sentId)
    lastSaved = ''
    // A reconnect for the identity already loaded from this server: this tab is newer.
    if (loadedFromServer === sentId) return saveNow()
    loadedFromServer = sentId
    playingId = sentId
    hydrate(doc)
    saveNow()
  })
  room.onMessage('noProgress', (msg) => {
    net.hydrated = true
    net.persist = msg?.persist === true
    net.failed = !net.persist
    lastSaved = ''
    if (!net.persist) return
    const old = loadedFromServer !== sentId && oldSave(sentId)
    loadedFromServer = sentId
    if (old) hydrate(old)
    saveNow() // a new player: their first save
  })
  room.onMessage('serverError', () => {
    net.hydrated = false
    net.failed = true
    console.warn('[net] the server could not read the saved progress; server saving is off for this session')
  })
  for (const type of SERVER_EVENTS) room.onMessage(type, (m) => emit(type, m))
  room.onLeave((code) => {
    if (net.room !== room) return
    net.room = null
    net.connected = false
    net.hydrated = false
    net.failed = true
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
    const { room, relay } = await joinRoom({ ...id, token: getToken(), guestId: DEV ? '' : GUEST, ...joinExtras() })
    retryIn = NET.retry
    attach(room)
    updateRoom(relay ? `${relay}~${room.roomId}` : room.roomId)
  } catch (err) {
    net.failed = true
    console.info(`[net] could not reach the server (retrying in ${retryIn}s); progress is not being saved`, err?.message ?? err)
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
  // A fresh player until the server answers with the save.
  play(DEV || GUEST)
  window.addEventListener('pagehide', () => {
    saveNow()
    // Leave on purpose: otherwise the others see this player standing there until the server's
    // reconnect window runs out.
    net.room?.leave()
  })
  document.addEventListener('visibilitychange', () => document.hidden && saveNow())
  if (!hasServer()) {
    net.failed = true
    return console.info('[net] no server configured; progress is not saved')
  }
  subscribeAuth((s) => {
    if (!s.ready) return
    const id = identity()
    play(id.userId)
    if (!net.connected) return void connect()
    if (id.userId === sentId) return send('identify', { username: id.username })
    net.hydrated = false
    sentId = id.userId
    send('identify', { ...id, token: getToken(), guestId: DEV ? '' : GUEST })
  })
}
