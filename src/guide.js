import { BackSide, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape } from 'three'
import { chevronMaterial } from './fx/shaders.js'

// The tutorial's way-finding: a scrolling yellow chevron trail on the ground from the player to
// the target, and a big bobbing yellow marker floating over it. tutorial.js decides the target
// (null = nothing shown); outside the tutorial both stay hidden.
let trail = null
let marker = null

function markerShape() {
  // A shield with a V notch on top: reads as "down here" from any distance.
  const s = new Shape()
  s.moveTo(-1, 1.1)
  s.lineTo(0, 0.35)
  s.lineTo(1, 1.1)
  s.lineTo(1, -0.15)
  s.lineTo(0, -1.15)
  s.lineTo(-1, -0.15)
  s.closePath()
  return s
}

export function installGuide(scene) {
  const g = new PlaneGeometry(2.2, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5)
  trail = new Mesh(g, chevronMaterial('#ffd21f', 1.3))
  trail.renderOrder = 1
  trail.visible = false
  trail.frustumCulled = false
  scene.add(trail)

  const geo = new ExtrudeGeometry(markerShape(), { depth: 0.3, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 })
  geo.center()
  marker = new Group()
  const face = new Mesh(geo, new MeshStandardMaterial({ color: '#ffd21f', emissive: '#ffb000', emissiveIntensity: 0.55, roughness: 0.4 }))
  const rim = new Mesh(geo, new MeshBasicMaterial({ color: '#10142b', side: BackSide }))
  rim.scale.setScalar(1.12)
  marker.add(face, rim)
  marker.visible = false
  scene.add(marker)
}

// from: the player's feet; target: { x, y, z, marker?: true, height?: m } or null.
export function updateGuide(t, from, target) {
  if (!trail) return
  if (!target) {
    trail.visible = false
    marker.visible = false
    return
  }
  const dx = target.x - from.x
  const dz = target.z - from.z
  const len = Math.hypot(dx, dz)
  const show = len > 4
  trail.visible = show
  if (show) {
    const start = 1.6
    trail.position.set(from.x + (dx / len) * start, from.y + 0.22, from.z + (dz / len) * start)
    trail.rotation.y = Math.atan2(-dx, -dz)
    trail.scale.z = len - start
    trail.material.uniforms.uLen.value = (len - start) / 2.2
  }
  marker.visible = target.marker !== false
  if (marker.visible) {
    const h = target.height ?? 4
    marker.position.set(target.x, target.y + h + Math.abs(Math.sin(t * 2.6)) * 0.6, target.z)
    marker.rotation.y = Math.atan2(from.x - target.x, from.z - target.z) // faces the player
    marker.scale.setScalar(Math.min(2.2, 0.9 + len * 0.025))
  }
}
