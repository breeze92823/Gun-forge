// The game's own Log in, Friends, Invite and Avatar buttons. Boxity draws all four in its toolbar
// and its publishing rules forbid a second set, so they show only where it does not (the game on its
// own address). PLATFORM_BUTTONS.insideBloxity forces them inside too.
import './platform.css'
import { authState, getEquippedAvatar, getProportions, isEmbedded, onAvatarChanged, sdk, subscribeAuth } from '../bloxity.js'
import { PLATFORM_BUTTONS, PROPORTIONS } from '../config.js'
import { openWindow, registerWindow, toast } from '../hud/hud.js'
import { net } from '../net.js'
import { call } from './safe.js'

function el(tag, cls, text = '', parent = null) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  parent?.appendChild(e)
  return e
}
// 'click', not pointerdown: browsers only allow the login popup and sharing from a click.
function button(cls, text, parent, fn) {
  const b = el('button', cls, text, parent)
  b.type = 'button'
  b.addEventListener('pointerdown', (e) => e.stopPropagation())
  b.addEventListener('click', (e) => {
    e.stopPropagation()
    fn(b)
  })
  return b
}

const logIn = () => call((SDK) => SDK.auth.showAuthPopup()?.catch?.(() => {}))
const logOut = () => call((SDK) => SDK.auth.logout())
const nameOf = (u) => u?.displayName || u?.username || 'Player'

// --- Invite ------------------------------------------------------------------------------------
async function invite() {
  const link = call((SDK) => SDK.social.getInviteFriendsLink(), '')
  if (!link) return toast('Invites are not available right now', 'bad')
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'Gun Forge', url: link })
    await navigator.clipboard.writeText(link)
    toast('Invite link copied!', 'good')
  } catch (err) {
    if (err?.name !== 'AbortError') window.prompt('Copy your invite link', link)
  }
}

// --- Friends window ----------------------------------------------------------------------------
const STATUS = { online: 'Online', 'in-game': 'In game', away: 'Away', offline: 'Offline' }

function person(parent, user, sub, action, fn) {
  const row = el('div', 'row', '', parent)
  const pic = el('div', 'ico', '', row)
  if (/^https:\/\//.test(user.pfp ?? '')) {
    const img = el('img', 'pf-pfp', '', pic)
    img.alt = ''
    img.src = user.pfp
  }
  const info = el('div', '', '', row)
  el('b', 'outline', nameOf(user), info)
  el('small', '', sub, info)
  button('buy', action, row, fn)
}

async function renderFriends(body) {
  body.innerHTML = ''
  button('buy pf-wide', 'Copy invite link', body, invite)
  if (!authState.user) {
    el('div', 'note', 'Log in to see your friends and invite them.', body)
    button('buy pf-wide', 'Log in', body, logIn)
    return
  }
  // Players in this server room who can be added.
  const here = []
  net.room?.state?.players?.forEach((p, sid) => {
    if (sid !== net.room.sessionId && p.uid) here.push({ _id: p.uid, username: p.username })
  })
  const list = el('div', '', '', body)
  el('div', 'note', 'Loading friends...', list)
  let friends = []
  try {
    friends = (await call((SDK) => SDK.social.getFriends(), [])) ?? []
  } catch {
    // Shown as an empty list.
  }
  if (!list.isConnected) return
  list.innerHTML = ''
  if (!friends.length) el('div', 'note', 'No friends yet. Add a player below or share your link.', list)
  for (const f of friends) {
    person(list, f, STATUS[f.presence?.status] ?? 'Offline', 'Invite', async (b) => {
      b.disabled = true
      const ok = await call((SDK) => SDK.social.inviteFriend(f._id)?.catch?.(() => false), false)
      b.textContent = ok ? 'Invited' : 'Failed'
    })
  }
  const strangers = here.filter((p) => !friends.some((f) => f._id === p._id))
  if (strangers.length) el('div', 'note', 'Players here', body)
  for (const p of strangers) {
    person(body, p, 'In this server', 'Add friend', async (b) => {
      b.disabled = true
      const r = await call((SDK) => SDK.social.sendFriendRequest(p._id)?.catch?.(() => null), null)
      b.textContent = r?.success ? (r.status === 'accepted' ? 'Friends!' : 'Sent') : 'Failed'
    })
  }
}

// --- Avatar window ------------------------------------------------------------------------------
// Boxity's ready-made customizer sells items for Gems, so the game has its own: only items that are
// free or already owned, never a price. Boxity stores the look and tells everyone (onAvatarChanged).
const TABS = [
  { id: 'skin', label: 'Skin', query: { type: 'skin' }, field: 'skinId' },
  { id: 'hat', label: 'Hat', query: { type: 'hat' }, field: 'hatId' },
  { id: 'hair', label: 'Hair', query: { type: 'hair' }, field: 'hairId' },
  { id: 'mask', label: 'Mask', query: { type: 'mask' }, field: 'maskId' },
  { id: 'back', label: 'Back', query: { type: 'back' }, field: 'backId' },
  { id: 'head', label: 'Head', query: { type: 'part', partSlot: 'head' }, field: 'headId' },
  { id: 'torso', label: 'Torso', query: { type: 'part', partSlot: 'torso' }, field: 'torsoId' },
  { id: 'arms', label: 'Arms', query: { type: 'part', partSlot: 'arms' }, field: 'armLId' },
  { id: 'legs', label: 'Legs', query: { type: 'part', partSlot: 'legs' }, field: 'legLId' },
  ...[
    ['face', 'Face'],
    ['shirt', 'Shirt'],
    ['pants', 'Pants'],
    ['neck', 'Neck'],
    ['chest', 'Chest'],
    ['waist', 'Waist'],
    ['hand', 'Hands'],
    ['shoes', 'Shoes'],
  ].map(([id, label]) => ({ id, label, query: { type: id }, field: `${id}Id` })),
  { id: 'body', label: 'Body' },
]
const PAGE = 60
let tab = 'hat'

// The SDK only knows what the player owns once its customizer has loaded the catalogue: open and
// close it in the same tick (nothing is drawn), then wait for the equip to be accepted.
let primed = false
async function equip(id) {
  if (!primed) {
    primed = true
    call((SDK) => {
      SDK.avatar.showCustomizer()
      SDK.avatar.hideCustomizer()
    })
  }
  for (let i = 0; i < 30; i++) {
    if (await call((SDK) => SDK.avatar.toggleItem(id), false)) return true
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

function renderBody(grid) {
  const current = getProportions() ?? {}
  for (const [key, spec] of Object.entries(PROPORTIONS)) {
    const row = el('label', 'opt', '', grid)
    el('span', '', key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), row)
    const input = el('input', '', '', row)
    Object.assign(input, { type: 'range', min: spec.min, max: spec.max, step: 0.01, value: current[key] ?? spec.def })
    input.addEventListener('change', () => call((SDK) => SDK.avatar.setProportions({ [key]: Number(input.value) })?.catch?.(() => {})))
  }
  button('buy pf-wide', 'Reset body', grid, () => {
    call((SDK) => SDK.avatar.resetProportions()?.catch?.(() => {}))
    grid.querySelectorAll('input').forEach((i, n) => (i.value = Object.values(PROPORTIONS)[n].def))
  })
}

function renderAvatar(body) {
  body.innerHTML = ''
  const bar = el('div', 'pf-tabs', '', body)
  for (const t of TABS) {
    button(`buy ${t.id === tab ? 'on' : ''}`, t.label, bar, () => {
      tab = t.id
      renderAvatar(body)
    })
  }
  const t = TABS.find((x) => x.id === tab)
  const grid = el('div', t.query ? 'pf-items' : '', '', body)
  if (!t.query) return renderBody(grid)

  const wearing = () => String(getEquippedAvatar()?.[t.field] ?? '')
  const mark = () => grid.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.id === wearing()))
  let offset = 0
  const shown = new Set()
  // What the player already bought on Boxity can sit anywhere in the catalogue: list it first.
  async function owned() {
    let inv = null
    try {
      inv = authState.user ? await call((SDK) => SDK.avatar.getInventory(), null) : null
    } catch {
      // The free items still show.
    }
    return (inv?.items ?? []).filter((i) => i.type === t.query.type && (!t.query.partSlot || i.partSlot === t.query.partSlot))
  }
  const more = button('buy pf-wide', 'Loading...', body, load)

  async function load() {
    more.disabled = true
    let page = null
    const mine = offset === 0 ? await owned() : []
    try {
      page = await call((SDK) => SDK.avatar.getShopItems({ ...t.query, offset, limit: PAGE }), null)
    } catch {
      // Reported below.
    }
    if (!grid.isConnected) return
    const items = page?.items ?? []
    offset += items.length
    for (const item of [...mine, ...items.filter((i) => i.owned || !i.price)]) {
      if (shown.has(item.id)) continue
      shown.add(item.id)
      const b = button('pf-item', '', grid, async () => {
        b.disabled = true
        if (!(await equip(item.id))) toast('That item could not be worn right now', 'bad')
        b.disabled = false
        setTimeout(mark, 100)
      })
      b.dataset.id = item.id
      b.title = item.name
      const img = el('img', '', '', b)
      img.alt = item.name
      img.loading = 'lazy'
      if (/^https:\/\//.test(item.iconUrl ?? '')) img.src = item.iconUrl
    }
    mark()
    // The catalogue lists free items first: a page with none ends the list.
    const done = !page?.hasMore || !items.some((i) => i.owned || !i.price)
    more.disabled = false
    more.textContent = 'More'
    more.hidden = done
    if (!grid.childElementCount) el('div', 'note', 'Nothing here yet.', grid)
  }
  load()
}

// --- The buttons --------------------------------------------------------------------------------
export function installSocialUi() {
  if (!sdk() || (isEmbedded() && !PLATFORM_BUTTONS.insideBloxity)) return
  const hud = document.querySelector('.hud')
  if (!hud) return
  registerWindow('friends', { title: 'Friends', render: renderFriends })
  registerWindow('avatar', { title: 'Avatar', render: renderAvatar })
  const column = el('div', 'pf-social', '', hud)
  const account = button('pf-btn', 'Log in', column, () => (authState.user ? logOut() : logIn()))
  button('pf-btn', 'Friends', column, () => openWindow('friends'))
  button('pf-btn', 'Invite', column, invite)
  button('pf-btn', 'Avatar', column, () => openWindow('avatar'))
  subscribeAuth(() => (account.textContent = authState.user ? 'Log out' : 'Log in'))
  onAvatarChanged(() => {
    const worn = getEquippedAvatar() ?? {}
    document.querySelectorAll('.pf-items button').forEach((b) => b.classList.toggle('on', Object.values(worn).includes(b.dataset.id)))
  })
}
