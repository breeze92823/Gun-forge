import { DUNGEON, QUESTS } from '../config.js'
import { addCash, onChange, onTrack, set, state } from '../state.js'
import { formatNum, registerWindow, toast } from '../hud/hud.js'
import * as shopSfx from '../shop/sfx.js'
import { bigBanner, cashIcon, el, tap } from '../shop/ui.js'
import { grant, info } from './rewards.js'

// Quests (tunables QUESTS in config.js): three daily quests picked from QUESTS.pool by the UTC day,
// a bonus once all three are claimed, and a weekly chain claimed one step at a time. Counters per
// kind come from state.track() (dungeon kills, forging, training hits...) and live in state.quests
// (saved with the rest of the progress). Opened from the hub's Quests board and the HUD button.

const DAY = 86_400_000
const dayNo = (now = Date.now()) => Math.floor(now / DAY)
// UTC weeks start on Monday (day 0 of the epoch was a Thursday).
const weekNo = (now = Date.now()) => Math.floor((dayNo(now) + 3) / 7)
const BONUS = 9 // dc entry of the all-done bonus

// A new day or week starts its counters from zero.
function roll() {
  const q = state.quests
  const d = `d${dayNo()}`
  const w = `w${weekNo()}`
  if (q.d === d && q.w === w) return false
  set('quests', {
    d,
    dn: q.d === d ? q.dn : {},
    dc: q.d === d ? q.dc : [],
    w,
    wn: q.w === w ? q.wn : {},
    ws: q.w === w ? q.ws : 0,
  })
  return true
}

// Today's quests: QUESTS.daily distinct entries of the pool, the same for everyone on a day.
export function dailies(day = dayNo()) {
  let seed = (day * 2654435761) >>> 0
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
  const idx = QUESTS.pool.map((_, i) => i)
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  return idx.slice(0, QUESTS.daily).map((i) => QUESTS.pool[i])
}

// Cash rewards scale with one clear of your best stage, so quests keep up with your progress.
export const rewardCash = (k) => Math.max(100 * k, Math.round(k * DUNGEON.cash(Math.max(1, state.stage))))
const text = (q) => q.text.replace('{n}', formatNum(q.n))
const have = (q, weekly = false) => Math.min(q.n, (weekly ? state.quests.wn : state.quests.dn)[q.kind] ?? 0)
const done = (q, weekly) => have(q, weekly) >= q.n

// How many dailies are done / claimable (the HUD badge and the board's "Claim!").
export function questStatus() {
  roll()
  const list = dailies()
  const q = state.quests
  const doneN = list.filter((x) => done(x)).length
  let claim = list.filter((x, i) => done(x) && !q.dc.includes(i)).length
  if (doneN === list.length && q.dc.length >= list.length && !q.dc.includes(BONUS)) claim++
  const w = QUESTS.weekly[q.ws]
  if (w && done(w, true)) claim++
  return { done: doneN, total: list.length, claim }
}

function count(kind, n) {
  roll()
  const q = state.quests
  const before = questStatus().claim
  q.dn[kind] = (q.dn[kind] ?? 0) + n
  q.wn[kind] = (q.wn[kind] ?? 0) + n
  const now = questStatus()
  // Something just became claimable: tell the player once, and save.
  if (now.claim > before) {
    toast('Quest complete! Claim it at the Quests board', 'good', 2.6)
    shopSfx.claim(false)
    set('quests', { ...q })
  }
  badge()
}

// --- HUD badge -------------------------------------------------------------------------------------------
let badgeEl = null
function badge() {
  badgeEl ??= document.querySelector('.hud-tr .cnt')
  if (!badgeEl) return
  const s = questStatus()
  badgeEl.textContent = `${s.done}/${s.total}`
  badgeEl.parentElement?.classList.toggle('quest-ready', s.claim > 0)
}

// --- Window --------------------------------------------------------------------------------------------
function claimDaily(i, body) {
  const q = state.quests
  const list = dailies()
  const quest = list[i]
  if (!quest || !done(quest) || q.dc.includes(i)) return
  const cash = rewardCash(quest.cash)
  addCash(cash)
  set('quests', { ...q, dc: [...q.dc, i] })
  shopSfx.claim(false)
  bigBanner(`+${formatNum(cash)} Cash`, '', 1.6)
  render(body)
}

function claimBonus(body) {
  const q = state.quests
  if (q.dc.includes(BONUS) || q.dc.length < QUESTS.daily) return
  const t = grant(QUESTS.dailyBonus, 'quests')
  set('quests', { ...q, dc: [...q.dc, BONUS] })
  shopSfx.claim(true)
  bigBanner(`Daily Bonus! ${t}`, 'gold', 2)
  render(body)
}

function claimWeekly(body) {
  const q = state.quests
  const w = QUESTS.weekly[q.ws]
  if (!w || !done(w, true)) return
  const cash = rewardCash(w.cash)
  addCash(cash)
  const t = w.item ? grant(w.item, 'quests') : ''
  set('quests', { ...q, ws: q.ws + 1 })
  shopSfx.claim(true)
  shopSfx.fanfare()
  bigBanner(`Weekly step ${q.ws + 1}! +${formatNum(cash)} Cash${t ? ` + ${t}` : ''}`, 'gold', 2.4)
  render(body)
}

const left = (ms) => {
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m}m`
}

function card(parent, { title, sub, cur, need, reward, state: st, onClaim }) {
  const c = el('div', `qs-card ${st}`, '', parent)
  const pct = Math.min(100, (cur / need) * 100)
  c.innerHTML = `<div class="qs-tx"><b class="outline">${title}</b>${sub ? `<small class="outline">${sub}</small>` : ''}
    <div class="qs-bar"><i style="width:${pct}%"></i><span class="outline">${formatNum(cur)} / ${formatNum(need)}</span></div></div>
    <div class="qs-rw outline">${reward}</div>`
  const b = el('button', `fbtn outline ${st === 'ready' ? 'green' : 'locked'}`, st === 'claimed' ? 'Claimed ✔' : st === 'ready' ? 'Claim!' : 'In progress', c)
  b.disabled = st !== 'ready'
  if (st === 'ready') tap(b, onClaim)
}

function render(body) {
  roll()
  body.innerHTML = ''
  const q = state.quests
  const now = Date.now()
  const list = dailies()
  el('div', 'qs-head outline', `<span>Daily Quests</span><small>New quests in ${left((dayNo(now) + 1) * DAY - now)}</small>`, body)
  list.forEach((quest, i) => {
    const claimed = q.dc.includes(i)
    card(body, {
      title: text(quest),
      cur: have(quest),
      need: quest.n,
      reward: `${cashIcon}${formatNum(rewardCash(quest.cash))}`,
      state: claimed ? 'claimed' : done(quest) ? 'ready' : 'todo',
      onClaim: () => claimDaily(i, body),
    })
  })
  const all = list.every((_, i) => q.dc.includes(i))
  const bonus = info(QUESTS.dailyBonus)
  card(body, {
    title: 'Claim all 3 daily quests',
    sub: 'Daily bonus',
    cur: list.filter((_, i) => q.dc.includes(i)).length,
    need: list.length,
    reward: `<span class="qs-art">${bonus.art}</span>${bonus.amount}`,
    state: q.dc.includes(BONUS) ? 'claimed' : all ? 'ready' : 'todo',
    onClaim: () => claimBonus(body),
  })

  el('div', 'qs-head outline', `<span>Weekly Chain</span><small>Resets in ${left((weekNo(now) + 1) * 7 * DAY - 3 * DAY - now)}</small>`, body)
  const w = QUESTS.weekly[q.ws]
  if (!w) {
    el('div', 'note', 'You finished this week\'s chain! A new one starts on Monday.', body)
    return
  }
  const it = w.item ? info(w.item) : null
  card(body, {
    title: text(w),
    sub: `Step ${q.ws + 1} of ${QUESTS.weekly.length} · counts everything since Monday`,
    cur: have(w, true),
    need: w.n,
    reward: `${cashIcon}${formatNum(rewardCash(w.cash))}${it ? ` + <span class="qs-art">${it.art}</span>${it.amount}` : ''}`,
    state: done(w, true) ? 'ready' : 'todo',
    onClaim: () => claimWeekly(body),
  })
}

export function installQuests() {
  registerWindow('quests', { title: 'Quests', cls: 'win-forge win-meta win-quests', render })
  onTrack(count)
  onChange(() => badge())
  // A day can roll over while the game stays open.
  setInterval(() => {
    if (roll()) badge()
  }, 60_000)
}
