import * as hubSfx from '../audio/sfx.js'

// Small DOM helpers shared by the shop windows (same press feel as the HUD).
export function el(tag, cls, html = '', parent = null) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html) e.innerHTML = html
  parent?.appendChild(e)
  return e
}

export function tap(node, fn, sound = true) {
  node.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    e.stopPropagation()
    if (node.disabled) return
    node.classList.add('press')
    if (sound) hubSfx.uiClick()
    fn(e)
  })
  const up = () => node.classList.remove('press')
  node.addEventListener('pointerup', up)
  node.addEventListener('pointerleave', up)
  node.addEventListener('pointercancel', up)
}

export const cashIcon = '<svg viewBox="0 0 24 24" class="ci"><rect x="2" y="6" width="20" height="13" rx="2" fill="#3fbf4a" stroke="#10142b" stroke-width="2"/><circle cx="12" cy="12.5" r="3.2" fill="#c8ffb0" stroke="#10142b" stroke-width="1.5"/></svg>'
export const powerIcon = '<svg viewBox="0 0 24 24" class="ci"><path d="M12 1l2.6 6.3L21 5l-3.2 6L23 14l-6.5.7L17 22l-5-4.5L7 22l.5-7.3L1 14l5.2-3L3 5l6.4 2.3z" fill="#ff4a3a" stroke="#10142b" stroke-width="1.6"/><path d="M12 8l1.4 3 3 .4-2.2 2 .6 3-2.8-1.5-2.8 1.5.6-3-2.2-2 3-.4z" fill="#ffd21f"/></svg>'

// Big centred text that pops, holds and fades (Tutorial Complete!, Day claimed, ...).
export function bigBanner(text, cls = '', life = 2.4) {
  const b = el('div', `big-banner outline ${cls}`, '', document.body)
  b.textContent = text
  b.style.setProperty('--life', `${life}s`)
  setTimeout(() => b.remove(), life * 1000 + 100)
  return b
}
