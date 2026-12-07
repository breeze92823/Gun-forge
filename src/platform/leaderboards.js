// Boxity leaderboards (the trophy button and the game page). Stored accounts are reported by the
// game server (backend boxity/report.ts); the browser submits only for players the server does not
// report (guests, no database), so they have a rank too. Board ids must match the backend's.
import { net } from '../net.js'
import { onChange, state } from '../state.js'
import { authState } from '../bloxity.js'
import { call } from './safe.js'

export const BOARDS = [
  { id: 'damage', label: 'Damage', format: 'compact' },
  { id: 'stage', label: 'Highest Stage', format: 'number' },
  { id: 'forges', label: 'Guns Forged', format: 'compact' },
  { id: 'rebirths', label: 'Rebirths', format: 'number' },
]
const START = { damage: 0, stage: 1, forges: 0, rebirths: 0 } // a score at the start value is not sent

const sent = {}
let timer = 0
function submit() {
  timer = 0
  if (!authState.ready || (net.persist && !net.guest)) return
  for (const { id } of BOARDS) {
    const v = Math.floor(state[id])
    if (!(v > START[id]) || sent[id] === v) continue
    sent[id] = v
    call((SDK) => SDK.leaderboard.submit(id, v)?.catch?.(() => {}))
  }
}

export function installLeaderboards() {
  call((SDK) => SDK.leaderboard.define(BOARDS))
  // Never per frame: at most once every 20 s after something changed.
  onChange(() => {
    if (!timer) timer = setTimeout(submit, 20_000)
  })
}
