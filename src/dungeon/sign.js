import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { fontReady } from '../propkit.js'

// A flat text panel painted on a canvas (stage barrier, the hub's dungeon gate). draw(lines)
// repaints it; each line: { text, size (fraction of the panel height), y (0..1 from the top),
// color, outline, alpha }. Unlit and unfogged, so it reads like the glowing signs it copies.
export function makeSign(width, height, px = 1024) {
  const canvas = document.createElement('canvas')
  canvas.width = px
  canvas.height = Math.round((px * height) / width)
  const ctx = canvas.getContext('2d')
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false }))
  mesh.renderOrder = 2
  let last = ''
  let lines = []
  function paint() {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    for (const l of lines) {
      const size = l.size * canvas.height
      ctx.font = `700 ${size}px Fredoka, "Arial Black", sans-serif`
      ctx.globalAlpha = l.alpha ?? 1
      const y = l.y * canvas.height
      if (l.outline) {
        ctx.lineWidth = size * 0.16
        ctx.strokeStyle = l.outline
        ctx.strokeText(l.text, canvas.width / 2, y)
      }
      ctx.fillStyle = l.color ?? '#ffffff'
      ctx.fillText(l.text, canvas.width / 2, y)
    }
    ctx.globalAlpha = 1
    tex.needsUpdate = true
  }
  fontReady.then(paint)
  return {
    mesh,
    draw(next) {
      const key = JSON.stringify(next)
      if (key === last) return
      last = key
      lines = next
      paint()
    },
  }
}
