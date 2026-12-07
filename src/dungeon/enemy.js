import { BoxGeometry, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial, Sprite, SpriteMaterial, SRGBColorSpace } from 'three'

// A blocky dungeon enemy: legs, torso, arms and a head with a painted face, each limb on a pivot
// so it can walk (legs swing, zombie arms reach forward), swing at the player (arms chop down),
// flash white when hit and topple over when it dies. A red HP bar floats over its head.
// Built in unit sizes facing +Z, then scaled by SCALE. Materials are per enemy (the hit flash).
export const SCALE = 0.8
export const HEIGHT = 3.25 * SCALE // m, feet to the top of the head
export const RADIUS = 0.8 * SCALE // m, half-width of the hit box
const POP = 0.09 // s of the death swell before the body bursts
const WHITE = new Color(1, 1, 1)

function faceTexture(skin, face) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  g.fillStyle = skin
  g.fillRect(0, 0, 64, 64)
  g.fillStyle = '#14141c'
  if (face === 'zombie') {
    // Heavy-lidded eyes and a wobbly frown.
    g.fillRect(16, 22, 9, 6)
    g.fillRect(39, 22, 9, 6)
    g.lineWidth = 4
    g.strokeStyle = '#14141c'
    g.beginPath()
    g.moveTo(22, 46)
    g.quadraticCurveTo(30, 38, 36, 44)
    g.quadraticCurveTo(40, 48, 44, 42)
    g.stroke()
  } else {
    // Round eyes and a wide open mouth with one tooth.
    g.beginPath()
    g.ellipse(22, 24, 4.5, 6.5, 0, 0, Math.PI * 2)
    g.ellipse(42, 24, 4.5, 6.5, 0, 0, Math.PI * 2)
    g.fill()
    g.beginPath()
    g.ellipse(32, 44, 10, 6, 0, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#ffffff'
    g.fillRect(29, 38, 5, 5)
    g.fillStyle = '#b8202a'
    g.fillRect(34, 46, 3, 9) // a drip
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

function hpTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 48
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return { c, t }
}
function paintHp(bar, hp, max) {
  const { c, t } = bar
  const g = c.getContext('2d')
  g.clearRect(0, 0, 256, 48)
  g.fillStyle = '#1a0a10'
  g.fillRect(0, 0, 256, 48)
  g.fillStyle = '#5a0e18'
  g.fillRect(5, 5, 246, 38)
  g.fillStyle = '#e8202e'
  g.fillRect(5, 5, Math.max(0, 246 * (hp / max)), 38)
  g.font = '700 30px Fredoka, "Arial Black", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = 6
  g.strokeStyle = '#1a0a10'
  const text = `${Math.ceil(hp).toLocaleString('en-US')}/${max.toLocaleString('en-US')} HP`
  g.strokeText(text, 128, 26)
  g.fillStyle = '#ffffff'
  g.fillText(text, 128, 26)
  t.needsUpdate = true
}

// kind: DUNGEON.enemy.kinds entry; opts.boss: a big crowned "King" (opts.scale x the size).
// Returns the enemy object (see dungeon.js for the AI).
export function makeEnemy(kind, maxHp, { boss = false, scale = 1 } = {}) {
  const group = new Group()
  const body = new Group() // tilts on death; the root keeps the position/yaw
  group.add(body)
  const mats = []
  const mat = (color) => {
    const m = new MeshStandardMaterial({ color, roughness: 0.55 })
    m.userData.base = new Color(0, 0, 0)
    mats.push(m)
    return m
  }
  const skin = mat(kind.skin)
  const shirt = mat(kind.shirt)
  const pants = mat(kind.pants)
  const box = (w, h, d, m, parent, x, y, z) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), m)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
  // Legs on hip pivots.
  const legs = [-0.33, 0.33].map((x) => {
    const pivot = new Group()
    pivot.position.set(x, 1.1, 0)
    body.add(pivot)
    box(0.62, 1.1, 0.64, pants, pivot, 0, -0.55, 0)
    return pivot
  })
  box(1.3, 1.2, 0.66, shirt, body, 0, 1.7, 0)
  // Arms on shoulder pivots, reaching forward.
  const arms = [-0.97, 0.97].map((x) => {
    const pivot = new Group()
    pivot.position.set(x, 2.2, 0)
    body.add(pivot)
    box(0.62, 0.45, 0.64, shirt, pivot, 0, -0.18, 0) // sleeve
    box(0.6, 0.8, 0.6, skin, pivot, 0, -0.78, 0)
    return pivot
  })
  // Head: the face is painted on its front (+Z) side.
  const faceMat = new MeshStandardMaterial({ map: faceTexture(kind.skin, kind.face), roughness: 0.55 })
  faceMat.userData.base = new Color(0, 0, 0)
  mats.push(faceMat)
  const head = new Mesh(new BoxGeometry(0.95, 0.95, 0.95), [skin, skin, skin, skin, faceMat, skin])
  head.position.set(0, 2.78, 0)
  head.castShadow = true
  body.add(head)
  if (boss) {
    // A chunky gold crown with red gems, and glowing eyes.
    const gold = mat('#ffc21a')
    gold.emissive.set('#5a3a00')
    gold.userData.base = gold.emissive.clone()
    box(1.05, 0.28, 1.05, gold, body, 0, 3.38, 0)
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4], [0, 0.45], [0, -0.45]]) box(0.2, 0.32, 0.2, gold, body, x, 3.66, z)
    const gem = mat('#ff2a4a')
    gem.emissive.set('#ff2a4a')
    gem.userData.base = gem.emissive.clone()
    box(0.22, 0.22, 0.1, gem, body, 0, 3.4, 0.53)
    // Shoulder pads.
    for (const x of [-0.97, 0.97]) box(0.8, 0.3, 0.8, gold, body, x, 2.45, 0)
  }
  body.scale.setScalar(SCALE * scale)

  const bar = hpTexture()
  const hpSprite = new Sprite(new SpriteMaterial({ map: bar.t, depthWrite: false, fog: false, toneMapped: false }))
  hpSprite.scale.set(2.4 * (boss ? 1.8 : 1), 0.45 * (boss ? 1.5 : 1), 1)
  hpSprite.position.y = HEIGHT * scale + (boss ? 1.6 : 0.7)
  hpSprite.renderOrder = 3
  group.add(hpSprite)
  paintHp(bar, maxHp, maxHp)

  const e = {
    kind,
    group,
    boss,
    scale,
    colors: [kind.skin, kind.shirt, kind.pants],
    squash: 0, // 1 -> 0 after a hit: the body bulges
    hp: maxHp,
    maxHp,
    alive: true,
    dying: 0, // s into the death fall
    phase: Math.random() * 6, // walk cycle
    swing: 0, // 1 -> 0 over an attack
    attackT: 0.6, // s until it may swing
    flash: 0,
    knock: 0,
    setHp(hp) {
      e.hp = Math.max(0, hp)
      paintHp(bar, e.hp, e.maxHp)
    },
    // moving: m/s this frame. Poses the limbs.
    animate(dt, moving) {
      e.phase += dt * (moving > 0.2 ? 7 : 2)
      const stride = moving > 0.2 ? 0.6 : 0.05
      legs[0].rotation.x = Math.sin(e.phase) * stride
      legs[1].rotation.x = -Math.sin(e.phase) * stride
      const reach = -1.45 + Math.sin(e.phase * 0.5) * 0.08
      const chop = e.swing > 0 ? Math.sin((1 - e.swing) * Math.PI) * 1.3 : 0
      arms[0].rotation.x = reach + chop + Math.sin(e.phase) * 0.06
      arms[1].rotation.x = reach + chop - Math.sin(e.phase) * 0.06
      head.rotation.z = Math.sin(e.phase * 0.5) * 0.08
      if (e.flash > 0) {
        e.flash = Math.max(0, e.flash - dt * 6)
        for (const m of mats) m.emissive.copy(m.userData.base).lerp(WHITE, e.flash * 0.9)
      }
      if (e.squash > 0) {
        e.squash = Math.max(0, e.squash - dt * 7)
        const q = Math.sin(e.squash * Math.PI) * 0.12
        body.scale.set(SCALE * scale * (1 + q), SCALE * scale * (1 - q * 0.6), SCALE * scale * (1 + q))
      }
      if (e.knock > 0) {
        e.knock = Math.max(0, e.knock - dt * 5)
        body.rotation.x = -e.knock * 0.25
      }
    },
    // Death: a white-hot swell for a blink, then it bursts (dungeon.js throws the debris);
    // true once it is gone.
    fall(dt) {
      e.dying += dt
      hpSprite.visible = false
      const k = Math.min(1, e.dying / POP)
      const sw = SCALE * scale * (1 + k * 0.28)
      body.scale.set(sw, SCALE * scale * (1 + k * 0.12), sw)
      for (const m of mats) m.emissive.setScalar(0.6 + k * 0.6)
      if (e.dying >= POP) group.visible = false
      return e.dying > POP
    },
    dispose() {
      group.removeFromParent()
      group.traverse((o) => {
        if (o.isMesh) o.geometry.dispose()
      })
      for (const m of mats) {
        m.map?.dispose()
        m.dispose()
      }
      bar.t.dispose()
      hpSprite.material.dispose()
    },
  }
  return e
}
