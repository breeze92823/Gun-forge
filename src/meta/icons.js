// Inline SVG icons for the meta windows (Backpack, Index, Rebirth, Lucky Wheel, Advent).
// All outlined in the HUD's ink colour so they sit with the rest of the UI.
const INK = '#10142b'

export function potionIcon(color, symbol = 'burst') {
  const sym = {
    damage: `<path d="M24 25l2.2 4.6 5-1-3 4 3.4 3.6-5 .2-.6 5-3-4-4.6 2 1.6-4.8-4.4-2.4 5-1z" fill="#ffd21f" stroke="${INK}" stroke-width="1.4"/>`,
    luck: `<g fill="#3fcf5a" stroke="${INK}" stroke-width="1.4"><circle cx="21" cy="30" r="3.6"/><circle cx="27" cy="30" r="3.6"/><circle cx="21" cy="36" r="3.6"/><circle cx="27" cy="36" r="3.6"/></g>`,
    cash: `<circle cx="24" cy="33" r="6" fill="#ffd21f" stroke="${INK}" stroke-width="2"/><circle cx="24" cy="33" r="3" fill="none" stroke="#c98a10" stroke-width="1.6"/>`,
  }[symbol] ?? ''
  return `<svg viewBox="0 0 48 48"><rect x="18" y="3" width="12" height="7" rx="2" fill="#c98d4b" stroke="${INK}" stroke-width="2.4"/><path d="M19 10h10v6l7 7c3 3 4 6 4 10 0 7-6 12-16 12S8 40 8 33c0-4 1-7 4-10l7-7z" fill="#e8f4ff" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M10.5 30c3-2 8-1 13 0s9 1 14-1c.5 1.3.5 2.5.5 4 0 6-5 10-14 10S10 39 10 33c0-1 0-2 .5-3z" fill="${color}"/>${sym}<path d="M13 24c2-2 3-2 5-2" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none" opacity="0.8"/></svg>`
}

export function eggIcon(color, spots = '#fff') {
  return `<svg viewBox="0 0 48 48"><path d="M24 3c9 0 17 14 17 25s-7 17-17 17S7 39 7 28 15 3 24 3z" fill="${color}" stroke="${INK}" stroke-width="3"/><g fill="${spots}" opacity="0.9"><circle cx="17" cy="20" r="3.4"/><circle cx="29" cy="14" r="2.6"/><circle cx="31" cy="30" r="4"/><circle cx="18" cy="35" r="2.8"/></g><path d="M15 12c2-3 4-4 6-4" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" opacity="0.7"/></svg>`
}

export function auraIcon(colors) {
  const [a, b = '#fff'] = colors
  return `<svg viewBox="0 0 48 48"><path d="M24 2c4 8 13 11 13 23 0 9-6 16-13 16S11 34 11 25c0-6 3-9 5-12 1 4 3 6 5 6-1-7 1-12 3-17z" fill="${a}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M24 18c3 4 6 6 6 11 0 4-3 7-6 7s-6-3-6-7c0-3 2-5 3-6 0 2 1 3 2 3 0-3 0-5 1-8z" fill="${b}"/><circle cx="24" cy="44" r="0"/></svg>`
}

export const ICON = {
  weapon: `<svg viewBox="0 0 48 48"><path d="M4 16h30l3-3h6v9h-6l-2 3H22l-3 13h-9l3-13H4z" fill="#b9c4d6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M22 25l-2 6h6" fill="none" stroke="${INK}" stroke-width="2.4"/><rect x="8" y="18" width="16" height="3" fill="#fff" opacity="0.6"/></svg>`,
  armor: `<svg viewBox="0 0 48 48"><path d="M14 6l10 4 10-4 9 7-4 9-4-2v22H13V20l-4 2-4-9z" fill="#b9c4d6" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M24 10v32" stroke="${INK}" stroke-width="2" opacity="0.5"/></svg>`,
  items: `<svg viewBox="0 0 48 48"><rect x="5" y="12" width="38" height="30" rx="4" fill="#2f8bff" stroke="${INK}" stroke-width="3"/><path d="M5 22h38" stroke="${INK}" stroke-width="3"/><rect x="20" y="7" width="8" height="35" fill="#ffd21f" stroke="${INK}" stroke-width="2.4"/><circle cx="14" cy="30" r="4" fill="#e3262e" stroke="${INK}" stroke-width="2"/><circle cx="34" cy="31" r="4" fill="#3fcf5a" stroke="${INK}" stroke-width="2"/></svg>`,
  eggs: eggIcon('#f4efd8', '#ffb02e'),
  pets: `<svg viewBox="0 0 48 48"><g fill="#8d94b5" stroke="${INK}" stroke-width="2.6"><ellipse cx="24" cy="32" rx="10" ry="9"/><ellipse cx="11" cy="20" rx="4.5" ry="6"/><ellipse cx="19" cy="12" rx="4.5" ry="6"/><ellipse cx="29" cy="12" rx="4.5" ry="6"/><ellipse cx="37" cy="20" rx="4.5" ry="6"/></g></svg>`,
  auras: auraIcon(['#b45bff', '#fff']),
  ores: `<svg viewBox="0 0 40 40"><path d="M7 24 11 11 22 6 33 12 35 25 26 34 12 33Z" fill="#b45bff" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M11 11 22 6 24 16 14 20Z" fill="#fff" opacity="0.4"/></svg>`,
  monsters: `<svg viewBox="0 0 48 48"><path d="M24 4c11 0 18 7 18 17 0 6-3 10-6 12v7H12v-7c-3-2-6-6-6-12C6 11 13 4 24 4z" fill="#f4efd8" stroke="${INK}" stroke-width="3"/><circle cx="17" cy="22" r="5" fill="${INK}"/><circle cx="31" cy="22" r="5" fill="${INK}"/><path d="M22 30l2-4 2 4z" fill="${INK}"/><path d="M18 40v-5M24 40v-5M30 40v-5" stroke="${INK}" stroke-width="2.4"/></svg>`,
  lock: `<svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="12" rx="2.5" fill="#ffd21f" stroke="${INK}" stroke-width="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="${INK}" stroke-width="2.4"/><circle cx="12" cy="15.5" r="1.8" fill="#e3262e"/></svg>`,
  eye: `<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="#fff" stroke="${INK}" stroke-width="2"/><circle cx="12" cy="12" r="3.6" fill="${INK}"/></svg>`,
  eyeOff: `<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="#ccc" stroke="${INK}" stroke-width="2"/><path d="M4 20 20 4" stroke="${INK}" stroke-width="2.6"/></svg>`,
  bag: `<svg viewBox="0 0 48 48"><path d="M14 16c0-6 4-10 10-10s10 4 10 10" fill="none" stroke="${INK}" stroke-width="4"/><path d="M8 18c0-3 2-5 5-5h22c3 0 5 2 5 5v20c0 3-2 5-5 5H13c-3 0-5-2-5-5z" fill="#e8892f" stroke="${INK}" stroke-width="3"/><rect x="15" y="25" width="18" height="11" rx="3" fill="#f0a24f" stroke="${INK}" stroke-width="3"/></svg>`,
  burst: `<svg viewBox="0 0 24 24"><path d="M12 1l2.6 6.3L21 5l-3.2 6L23 14l-6.5.7L17 22l-5-4.5L7 22l.5-7.3L1 14l5.2-3L3 5l6.4 2.3z" fill="#ff4a3a" stroke="${INK}" stroke-width="1.6"/><path d="M12 8l1.4 3 3 .4-2.2 2 .6 3-2.8-1.5-2.8 1.5.6-3-2.2-2 3-.4z" fill="#ffd21f"/></svg>`,
  clover: `<svg viewBox="0 0 24 24"><g fill="#3fcf5a" stroke="${INK}" stroke-width="1.6"><circle cx="8.5" cy="8.5" r="4.5"/><circle cx="15.5" cy="8.5" r="4.5"/><circle cx="8.5" cy="15.5" r="4.5"/><circle cx="15.5" cy="15.5" r="4.5"/></g><circle cx="12" cy="12" r="2.4" fill="#2a9a40"/></svg>`,
  clock: `<svg viewBox="0 0 48 48"><circle cx="24" cy="25" r="19" fill="#fff" stroke="${INK}" stroke-width="4"/><circle cx="24" cy="25" r="14" fill="#5aa8ff"/><path d="M24 14v11l7 5" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`,
  pad: `<svg viewBox="0 0 48 48"><ellipse cx="24" cy="34" rx="20" ry="8" fill="#3fcf4a" stroke="${INK}" stroke-width="3"/><ellipse cx="24" cy="32" rx="14" ry="5" fill="#9cff7a"/><path d="M24 4l4 10 10-2-7 8 6 8-10-3-3 9-3-9-10 3 6-8-7-8 10 2z" fill="#ff4a3a" stroke="${INK}" stroke-width="2"/></svg>`,
  rebirth: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="#ff4f7a" stroke="${INK}" stroke-width="3"/><path d="M14 24a10 10 0 0 1 17-7l3-3v10h-10l4-4a6 6 0 0 0-10 4z" fill="#fff" stroke="${INK}" stroke-width="2"/><path d="M34 24a10 10 0 0 1-17 7l-3 3V24h10l-4 4a6 6 0 0 0 10-4z" fill="#fff" stroke="${INK}" stroke-width="2"/></svg>`,
  spin: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#ffd21f" stroke="${INK}" stroke-width="3"/><g stroke="${INK}" stroke-width="2"><path d="M24 24 24 6A18 18 0 0 1 39 15z" fill="#e3262e"/><path d="M24 24 39 33A18 18 0 0 1 24 42z" fill="#e3262e"/><path d="M24 24 9 33A18 18 0 0 1 9 15z" fill="#e3262e"/></g><circle cx="24" cy="24" r="5" fill="#fff" stroke="${INK}" stroke-width="2"/></svg>`,
  rainbow: `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="#fff" stroke="${INK}" stroke-width="3"/><g><path d="M24 24 24 5A19 19 0 0 1 40 14z" fill="#e3262e"/><path d="M24 24 40 14A19 19 0 0 1 40 34z" fill="#ffd21f"/><path d="M24 24 40 34A19 19 0 0 1 24 43z" fill="#3fcf4a"/><path d="M24 24 24 43A19 19 0 0 1 8 34z" fill="#2f8bff"/><path d="M24 24 8 34A19 19 0 0 1 8 14z" fill="#9a5ee6"/><path d="M24 24 8 14A19 19 0 0 1 24 5z" fill="#ff7ac8"/></g><circle cx="24" cy="24" r="19" fill="none" stroke="${INK}" stroke-width="3"/><path d="M14 13c3-3 6-4 9-4" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`,
  title: `<svg viewBox="0 0 48 48"><path d="M6 14h36v20H6z" fill="#ffd21f" stroke="${INK}" stroke-width="3"/><path d="M6 14 2 24l4 10M42 14l4 10-4 10" fill="#c98a10" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M14 24h20" stroke="${INK}" stroke-width="3"/></svg>`,
}
