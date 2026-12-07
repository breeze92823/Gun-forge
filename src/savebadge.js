import { net } from './net.js'

// Progress is saved on the server only, so the player is told whenever it is not reaching it: while
// the save is still loading, and when it can't be saved at all. Hidden while all is well.
const GRACE = 1500 // ms before saying anything: a normal join is quicker

export function installSaveBadge() {
  const badge = document.createElement('div')
  badge.setAttribute('role', 'status')
  badge.style.cssText = [
    'position:fixed',
    'left:50%',
    'bottom:calc(env(safe-area-inset-bottom, 0px) + 4px)',
    'transform:translateX(-50%)',
    'z-index:60',
    'max-width:calc(100vw - 16px)',
    'padding:3px 10px',
    'border-radius:999px',
    'background:rgba(16,20,43,0.85)',
    "font:600 clamp(11px, 3vw, 14px) 'Fredoka', sans-serif",
    'white-space:nowrap',
    'pointer-events:none',
    'display:none',
  ].join(';')
  document.body.appendChild(badge)

  let since = performance.now()
  setInterval(() => {
    const saving = net.connected && !net.dropped && net.hydrated && net.persist
    if (saving) since = performance.now()
    const show = !saving && performance.now() - since > GRACE
    badge.style.display = show ? '' : 'none'
    if (!show) return
    badge.style.color = net.failed ? '#ff9c8f' : '#ffffff'
    badge.textContent = net.failed ? '⚠ Not connected: progress is not saved' : 'Loading your save…'
  }, 500)
}
