import { CanvasTexture } from 'three'
import { size } from './optics'

// Each carving is drawn in board coordinates. The three channels store the
// stone lip, the floor of the cut and the falloff of the light around it.
export function cryptSeal() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const pen = canvas.getContext('2d', { alpha: false })!
  pen.translate(canvas.width / 2, canvas.height / 2)
  pen.scale(canvas.width / size, canvas.height / size)

  const star = new Path2D()
  const rings = new Path2D()
  const runes = new Path2D()
  const corners = new Path2D()
  const radius = 3
  const circle = Math.PI * 2
  star.moveTo(0, -radius)
  for (let i = 1; i < 5; i++) {
    const angle = i * circle * 2 / 5
    star.lineTo(radius * Math.sin(angle), -radius * Math.cos(angle))
  }
  star.closePath()
  for (const r of [radius, 3.55]) {
    rings.moveTo(r, 0)
    rings.arc(0, 0, r, 0, circle)
  }

  const glyphs = [
    'M0 -6V6M-4 -4L0 0L4 -4M-3 5H3',
    'M-4 -5H4L-4 5H4ZM0 -7V-5M0 5V7',
    'M-3 6V-6L4 -2L-3 2M0 0L4 6',
    'M0 -6L4 0L0 6L-4 0ZM-6 0H6',
    'M-4 -6V6M4 -6V6M-4 3L4 -3',
    'M-4 -5L4 5M4 -5L-4 5M0 0V-7',
    'M-4 -6L3 -2L-3 2L4 6M-5 0H5',
    'M0 6V-6M-4 -2L0 -6L4 -2M-4 3L0 0L4 3',
    'M-4 5L0 -6L4 5M-5 2H5M0 2V7',
  ].map((d) => new Path2D(d))
  for (let i = 0; i < 48; i++) {
    const placement = new DOMMatrix().rotate((i + 0.5) * 360 / 48).translate(0, -3.275).scale(0.021)
    runes.addPath(glyphs[(i * 5 + Math.floor(i / 7)) % glyphs.length], placement)
  }

  const arch = new Path2D('M-12 16V0Q-12 -8 0 -16Q12 -8 12 0V16M-8 12V0Q-8 -5 0 -11Q8 -5 8 0V12M0 16V1L-6 -5M0 1L6 -5')
  const cross = new Path2D('M0 -14L4 -11L0 -7L-4 -11ZM0 -7V12L-3 9M0 12L3 9M-11 -2H11M-8 -5L-11 -2L-8 1M8 -5L11 -2L8 1')
  for (let i = 0; i < 4; i++) {
    const placement = new DOMMatrix().rotate(i * 90).translate(-4.5, -4.5).scale(0.023)
    corners.addPath(i % 2 ? cross : arch, placement)
  }

  function cut(path: Path2D, width: number, depth: number) {
    pen.lineWidth = width
    pen.strokeStyle = '#ff0040'
    pen.stroke(path)
    pen.lineWidth = depth
    pen.strokeStyle = '#00ff80'
    pen.stroke(path)
  }
  for (const path of [star, rings, runes]) {
    pen.lineWidth = path === star ? 0.16 : 0.085
    pen.strokeStyle = '#000017'
    pen.stroke(path)
  }
  cut(rings, 0.037, 0.014)
  cut(star, 0.078, 0.046)
  cut(runes, 0.032, 0.011)
  cut(corners, 0.027, 0.012)

  const mask = new CanvasTexture(canvas)
  mask.flipY = false
  mask.anisotropy = 4
  return mask
}
