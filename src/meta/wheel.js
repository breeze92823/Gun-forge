import { ITEMS, ORES, WHEEL } from '../config.js'
import { addCash, set, spend, state, track } from '../state.js'
import { formatNum, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as shopSfx from '../shop/sfx.js'
import { burst } from '../fx/particles.js'
import { player } from '../player.js'
import { hasServer, net, onServer, sendServer } from '../net.js'
import { oreIcon } from '../forge/backpack.js'
import { bigBanner, cashIcon, el, tap } from '../shop/ui.js'
import { bestOre, grant, info } from './rewards.js'
import { ICON, potionIcon } from './icons.js'
import { canReward, watchAd } from '../platform/ads.js'

// The Lucky Wheel. The server owns the spins (free ones accrue every 15 min up to 5), rolls every
// spin (WHEEL.wedges ids, same weights as the backend) and keeps the pity counter: the exclusive
// gun is guaranteed after WHEEL.pity spins without it. More spins are bought with Cash (paid here
// first, refunded if the server refuses). Without a server (offline / no backend) the same rules
// run on this browser. The client grants the prize once the result arrives.

const N = WHEEL.wedges.length
const SEG = 360 / N
const FREE_EVERY = 15 * 60 * 1000
const FREE_CAP = 5
const LOCAL_KEY = 'gun-forge.wheel'
const DAY_MS = 86_400_000
let server = null // { spins, nextAt, pity, offset }
let pendingBuy = null // { n, cost }
let pendingSpin = false
let refresh = null
let onResult = null

// Stored accounts spin on the server; guests / no database on this browser (a server session's
// memory would hand out fresh spins on every reload).
const online = () => !!server && net.connected && net.persist
const mode = () => (online() ? 'server' : hasServer() && net.connected && !net.hydrated ? 'loading' : 'local')

// --- Local wheel (no server) ----------------------------------------------------------------------------
function localLoad() {
  try {
    const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null')
    if (s && Number.isFinite(s.spins)) return s
  } catch {
    // fall through
  }
  return { spins: 1, nextAt: Date.now() + FREE_EVERY, pity: 0 }
}
function localSave(s) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(s))
  } catch {
    // private mode
  }
}
function accrue(s, now = Date.now()) {
  while (s.spins < FREE_CAP && now >= s.nextAt) {
    s.spins++
    s.nextAt += FREE_EVERY
  }
  if (s.spins >= FREE_CAP) s.nextAt = now + FREE_EVERY
  return s
}
function localRoll(s) {
  const total = WHEEL.wedges.reduce((n, w) => n + w.weight, 0)
  let x = Math.random() * total
  let w = WHEEL.wedges[N - 1]
  for (const c of WHEEL.wedges) if ((x -= c.weight) < 0) {
    w = c
    break
  }
  if (w.id !== 'exclusive' && s.pity + 1 >= WHEEL.pity) w = WHEEL.wedges[0]
  s.pity = w.id === 'exclusive' ? 0 : s.pity + 1
  if (w.id === 'spin') s.spins++
  return w
}

export function view() {
  if (mode() === 'server') return { spins: server.spins, nextAt: server.nextAt - server.offset, pity: server.pity }
  const s = accrue(localLoad())
  return s
}
export const spinsReady = () => view().spins > 0

// --- Server ------------------------------------------------------------------------------------------------
function setServer(m) {
  if (!m || typeof m.spins !== 'number') return
  server = { spins: m.spins, nextAt: m.nextAt ?? 0, pity: m.pity ?? server?.pity ?? 0, offset: (m.serverTime ?? Date.now()) - Date.now() }
}
onServer('spins', (m) => {
  setServer(m)
  refresh?.()
})
onServer('spinResult', (m) => {
  pendingSpin = false
  setServer(m)
  if (!m?.ok) {
    hubSfx.denied()
    toast(m?.reason === 'none' ? 'No spins left!' : 'Connecting...', 'bad')
    refresh?.()
    return
  }
  const w = WHEEL.wedges.find((x) => x.id === m.id)
  if (w) onResult?.(w)
})
onServer('buySpinsResult', (m) => {
  if (m?.ok) {
    setServer(m)
    toast(`+${m.n} Spin${m.n > 1 ? 's' : ''}!`, 'good')
  } else if (pendingBuy) {
    addCash(pendingBuy.cost)
    toast('Purchase failed: your Cash was refunded', 'bad')
  }
  pendingBuy = null
  refresh?.()
})

const today = () => Math.floor(Date.now() / DAY_MS)
const dealOpen = () => state.spinDeal !== today()

function buy(opt) {
  const deal = opt.deal && dealOpen()
  const cost = deal ? opt.deal : opt.cost
  if (pendingBuy) return
  if (mode() === 'loading') return toast('Connecting...', 'bad')
  if (!spend(cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(cost - state.cash)} more Cash`, 'bad')
    return
  }
  if (deal) set('spinDeal', today())
  hubSfx.purchase()
  if (mode() === 'server') {
    pendingBuy = { n: opt.n, cost }
    if (!sendServer('buySpins', { n: opt.n })) {
      addCash(cost)
      pendingBuy = null
    }
    return
  }
  const s = accrue(localLoad())
  s.spins += opt.n
  localSave(s)
  toast(`+${opt.n} Spin${opt.n > 1 ? 's' : ''}!`, 'good')
  refresh?.()
}

// A rewarded ad for one spin. Stored accounts get it from the server (it checks the ad's token and
// answers `spins`); everyone else on this browser.
async function adSpin(button) {
  if (mode() === 'loading') return toast('Connecting...', 'bad')
  button.disabled = true
  const server = mode() === 'server'
  if (await watchAd('spin', 'free-spin')) {
    if (!server) {
      const s = accrue(localLoad())
      s.spins++
      localSave(s)
    }
    toast('+1 Spin!', 'good')
  } else toast('No ad right now, try again later', 'bad')
  button.disabled = false
  refresh?.()
}

// --- Window ------------------------------------------------------------------------------------------------
function wedgeArt(w) {
  const p = w.prize
  if (w.id === 'exclusive') return `<span class="wx outline">???</span>`
  if (p.kind === 'cash') return cashIcon
  if (p.kind === 'item') return potionIcon(ITEMS[p.id].color, ITEMS[p.id].effect)
  if (p.kind === 'ore') return oreIcon(ORES.find((o) => o.id === bestOre())?.color ?? '#555')
  if (p.kind === 'bundle') return ICON.rainbow
  if (p.kind === 'spin') return ICON.spin
  return ICON.burst
}
const pctText = (w) => `${w.weight < 1 ? w.weight : Math.round(w.weight * 10) / 10}%`

let angle = 0 // the wheel's current rotation (deg, clockwise)
let fast = false
function render(body) {
  body.innerHTML = ''
  const v = view()
  const win = body.closest('.win')
  const h2 = win?.querySelector('h2')
  if (h2) h2.innerHTML = 'Lucky Wheel <span class="wh-new outline">NEW GUN!</span>'
  const wrap = el('div', 'wh-wrap', '', body)
  el('div', 'wh-pity outline', `Exclusive in <b>${Math.max(1, WHEEL.pity - v.pity)}</b>`, wrap)
  const stage = el('div', 'wh-stage', '', wrap)
  el('div', 'wh-pin', '<svg viewBox="0 0 40 52"><path d="M20 50 4 24a17 17 0 1 1 32 0z" fill="#e3262e" stroke="#10142b" stroke-width="3"/><circle cx="20" cy="18" r="7" fill="#3a1206"/></svg>', stage)
  const wheel = el('div', 'wh-wheel', '', stage)
  wheel.style.transform = `rotate(${angle}deg)`
  // Wedges as conic-gradient slices + labels on rotated arms.
  const cols = { red: '#e8384f', cream: '#fff3dc', ex: '#9a5ee6' }
  wheel.style.background = `conic-gradient(from ${-SEG / 2}deg, ${WHEEL.wedges.map((w, i) => `${w.id === 'exclusive' ? '#8a3fff' : cols[w.bg]} ${i * SEG}deg ${(i + 1) * SEG}deg`).join(', ')})`
  WHEEL.wedges.forEach((w, i) => {
    const arm = el('div', `wh-arm ${w.bg}`, '', wheel)
    arm.style.transform = `rotate(${i * SEG}deg)`
    arm.innerHTML = `<div class="wh-lab"><span class="wl outline">${w.id === 'exclusive' ? 'EXCLUSIVE' : w.label}</span><span class="wa">${wedgeArt(w)}</span><span class="wp outline">${pctText(w)}</span></div>`
  })
  el('div', 'wh-hub', '<i></i>', wheel)
  for (let i = 0; i < 16; i++) {
    const b = el('span', `wh-bulb ${i % 2 ? 'b' : ''}`, '', stage)
    const a = (i / 16) * Math.PI * 2
    b.style.left = `${50 + Math.sin(a) * 47.6}%`
    b.style.top = `${50 - Math.cos(a) * 47.6}%`
  }

  const bar = el('div', 'wh-bar', '', wrap)
  const [b1, b3, b10] = WHEEL.buy
  const deal = dealOpen()
  const d1 = el('button', 'wh-buy deal outline', `${deal ? '<span class="wh-dl">Daily Deal!</span>' : ''}<span class="pr">${cashIcon}${formatNum(deal ? b1.deal : b1.cost)}${deal ? `<s>${formatNum(b1.cost)}</s>` : ''}</span><b>Buy 1</b>`, bar)
  tap(d1, () => buy(b1))
  tap(el('button', 'wh-buy outline', `<span class="pr">${cashIcon}${formatNum(b3.cost)}</span><b>Buy 3</b>`, bar), () => buy(b3))
  const spinB = el('button', 'wh-spin outline', `Spin (${v.spins})`, bar)
  spinB.disabled = v.spins < 1
  tap(el('button', 'wh-buy big outline', `<span class="pr">${cashIcon}${formatNum(b10.cost)}</span><b>Buy 10</b>`, bar), () => buy(b10))
  const fastB = el('button', `wh-fast outline ${fast ? 'on' : ''}`, `<i>${fast ? '✔' : ''}</i>Fast`, bar)
  tap(fastB, () => {
    fast = !fast
    render(body)
  })
  if (canReward()) {
    const ad = el('button', 'wh-buy wh-ad outline', '<b>📺 Watch Ad: +1 Spin</b>', wrap)
    tap(ad, () => adSpin(ad))
  }
  const next = el('div', 'wh-next outline', '', wrap)
  const tick = () => {
    if (!body.isConnected) return
    const w = view()
    const left = w.nextAt - Date.now()
    next.textContent = w.spins >= FREE_CAP ? 'Free spins full!' : `Free spin in ${Math.floor(left / 60000)}:${String(Math.max(0, Math.floor((left % 60000) / 1000))).padStart(2, '0')}`
    if (mode() === 'local' && w.spins !== v.spins && !wheel.classList.contains('turning')) return render(body)
    setTimeout(tick, 1000)
  }
  tick()

  tap(spinB, () => {
    if (pendingSpin || wheel.classList.contains('turning')) return
    if (view().spins < 1) return hubSfx.denied()
    if (mode() === 'loading') return toast('Connecting...', 'bad')
    pendingSpin = true
    spinB.disabled = true
    onResult = (w) => turn(body, wheel, w)
    if (mode() === 'server') {
      if (!sendServer('spin', {})) pendingSpin = false
      return
    }
    const s = accrue(localLoad())
    s.spins--
    accrue(s)
    const w = localRoll(s)
    localSave(s)
    pendingSpin = false
    turn(body, wheel, w)
  })
  refresh = () => body.isConnected && !wheel.classList.contains('turning') && render(body)
}

// Spins the wheel so wedge `w` stops under the pin, ticking past each wedge, then grants it.
function turn(body, wheel, w) {
  const i = WHEEL.wedges.indexOf(w)
  const dur = fast ? 1.4 : 4.6
  const jitter = (Math.random() - 0.5) * SEG * 0.6
  const base = angle - (angle % 360)
  angle = base + 360 * (fast ? 3 : 6) + (360 - i * SEG) + jitter
  wheel.classList.add('turning')
  wheel.style.transition = `transform ${dur}s cubic-bezier(0.12, 0.8, 0.2, 1)`
  wheel.style.transform = `rotate(${angle}deg)`
  const p = player.renderPosition
  let last = 0
  const t0 = performance.now()
  const ticker = () => {
    if (!wheel.isConnected) return
    const m = getComputedStyle(wheel).transform
    const parts = m.startsWith('matrix') ? m.slice(7, -1).split(',').map(Number) : [1, 0]
    const a = (Math.atan2(parts[1], parts[0]) * 180) / Math.PI
    const seg = Math.floor(((a + 360 + SEG / 2) % 360) / SEG)
    if (seg !== last) {
      last = seg
      hubSfx.spinTick(p.x, p.z)
    }
    if (performance.now() - t0 < dur * 1000) requestAnimationFrame(ticker)
  }
  requestAnimationFrame(ticker)
  setTimeout(() => {
    wheel.classList.remove('turning')
    wheel.style.transition = ''
    const text = grant(w.prize, 'wheel')
    track('spin')
    const big = w.id === 'exclusive'
    shopSfx.claim(big)
    if (big) shopSfx.fanfare()
    const i2 = info(w.prize)
    bigBanner(big ? `EXCLUSIVE! ${text}` : text, big ? 'gold' : '', 2)
    const q = player.renderPosition
    burst(q.x, q.y + 2, q.z, { count: big ? 160 : 50, speed: 8, up: 5, spread: 1, life: 1.4, gravity: 8, size: 0.3, color: [i2.color, '#ffffff', '#ffd21f'], intensity: 2.6 })
    if (body.isConnected) render(body)
  }, dur * 1000 + 80)
}

// The Spin button's dot: a spin is ready.
function dotLoop() {
  const btn = [...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Spin'))
  const dot = btn?.querySelector('.dot')
  if (dot) dot.style.display = spinsReady() ? '' : 'none'
  setTimeout(dotLoop, 2000)
}

export function installWheel() {
  registerWindow('spin', { title: 'Lucky Wheel', cls: 'win-forge win-meta win-wheel', render })
  setTimeout(dotLoop, 1500)
}
