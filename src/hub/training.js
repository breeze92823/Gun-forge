import { CircleGeometry, Mesh, PlaneGeometry } from 'three'
import { HUB } from '../config.js'
import { label, solidBox } from '../propkit.js'
import { block, brick, cyl } from './bricks.js'
import { ringMaterial } from '../fx/shaders.js'
import { buildCreature } from './creatures.js'
import { addSpot } from './interact.js'
import { state, unlockLane } from '../state.js'
import { formatNum, toast } from '../hud/hud.js'
import * as sfx from '../audio/sfx.js'
import { burst } from '../fx/particles.js'
import { TERRACE } from './ground.js'

// Training lanes north of the forge: a row at ground level and a row up on the
// terrace. Each lane is a coloured brick floor between navy fences with snowy caps,
// a creature dummy on a round stone pad at the far end, and a "Nx Power" sign
// with the Cash price while it is locked (a red-striped barrier closes it).
// shooting.js asks `lanes` for the target the player is facing.
export const lanes = []

function powerSign(l) {
  const locked = !state.lanes[l.index]
  return label(locked ? `${formatNum(l.cost)} Cash\n${l.power}x Power` : `${l.power}x Power`, locked ? 2.6 : 1.5, {
    colors: locked ? ['#9cff3a', '#ffffff'] : ['#ffffff'],
    color: '#ffffff',
    outline: '#10142b',
  })
}

export function buildTraining(scene, root) {
  const rows = HUB.lanes
  const list = rows.list.map((d, index) => ({ ...d, index }))
  for (const rowName of ['lower', 'upper']) {
    const R = rows[rowName]
    const inRow = list.filter((l) => l.row === rowName)
    const total = inRow.length * R.width + (inRow.length - 1) * R.gap
    const y = rowName === 'upper' ? TERRACE.height : 0
    inRow.forEach((l, i) => {
      const cx = -total / 2 + R.width / 2 + i * (R.width + R.gap)
      const front = R.z + R.depth / 2
      const back = R.z - R.depth / 2
      const lane = { ...l, x: cx, y, z0: back, z1: front, w: R.width, dummyZ: back + 3 }
      lanes.push(lane)

      // Floor with a white start line and a darker end.
      block(root, R.width, 0.16, R.depth, cx, y, R.z, l.floor, { shadow: false })
      block(root, R.width, 0.2, 0.8, cx, y, front - 0.4, '#ffffff', { shadow: false })
      block(root, R.width - 1, 0.2, 4.5, cx, y, back + 2.6, shade(l.floor), { shadow: false })
      // Fences.
      for (const s of [-1, 1]) {
        const fx = cx + s * (R.width / 2 - 0.2)
        for (let z = back + 0.4; z <= front - 0.2; z += 2.4) {
          block(root, 0.45, 1.5, 0.45, fx, y, z, '#2b3558')
          block(root, 0.55, 0.2, 0.55, fx, y + 1.5, z, '#f4f8ff')
        }
        block(root, 0.25, 0.25, R.depth - 0.4, fx, y + 1.0, R.z, '#3b4a78')
        block(root, 0.25, 0.25, R.depth - 0.4, fx, y + 0.45, R.z, '#3b4a78')
        solidBox(0.25, 0.9, R.depth / 2, fx, y + 0.9, R.z)
      }
      solidBox(R.width / 2, 0.7, 0.3, cx, y + 0.7, back + 0.25)
      // Back wall of the lane.
      block(root, R.width - 0.2, 1.2, 0.5, cx, y, back + 0.25, '#2b3558')
      block(root, R.width - 0.1, 0.22, 0.6, cx, y + 1.2, back + 0.25, '#f4f8ff')
      // Pad under the dummy.
      cyl(root, 2.3, 0.22, cx, y + 0.14, lane.dummyZ, '#5a6178', 24)
      cyl(root, 2.0, 0.08, cx, y + 0.36, lane.dummyZ, shade(l.floor, 1.25), 24)

      lane.creature = buildCreature(l.kind, scene, cx, y + 0.44, lane.dummyZ)
      lane.creature.group.rotation.y = 0 // faces +z, toward the player
      lane.flash = 0
      lane.wobble = 0
      for (const m of lane.creature.mats) m.userData.baseEmissive = m.emissive.clone()

      // Signs.
      lane.sign = powerSign(lane)
      lane.sign.position.set(cx, y + 7.2, lane.dummyZ)
      scene.add(lane.sign)
      const name = label(l.name, 0.75, { color: '#ffe680', outline: '#10142b' })
      name.position.set(cx, y + 5.9, lane.dummyZ)
      scene.add(name)
      // Lock barrier + unlock ring at the entrance.
      lane.barrier = new Mesh(new PlaneGeometry(R.width - 0.8, 1.6), brick('#ff3b4a', { smooth: true, emissive: '#ff1030', emissiveIntensity: 0.6, opacity: 0.55 }))
      lane.barrier.position.set(cx, y + 0.95, front - 0.2)
      lane.barrier.visible = !state.lanes[l.index]
      scene.add(lane.barrier)
      const ring = new Mesh(new CircleGeometry(1.2, 28), ringMaterial('#9cff3a', 1.4, 0.9))
      ring.rotation.x = -Math.PI / 2
      ring.position.set(cx, y + 0.3, front + 1.6)
      ring.visible = !state.lanes[l.index]
      scene.add(ring)
      lane.ring = ring
      addSpot({
        x: cx, y, z: front + 1.6, radius: 2.6, height: 2.6,
        enabled: () => !state.lanes[l.index],
        text: () => `Unlock: ${formatNum(l.cost)} Cash`,
        action: () => {
          if (unlockLane(l.index)) {
            sfx.purchase()
            sfx.levelUp()
            toast(`${l.name} lane unlocked! ${l.power}x Power`, 'good')
            lane.barrier.visible = false
            lane.ring.visible = false
            scene.remove(lane.sign)
            lane.sign = powerSign(lane)
            lane.sign.position.set(cx, y + 7.2, lane.dummyZ)
            scene.add(lane.sign)
            burst(cx, y + 1.5, front, { count: 60, speed: 8, up: 4, spread: 1, life: 1.2, gravity: 12, size: 0.35, color: ['#9cff3a', '#ffd21f', '#ffffff', '#5aa8ff'], intensity: 2.5 })
          } else {
            sfx.denied()
            toast(`Need ${formatNum(l.cost - state.cash)} more Cash`, 'bad')
          }
        },
      })
    })
  }
  return (dt, t) => {
    for (const lane of lanes) {
      const c = lane.creature
      c.idle(t)
      // Hit reaction: a squash-and-stretch wobble and a white flash.
      if (lane.wobble > 0) {
        lane.wobble = Math.max(0, lane.wobble - dt * 4)
        const k = Math.sin((1 - lane.wobble) * 20) * lane.wobble
        c.group.scale.set(1 + k * 0.12, 1 - k * 0.15, 1 + k * 0.12)
        c.group.rotation.x = -lane.wobble * 0.12
      }
      if (lane.flash > 0) {
        lane.flash = Math.max(0, lane.flash - dt * 6)
        for (const m of c.mats) {
          m.emissive.copy(m.userData.baseEmissive).addScalar(lane.flash)
        }
      }
    }
  }
}

export function hitLane(lane) {
  lane.wobble = 1
  lane.flash = 0.9
}

// A darker (k < 1) or lighter (k > 1) version of a hex colour.
function shade(hex, k = 0.8) {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v) => Math.max(0, Math.min(255, Math.round(v * k)))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('')}`
}
