import { CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { ADVENT } from '../config.js'
import { addCash, onChange, set, spend, state } from '../state.js'
import { formatNum, openWindow, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { burst } from '../fx/particles.js'
import { player } from '../player.js'
import { hasServer, net, onServer, sendServer } from '../net.js'
import { addSpot } from '../hub/interact.js'
import { block } from '../hub/bricks.js'
import { label, solidBox } from '../propkit.js'
import { cashIcon, el, tap } from '../shop/ui.js'
import { grant, info } from './rewards.js'
import { fmtTime } from './items.js'

// The Advent Calendar: a festive house of 25 doors in the hub's winter corner. Door d opens on
// December d (the server's UTC clock for stored accounts; this browser's for guests without a
// server). Missed doors freeze; thawing one costs Cash (refunded if the server refuses). Four
// presents (days 7, 14, 21 and the big day-25 surprise) open once every door up to their day is
// open. Rewards are granted only once the server says ok.

const N = ADVENT.days
const GIFT_DAYS = Object.keys(ADVENT.gifts).map(Number)
const DAY_MS = 86_400_000
let server = null // { year, today, opened, gifts, nextAt, offset }
let pending = null // { day, gift, cost }
let refresh = null

// Stored accounts use the server's calendar; guests / no database keep theirs in the browser save
// (a server session's memory would reset on every reload).
const online = () => !!server && net.connected && net.persist
const mode = () => (online() ? 'server' : hasServer() && net.connected && !net.hydrated ? 'loading' : 'local')

function localToday(now = Date.now()) {
  const d = new Date(now)
  return d.getUTCMonth() === 11 ? d.getUTCDate() : 0
}
function localState() {
  const year = new Date().getUTCFullYear()
  const a = state.adventLocal
  if (a.year !== year) {
    const fresh = { year, opened: [], gifts: [] }
    set('adventLocal', fresh)
    return fresh
  }
  return a
}

export function view() {
  if (mode() === 'server') return { mode: 'server', today: server.today, opened: server.opened, gifts: server.gifts, nextAt: server.nextAt - server.offset }
  if (mode() === 'loading') return { mode: 'loading', today: 0, opened: [], gifts: [], nextAt: 0 }
  const a = localState()
  return { mode: 'local', today: localToday(), opened: a.opened, gifts: a.gifts, nextAt: (Math.floor(Date.now() / DAY_MS) + 1) * DAY_MS }
}
export const adventOpenedCount = () => view().opened.length

// A door's state: 'open' | 'today' | 'frozen' | 'locked' (future / out of season).
function doorState(v, d) {
  if (v.opened.includes(d)) return 'open'
  if (!v.today || d > v.today) return 'locked'
  return d === v.today ? 'today' : 'frozen'
}
const giftReady = (v, d) => !v.gifts.includes(d) && Array.from({ length: d }, (_, i) => i + 1).every((i) => v.opened.includes(i))
export function claimable() {
  const v = view()
  if (v.today && v.today <= N && !v.opened.includes(v.today)) return true
  return GIFT_DAYS.some((d) => giftReady(v, d))
}

// --- Opening -------------------------------------------------------------------------------------------
function opened(day, gift) {
  const r = gift ? ADVENT.gifts[day] : ADVENT.rewards[day]
  const text = grant(r, `advent${day}`)
  reveal(r, text, gift || day === 25)
  refresh?.(gift ? null : day)
  syncSet()
}

function open(day, gift = false) {
  const v = view()
  if (pending) return
  if (v.mode === 'loading') return toast('Connecting to the server...', 'bad')
  if (gift) {
    if (!giftReady(v, day)) {
      hubSfx.denied()
      return toast(v.gifts.includes(day) ? 'Already opened!' : `Open every door up to Day ${day} first!`, 'bad', 2.4)
    }
  } else {
    const s = doorState(v, day)
    if (s === 'open') return toast(`Day ${day}: ${info(ADVENT.rewards[day]).name}`, '', 1.8)
    if (s === 'locked') {
      hubSfx.denied()
      return toast(v.today ? `Opens on December ${day}!` : 'The Advent Calendar opens on December 1st!', 'bad', 2.4)
    }
  }
  const thaw = !gift && doorState(v, day) === 'frozen'
  const cost = thaw ? ADVENT.thawCost(day) : 0
  if (thaw && !spend(cost)) {
    hubSfx.denied()
    return toast(`Thawing Day ${day} costs ${formatNum(cost)} Cash`, 'bad', 2.4)
  }
  if (v.mode === 'server') {
    pending = { day, gift, cost }
    if (!sendServer('adventOpen', { day, thaw, gift })) {
      if (cost) addCash(cost)
      pending = null
    }
    return
  }
  const a = localState()
  if (gift) set('adventLocal', { ...a, gifts: [...a.gifts, day] })
  else set('adventLocal', { ...a, opened: [...a.opened, day] })
  opened(day, gift)
}

function setServer(m) {
  if (!m || !Array.isArray(m.opened)) return
  server = { today: m.today ?? 0, opened: m.opened, gifts: m.gifts ?? [], nextAt: m.nextAt ?? 0, offset: (m.serverTime ?? Date.now()) - Date.now() }
}
onServer('advent', (m) => {
  setServer(m)
  refresh?.()
  syncSet()
})
onServer('adventResult', (m) => {
  setServer(m)
  const p = pending
  pending = null
  if (m?.ok && p && m.day === p.day && !!m.gift === p.gift) return opened(p.day, p.gift)
  if (p?.cost) addCash(p.cost)
  hubSfx.denied()
  toast(m?.reason === 'save' ? 'Could not save, try again' : m?.reason === 'season' ? 'The Advent Calendar is closed' : 'Not ready yet!', 'bad')
  refresh?.()
})

// --- Reveal ("Snow Globe Cannon - In your Backpack!") -----------------------------------------------------
function reveal(r, text, big) {
  const i = info(r)
  const o = el('div', 'adv-reveal', '', document.body)
  o.style.setProperty('--rc', i.color)
  o.innerHTML = `<div class="rays"></div><div class="art">${i.art}</div><b class="outline">${text}</b><span class="outline">${r.kind === 'cash' || r.kind === 'damage' ? 'Added!' : 'In your Backpack!'}</span>`
  for (let k = 0; k < 40; k++) {
    const c = el('i', 'conf', '', o)
    c.style.left = `${Math.random() * 100}%`
    c.style.background = ['#ff6b9a', '#5aa8ff', '#ffd21f', '#ffffff', '#7dff5a'][k % 5]
    c.style.animationDelay = `${Math.random() * 0.6}s`
    c.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`)
  }
  shopSfx.claim(true)
  if (big) shopSfx.fanfare()
  const p = player.renderPosition
  burst(p.x, p.y + 2.5, p.z, { count: big ? 140 : 60, speed: 8, up: 5, spread: 1, life: 1.5, gravity: 8, size: 0.3, color: ['#ff6b9a', '#5aa8ff', '#ffd21f', '#ffffff'], intensity: 2.6 })
  const close = () => o.remove()
  setTimeout(() => tap(o, close, false), 500)
  setTimeout(close, 2600)
}

// --- Window ---------------------------------------------------------------------------------------------------
function present(d, v, wrap) {
  const ready = giftReady(v, d)
  const done = v.gifts.includes(d)
  const g = el('button', `adv-gift ${d === 25 ? 'big' : ''} ${ready ? 'ready' : ''} ${done ? 'done' : ''}`, '', wrap)
  const r = ADVENT.gifts[d]
  g.innerHTML = `<span class="tag outline">${d === 25 ? 'BIG SURPRISE!' : 'EXCLUSIVE!'}</span><div class="box">${done ? `<div class="got">${info(r).art}</div>` : '<span class="q outline">?</span>'}</div><div class="ped"><span class="outline">DAY ${d}</span></div>`
  tap(g, () => (done ? toast(info(r).name, '', 1.8) : open(d, true)))
}

function render(body, popDay = null) {
  body.innerHTML = ''
  const v = view()
  const wrap = el('div', 'adv-wrap', '', body)
  const left = el('div', 'adv-side', '', wrap)
  const house = el('div', 'adv-house', '', wrap)
  const right = el('div', 'adv-side', '', wrap)
  present(7, v, left)
  present(14, v, left)
  present(21, v, right)
  present(25, v, right)
  house.innerHTML = `<div class="adv-roof"><div class="adv-lights"></div><div class="adv-day"><span class="outline">DAY</span><b>${v.today && v.today <= 31 ? Math.min(v.today, 25) : '-'}</b></div></div><div class="adv-title outline">ADVENT CALENDAR</div>`
  const grid = el('div', 'adv-grid', '', house)
  for (const [day, c, r, cs, rs, col] of ADVENT.layout) {
    const s = doorState(v, day)
    const big = cs > 1 || rs > 1
    const cell = el('div', `adv-cell ${s} ${big ? 'big' : ''}`, '', grid)
    cell.style.gridArea = `${r} / ${c} / span ${rs} / span ${cs}`
    const rw = info(ADVENT.rewards[day])
    cell.innerHTML = `<div class="inside" style="--rc:${rw.color}">${rw.art}${rw.amount && ADVENT.rewards[day].kind !== 'gun' ? `<span class="am outline">${rw.amount}</span>` : ''}</div><button class="door c-${col} ${popDay === day ? 'swing' : ''}"><span class="n outline">${day}</span>${s === 'frozen' ? `<span class="th outline">${cashIcon}${formatNum(ADVENT.thawCost(day))}</span>` : ''}<i class="knob"></i></button>`
    tap(cell.querySelector('.door'), () => open(day))
  }
  const timer = el('div', 'adv-timer outline', '', house)
  const tick = () => {
    if (!body.isConnected) return
    const w = view()
    timer.textContent = w.mode === 'loading' ? 'Connecting...' : !w.today ? 'Opens December 1st!' : w.today >= N ? 'Merry Christmas!' : fmtTime(w.nextAt - Date.now()).padStart(8, '0')
    setTimeout(tick, 1000)
  }
  tick()
  if (popDay) {
    const p = el('div', 'adv-plus outline', '+1', house)
    setTimeout(() => p.remove(), 1200)
  }
  refresh = (day = null) => body.isConnected && render(body, day)
}

// --- The calendar house in the hub (winter corner) ----------------------------------------------------------
const SET = { x: -12.4, z: 62.3, face: 0, k: 1.3 } // at the deck's back edge; its front (-Z) faces the courtyard
let setTex = null
let paintSet = null
let setKey = ''
function syncSet() {
  const v = view()
  const key = `${v.today}|${v.opened.join(',')}|${v.gifts.join(',')}`
  if (key === setKey) return
  setKey = key
  paintSet?.()
}
function buildSet(scene) {
  const g = new Group()
  g.position.set(SET.x, 0, SET.z)
  g.rotation.y = SET.face
  g.scale.setScalar(SET.k)
  scene.add(g)
  // Base, posts and the red house body.
  block(g, 6.4, 0.5, 1.6, 0, 0, 0, '#6b3a1f')
  block(g, 5.6, 5.2, 0.6, 0, 0.5, 0.2, '#c8202e')
  for (const s of [-1, 1]) block(g, 0.4, 5.6, 0.8, s * 2.9, 0.5, 0.3, '#fff3dc')
  // Roof: two slanted white slabs with a snowy cap.
  for (const s of [-1, 1]) {
    const r = block(g, 3.8, 0.4, 1.4, s * 1.55, 6.55, 0.2, '#f4f8ff', { fromFloor: false })
    r.rotation.z = s * -0.52
  }
  block(g, 0.9, 1.4, 0.9, 1.6, 6.6, -0.2, '#b8323a')
  // Door board (canvas): the real calendar's doors, opened ones showing their prize colour.
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 420
  const ctx = c.getContext('2d')
  setTex = new CanvasTexture(c)
  setTex.colorSpace = SRGBColorSpace
  const COL = { blue: '#2a3fc0', purple: '#5a3fd0', teal: '#1aa3b0', green: '#2fae4a', gold: '#e8a21a', white: '#e8e8ee', ice: '#9fdcff' }
  paintSet = () => {
    const v = view()
    ctx.fillStyle = '#c8202e'
    ctx.fillRect(0, 0, 512, 420)
    ctx.fillStyle = '#1d2fa0'
    ctx.fillRect(40, 8, 432, 52)
    ctx.font = '700 36px Fredoka, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 6
    ctx.strokeStyle = '#10142b'
    ctx.strokeText('ADVENT CALENDAR', 256, 36)
    ctx.fillStyle = '#ffd21f'
    ctx.fillText('ADVENT CALENDAR', 256, 36)
    const cw = 58
    const ch = 66
    for (const [day, col, row, cs, rs, color] of ADVENT.layout) {
      const x = 24 + (col - 1) * cw
      const y = 70 + (row - 1) * ch
      const s = doorState(v, day)
      ctx.fillStyle = '#ffd21f'
      ctx.fillRect(x, y, cs * cw - 4, rs * ch - 4)
      ctx.fillStyle = s === 'open' ? '#fff3dc' : s === 'frozen' ? '#bfe9ff' : COL[color]
      ctx.fillRect(x + 3, y + 3, cs * cw - 10, rs * ch - 10)
      ctx.font = `700 ${cs > 1 ? 44 : 28}px Fredoka, sans-serif`
      ctx.lineWidth = 6
      ctx.strokeText(s === 'open' ? '✓' : `${day}`, x + (cs * cw - 4) / 2, y + (rs * ch - 4) / 2)
      ctx.fillStyle = s === 'open' ? '#2fae4a' : s === 'today' ? '#ffd21f' : '#ffffff'
      ctx.fillText(s === 'open' ? '✓' : `${day}`, x + (cs * cw - 4) / 2, y + (rs * ch - 4) / 2)
    }
    setTex.needsUpdate = true
  }
  paintSet()
  document.fonts?.ready?.then(paintSet)
  const board = new Mesh(new PlaneGeometry(5.0, 4.1), new MeshStandardMaterial({ map: setTex, emissive: '#ffffff', emissiveMap: setTex, emissiveIntensity: 0.3, roughness: 0.6 }))
  board.position.set(0, 3.0, -0.12)
  board.rotation.y = Math.PI // the house's front is its -Z side (it faces the courtyard)
  g.add(board)
  // The four presents (days 7, 14, 21, 25) on little pedestals in front.
  const gifts = [[-2.2, 0.6, '#2a3fc0'], [-0.9, 0.6, '#2a3fc0'], [0.6, 0.6, '#2a3fc0'], [2.1, 0.85, '#ffd21f']]
  for (const [x, s, col] of gifts) {
    block(g, s + 0.3, 0.5, s + 0.3, x, 0, -1.5, '#e8f4ff')
    block(g, s, s, s, x, 0.5, -1.5, col)
    block(g, s + 0.05, s + 0.05, 0.16, x, 0.48, -1.5, col === '#ffd21f' ? '#8fe0ff' : '#ffd21f')
    block(g, 0.16, s + 0.05, s + 0.05, x, 0.48, -1.5, col === '#ffd21f' ? '#8fe0ff' : '#ffd21f')
  }
  const t = label('Advent Calendar', 0.9, { color: '#ffe680', outline: '#8a1020' })
  t.position.set(SET.x, 9.6, SET.z)
  scene.add(t)
  solidBox(3.2 * SET.k, 3.5 * SET.k, 0.9 * SET.k, SET.x, 3.5 * SET.k, SET.z)
  solidBox(3.1 * SET.k, 0.6, 0.6 * SET.k, SET.x, 0.6, SET.z - 1.5 * SET.k) // the presents' row
  addSpot({ x: SET.x, z: SET.z - 4.2, radius: 3.4, height: 3.2, text: () => (claimable() ? 'Open a Door!' : 'Advent Calendar'), action: () => openWindow('advent') })
}

function dotLoop() {
  const btn = [...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Advent'))
  const dot = btn?.querySelector('.dot')
  if (dot) dot.style.display = claimable() ? '' : 'none'
  setTimeout(dotLoop, 2000)
}

export function installAdvent(scene) {
  registerWindow('advent', { title: 'Advent Calendar', cls: 'win-forge win-meta win-advent', render: (b) => render(b) })
  buildSet(scene)
  onChange(syncSet)
  setTimeout(dotLoop, 1500)
}
