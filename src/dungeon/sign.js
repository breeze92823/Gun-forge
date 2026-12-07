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
      if (l.bar != null || l.ring != null) {
        shape(l)
        continue
      }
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
  // A progress bar { bar: 0..1, y, w (fraction of the width), h (fraction of the height), color }
  // or a ring { ring: 0..1, y, r (fraction of the height), color }, on a dark track.
  function shape(l) {
    const H = canvas.height
    const k = Math.max(0, Math.min(1, l.bar ?? l.ring))
    ctx.globalAlpha = l.alpha ?? 1
    if (l.bar != null) {
      const w = l.w * canvas.width
      const h = l.h * H
      const x = (canvas.width - w) / 2
      const y = l.y * H - h / 2
      ctx.fillStyle = 'rgba(10,12,30,0.75)'
      ctx.beginPath()
      ctx.roundRect(x - 6, y - 6, w + 12, h + 12, h / 2 + 6)
      ctx.fill()
      if (k > 0) {
        ctx.fillStyle = l.color ?? '#7dff5a'
        ctx.beginPath()
        ctx.roundRect(x, y, Math.max(h, w * k), h, h / 2)
        ctx.fill()
      }
    } else {
      const r = l.r * H
      const cx = canvas.width / 2
      const cy = l.y * H
      ctx.lineWidth = r * 0.28
      ctx.strokeStyle = 'rgba(10,12,30,0.75)'
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.stroke()
      if (k > 0) {
        ctx.strokeStyle = l.color ?? '#c77dff'
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k)
        ctx.stroke()
        ctx.lineCap = 'butt'
      }
    }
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
