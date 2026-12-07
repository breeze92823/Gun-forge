import { DAILY, FORGE, ORES } from '../config.js'
import { addCash, addOre, set, spend, state } from '../state.js'
import { formatNum, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import { hasServer, net, onServer, sendServer } from '../net.js'
import { gunThumb } from '../forge/models.js'
import { oreIcon } from '../forge/backpack.js'
import { oreValue, RARITIES } from '../forge/data.js'
import * as sfx from './sfx.js'
import { bigBanner, cashIcon, el, powerIcon, tap } from './ui.js'
import { grant as grantReward, info } from '../meta/rewards.js'

// Daily Rewards: a 28-day calendar (DAILY in config). Each new UTC day unlocks one more day; any
// unlocked day can be claimed. A saved player's calendar (guests too) lives on the server (claims and skips
// go through `claimDaily` / `skipDaily`, and the reward is granted only when the server says ok);
// without a server or database it runs in this page (`state.dailyLocal`, this browser's clock).
// Skips cost Cash (no premium currency anywhere).
const N = DAILY.days.length
const DAY_MS = 86_400_000
const bootAt = performance.now()
let server = null // the server's view: { unlocked, claimed, nextAt, serverTime }, + clock offset
let pendingClaim = -1
let pendingSkip = null // { days, cost }
let refresh = null

const mode = () => {
  if (server && net.persist && net.connected) return 'server'
  if (server && net.persist) return 'offline' // a stored calendar we can't reach right now
  if (hasServer() && !net.hydrated && performance.now() - bootAt < 8000) return 'loading'
  return 'local'
}

// --- Local calendar (no server / database) ---------------------------------------------------------------
const today = () => Math.floor(Date.now() / DAY_MS)
function rollLocal() {
  const d = state.dailyLocal
  if (d.last >= today()) return
  const next = d.day === 0 || d.claimed.length >= N ? { day: 1, claimed: [] } : { day: Math.min(N, d.day + 1), claimed: d.claimed }
  set('dailyLocal', { ...next, last: today() })
}

export function view() {
  const m = mode()
  if (m === 'server' || m === 'offline') {
    return { mode: m, unlocked: server.unlocked, claimed: server.claimed, nextAt: server.nextAt - server.offset }
  }
  if (m === 'loading') return { mode: m, unlocked: 0, claimed: [], nextAt: 0 }
  rollLocal()
  const d = state.dailyLocal
  return { mode: m, unlocked: Math.min(N, d.day), claimed: d.claimed, nextAt: (today() + 1) * DAY_MS }
}
export const claimable = () => {
  const v = view()
  for (let i = 0; i < v.unlocked; i++) if (!v.claimed.includes(i)) return true
  return false
}

// --- Rewards ------------------------------------------------------------------------------------------
function gunSpec(r, i) {
  const R = FORGE.rarities[r.r]
  return { id: `f-d${String(i).padStart(2, '0')}${Math.random().toString(36).slice(2, 5)}`, t: r.t, r: r.r, o: r.o, n: r.name, m: Math.round((R.mult[0] + (R.mult[1] - R.mult[0]) * 0.75) * 100) / 100, q: 4, v: Math.round(R.value * 1.1), s: 7000 + i * 131, l: true }
}
function grant(i) {
  const r = DAILY.days[i]
  let text = ''
  if (r.kind === 'cash') {
    addCash(r.n)
    text = `+${formatNum(r.n)} Cash`
  } else if (r.kind === 'damage') {
    set('damage', state.damage + r.n)
    text = `+${formatNum(r.n)} Damage`
  } else if (r.kind === 'ore') {
    let kept = 0
    for (let k = 0; k < r.n; k++) if (addOre(r.ore)) kept++
    const extra = r.n - kept
    const name = ORES.find((o) => o.id === r.ore)?.name ?? r.ore
    text = `+${r.n} ${name}`
    if (extra) {
      addCash(extra * oreValue(r.ore))
      toast(`Ore Bag full: ${extra} ${name} paid as ${formatNum(extra * oreValue(r.ore))} Cash`, '', 3.2)
    }
  } else if (r.kind !== 'gun') {
    text = grantReward(r, `daily${i}`) // items (potions, eggs), armor, auras, pets
    if (r.kind === 'armor') toast(`${text} added to your Backpack!`, 'good', 3)
  } else if (r.kind === 'gun') {
    if (state.forged.length >= FORGE.maxGuns) {
      const cash = Math.round(FORGE.rarities[r.r].value * 1.1)
      addCash(cash)
      text = `+${formatNum(cash)} Cash`
      toast('Backpack full: the gun was paid out in Cash', '', 3.2)
    } else {
      set('forged', [...state.forged, gunSpec(r, i)])
      text = r.name
      toast(`${r.name} added to your Backpack!`, 'good', 3)
    }
  }
  const big = r.kind === 'gun' || r.kind === 'armor'
  sfx.claim(big)
  bigBanner(text, big ? 'gold' : '', 1.8)
}

function claim(i) {
  const v = view()
  if (i >= v.unlocked || v.claimed.includes(i) || pendingClaim >= 0) return
  if (v.mode === 'server') {
    pendingClaim = i
    if (!sendServer('claimDaily', { day: i })) pendingClaim = -1
    return
  }
  if (v.mode !== 'local') {
    hubSfx.denied()
    toast('Connecting to the server...', 'bad')
    return
  }
  set('dailyLocal', { ...state.dailyLocal, claimed: [...state.dailyLocal.claimed, i].sort((a, b) => a - b) })
  grant(i)
  refresh?.()
}

function skip(days) {
  const v = view()
  const cost = days === 1 ? DAILY.skip1 : DAILY.skip7
  if (v.unlocked >= N || pendingSkip) return
  if (v.mode !== 'server' && v.mode !== 'local') {
    hubSfx.denied()
    toast('Connecting to the server...', 'bad')
    return
  }
  if (!spend(cost)) {
    hubSfx.denied()
    toast(`Need ${formatNum(cost - state.cash)} more Cash`, 'bad')
    return
  }
  sfx.skip(days)
  if (v.mode === 'server') {
    pendingSkip = { days, cost }
    if (!sendServer('skipDaily', { days })) {
      addCash(cost)
      pendingSkip = null
    }
    return
  }
  set('dailyLocal', { ...state.dailyLocal, day: Math.min(N, state.dailyLocal.day + days) })
  toast(`Skipped ${days} day${days > 1 ? 's' : ''}!`, 'good')
  refresh?.()
}

// --- Server -------------------------------------------------------------------------------------------
function setServer(m) {
  if (!m || typeof m.unlocked !== 'number') return
  server = { unlocked: m.unlocked, claimed: Array.isArray(m.claimed) ? m.claimed : [], nextAt: m.nextAt ?? 0, offset: (m.serverTime ?? Date.now()) - Date.now() }
}
onServer('daily', (m) => {
  setServer(m)
  if (pendingSkip) {
    toast(`Skipped ${pendingSkip.days} day${pendingSkip.days > 1 ? 's' : ''}!`, 'good')
    pendingSkip = null
  }
  refresh?.()
})
onServer('dailyResult', (m) => {
  setServer(m)
  const i = pendingClaim
  pendingClaim = -1
  if (m?.ok && m.day === i) grant(i)
  else if (i >= 0) {
    hubSfx.denied()
    toast(m?.reason === 'save' ? 'Could not save, try again' : 'Not ready yet!', 'bad')
  }
  refresh?.()
})
onServer('skipDailyResult', (m) => {
  if (!m?.ok && pendingSkip) {
    addCash(pendingSkip.cost) // refused: the Cash comes back
    toast('Skip failed: your Cash was refunded', 'bad')
    pendingSkip = null
  }
  setServer(m)
  refresh?.()
})

// --- Window -------------------------------------------------------------------------------------------
const KIND_BG = { cash: ['#ffd86a', '#f0a21a'], damage: ['#ff7a6a', '#d8302b'], gun: ['#7b5cff', '#2a1a8a'], item: ['#7fe0a0', '#2a9a5a'], armor: ['#9fe8ff', '#2a6fc0'] }
function tileArt(r, i) {
  if (r.kind === 'cash') return `<div class="dl-art">${cashIcon}</div><b class="outline">+${formatNum(r.n)}</b>`
  if (r.kind === 'damage') return `<div class="dl-art">${powerIcon}</div><b class="outline">+${formatNum(r.n)}</b>`
  if (r.kind === 'ore') return `<div class="dl-art">${oreIcon(ORES.find((o) => o.id === r.ore)?.color ?? '#999')}</div><b class="outline">x${r.n}</b>`
  if (r.kind === 'armor') {
    const a = info(r)
    return `${a.art}<span class="gn outline">${a.name}</span><span class="gr outline" style="color:${a.color}">${a.amount}</span>`
  }
  if (r.kind !== 'gun') return `<div class="dl-art">${info(r).art}</div><b class="outline">${info(r).amount}</b>`
  return `<img alt="" src="${gunThumb({ ...gunSpec(r, i), id: `f-dl${i}` })}"><span class="gn outline">${r.name}</span><span class="gr outline" style="color:${RARITIES[r.r].color}">${RARITIES[r.r].name}</span>`
}
const fmtLeft = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`
}

function render(body) {
  body.innerHTML = ''
  const v = view()
  const wrap = el('div', 'dl-wrap', '', body)
  const head = el('div', 'dl-head outline', '', wrap)
  head.innerHTML = `<span class="next"></span><span class="day">Day ${Math.max(1, v.unlocked)}/${N}</span>`
  const grid = el('div', 'dl-grid', '', wrap)
  DAILY.days.forEach((r, i) => {
    const claimed = v.claimed.includes(i)
    const ready = !claimed && i < v.unlocked
    const t = el('button', `dl-tile k-${r.kind} ${r.kind === 'gun' || r.kind === 'armor' ? 'wide' : ''} ${claimed ? 'claimed' : ready ? 'ready' : 'locked'}`, '', grid)
    const ore = r.kind === 'ore' ? ORES.find((o) => o.id === r.ore) : null
    const bg = ore ? [ore.glow, ore.color] : KIND_BG[r.kind]
    t.style.setProperty('--c1', bg[0])
    t.style.setProperty('--c2', bg[1])
    t.innerHTML = `<span class="dn outline">${ready ? 'Claim' : `Day ${i + 1}`}</span>${tileArt(r, i)}${claimed ? '<span class="ck">✔</span>' : ''}`
    tap(t, () => (ready ? claim(i) : hubSfx.denied()), ready)
  })
  const side = el('div', 'dl-side', '', wrap)
  for (const [days, cost, label] of [[1, DAILY.skip1, 'Skip 1 Day'], [7, DAILY.skip7, 'Skip 7 Days']]) {
    const b = el('button', `dl-skip ${days > 1 ? 'big' : ''}`, `<b class="outline">${label}</b><span class="cal outline">${days > 1 ? '+7' : '31'}</span><span class="pr outline">${cashIcon}${formatNum(cost)}</span>`, side)
    b.disabled = v.unlocked >= N
    tap(b, () => skip(days))
  }
  const next = head.querySelector('.next')
  const tick = () => {
    if (!body.isConnected) return
    const w = view()
    next.textContent = w.mode === 'loading' ? 'Connecting...' : w.mode === 'offline' ? 'Reconnecting...' : w.unlocked >= N ? 'All days unlocked!' : `Next day in ${fmtLeft(w.nextAt - Date.now())}`
    if (w.unlocked !== v.unlocked && w.mode !== 'loading') render(body)
    else setTimeout(tick, 1000)
  }
  tick()
  refresh = () => body.isConnected && render(body)
}

// The Daily button's red dot shows while a day is waiting.
let refreshAsked = 0
function dotLoop() {
  // The server's clock passed midnight: ask it to unlock the new day (at most once a minute).
  const v = view()
  if (v.mode === 'server' && v.unlocked < N && Date.now() >= v.nextAt && Date.now() - refreshAsked > 60000) {
    refreshAsked = Date.now()
    sendServer('dailyRefresh', {})
  }
  const btn = [...document.querySelectorAll('.hud-btn')].find((b) => b.textContent.includes('Daily'))
  const dot = btn?.querySelector('.dot')
  if (dot) dot.style.display = claimable() ? '' : 'none'
  setTimeout(dotLoop, 2000)
}

export function installDaily() {
  registerWindow('daily', { title: 'Daily Rewards', cls: 'win-forge win-daily', render })
  setTimeout(dotLoop, 1500)
}
