import { BOOSTS } from '../config.js'
import { boostCost, boostLevel, buyBoost, state, onChange } from '../state.js'
import { formatNum, registerWindow, toast } from '../hud/hud.js'
import * as hubSfx from '../audio/sfx.js'
import * as sfx from './sfx.js'
import { cashIcon, el, tap } from './ui.js'

// The Upgrade stall's window: permanent boosts bought with Cash (BOOSTS in config). Each row shows
// the boost's icon, what it does, "+now >>> +next", its level and the price; buying pops the row,
// plays a rising level chime and flashes "Ore Bag -> level 3" in the header.

const ICON = {
  bag: '<svg viewBox="0 0 48 48"><path d="M14 16c0-6 4-10 10-10s10 4 10 10" fill="none" stroke="#10142b" stroke-width="4"/><path d="M8 18c0-3 2-5 5-5h22c3 0 5 2 5 5v20c0 3-2 5-5 5H13c-3 0-5-2-5-5z" fill="#c9752e" stroke="#10142b" stroke-width="3"/><rect x="15" y="25" width="18" height="11" rx="3" fill="#e8963f" stroke="#10142b" stroke-width="3"/><path d="M15 29h18" stroke="#10142b" stroke-width="2.5"/></svg>',
  luck: '<svg viewBox="0 0 48 48"><g fill="#3fcf5a" stroke="#10142b" stroke-width="3"><circle cx="17" cy="17" r="9"/><circle cx="31" cy="17" r="9"/><circle cx="17" cy="31" r="9"/><circle cx="31" cy="31" r="9"/></g><circle cx="24" cy="24" r="5" fill="#2a9a40" stroke="#10142b" stroke-width="2.5"/><path d="M26 30c3 6 6 9 10 11" stroke="#10142b" stroke-width="3" fill="none"/></svg>',
  train: '<svg viewBox="0 0 48 48"><path d="M24 3l5 11 12-3-6 11 10 7-12 3 2 12-11-7-9 9-1-12-12-2 9-8-6-11 12 4z" fill="#ff4a3a" stroke="#10142b" stroke-width="3" stroke-linejoin="round"/><path d="M24 15l3 6 6 1-4 5 1 6-6-3-6 3 1-6-4-5 6-1z" fill="#ffd21f"/></svg>',
  speed: '<svg viewBox="0 0 48 48"><path d="M6 32c6 0 10-2 14-8l5-8c2-3 6-3 8 0l3 5c1 2 3 3 5 3h1c2 0 3 2 3 4v3c0 2-2 4-4 4H8c-2 0-3-1-3-2z" fill="#3f7bff" stroke="#10142b" stroke-width="3" stroke-linejoin="round"/><path d="M5 35h39" stroke="#10142b" stroke-width="3"/><path d="M2 20h10M4 26h8" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/></svg>',
}

const val = (b, lv) => `+${formatNum(lv * b.per)}${b.unit}`

let refresh = null // the open window's refill
export function installUpgrades() {
  registerWindow('upgrade', { title: 'Upgrade', cls: 'win-forge win-up', render })
  // Cash can change while the window is open (dungeon, daily): keep the prices' colours honest.
  onChange(() => refresh?.())
}

let banner = null
function render(body) {
  body.innerHTML = ''
  const head = el('div', 'up-head', '', body)
  banner = el('div', 'up-banner outline', '', head)
  const cash = el('div', 'up-cash outline', `${cashIcon}<span>${formatNum(state.cash)}</span>`, head)
  const rows = []
  for (const b of BOOSTS) {
    const row = el('div', 'up-row', '', body)
    row.dataset.boost = b.id
    el('div', 'up-ico', ICON[b.id] ?? '', row).style.setProperty('--bc', b.color)
    const tx = el('div', 'up-tx', '', row)
    const right = el('div', 'up-right', '', row)
    const lv = el('div', 'up-lv outline', '', right)
    const buy = el('button', 'up-buy outline', '', right)
    tap(buy, () => {
      const before = boostLevel(b.id)
      if (before >= b.max) return
      if (!buyBoost(b.id)) {
        hubSfx.denied()
        toast(`Need ${formatNum(boostCost(b.id) - state.cash)} more Cash`, 'bad')
        buy.classList.remove('shake')
        void buy.offsetWidth
        buy.classList.add('shake')
        return
      }
      sfx.upgrade(before + 1, b.max)
      banner.textContent = `${b.name} -> level ${before + 1}`
      banner.classList.remove('pop')
      void banner.offsetWidth
      banner.classList.add('pop')
      row.classList.remove('bought')
      void row.offsetWidth
      row.classList.add('bought')
      fill()
    })
    rows.push({ b, tx, lv, buy })
  }
  function fill() {
    cash.querySelector('span').textContent = formatNum(state.cash)
    for (const { b, tx, lv, buy } of rows) {
      const l = boostLevel(b.id)
      const max = l >= b.max
      tx.innerHTML = `<b class="outline">${b.name}</b><small>${b.desc}</small><div class="up-val outline">${val(b, l)}${max ? '' : ` <i>&gt;&gt;&gt;</i> <em>${val(b, l + 1)}</em>`}</div>`
      lv.textContent = `Lv ${l} / ${b.max}`
      const cost = boostCost(b.id)
      buy.innerHTML = max ? 'MAX' : `${cashIcon}<span>${formatNum(cost)}</span>`
      buy.classList.toggle('poor', !max && state.cash < cost)
      buy.classList.toggle('max', max)
      buy.disabled = max
    }
  }
  fill()
  refresh = () => (body.isConnected ? fill() : (refresh = null))
}
