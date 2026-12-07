// The death screen (required by Boxity): the game's own panel in the centre, Boxity's ads and
// countdown around it. Respawn works only once deathScreen.respawn() says so; there is no timer of
// our own. Outside Boxity the countdown is 0 at once.
import './platform.css'
import { canReward, watchAd } from './ads.js'
import { call } from './safe.js'

// Returns { press(), close() }. onRespawn: back to the lobby; onRevive: stand up again here.
// headline / left (0..1 of the enemies' HP still standing) / tip: the near-miss panel.
export function openDeathScreen({ onRespawn, onRevive, headline = '', left = null, tip = 'Upgrade your damage and try again.' }) {
  document.exitPointerLock?.()
  const root = document.createElement('div')
  root.className = 'pf-death'
  root.innerHTML =
    '<div class="pf-card"><h2>KNOCKED OUT</h2><p class="pf-near" hidden></p><div class="pf-left" hidden><i></i></div><p class="pf-tip"></p>' +
    '<button class="pf-respawn" disabled>...</button><button class="pf-revive" hidden>📺 Watch Ad: Revive Here</button></div>'
  const near = root.querySelector('.pf-near')
  near.textContent = headline
  near.hidden = !headline
  if (left != null) {
    const bar = root.querySelector('.pf-left')
    bar.hidden = false
    bar.firstChild.style.width = `${Math.max(2, Math.min(100, left * 100))}%`
  }
  root.querySelector('.pf-tip').textContent = tip
  document.body.appendChild(root)
  const respawnB = root.querySelector('.pf-respawn')
  const reviveB = root.querySelector('.pf-revive')

  const handle = call((SDK) => SDK.deathScreen.show(), null)
  let open = true
  const label = (n) => {
    respawnB.disabled = n > 0
    respawnB.textContent = n > 0 ? String(n) : 'RESPAWN'
  }
  if (handle) handle.onCountdown(label)
  else label(0)

  function close() {
    if (!open) return
    open = false
    root.remove()
    call((SDK) => SDK.deathScreen.hide())
  }
  function press() {
    if (!open || respawnB.disabled) return
    if (handle && !handle.respawn()) return
    open = false
    root.remove()
    onRespawn()
  }

  respawnB.addEventListener('click', press)
  reviveB.hidden = !canReward()
  reviveB.addEventListener('click', async () => {
    reviveB.disabled = true
    const earned = await watchAd('revive', 'revive')
    if (!open) return
    if (!earned) {
      reviveB.disabled = false
      reviveB.textContent = 'No ad right now, try again'
      return
    }
    close()
    onRevive()
  })

  return { press, close }
}
