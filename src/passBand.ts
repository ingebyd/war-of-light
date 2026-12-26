import * as T from 'three'
import { size } from './optics.ts'

const pitch = 400
const height = 152
const padding = 12
const stride = height + 2 * padding

export function passLabel(side: number, index: number) {
  const cell = side < 2 ? index : size - 1 - index
  return side % 2 === 0 ? String.fromCharCode(65 + cell) : String(cell + 1)
}

// Bake four strips into one opaque atlas. The gilding and the markings share
// the same surface, mip levels and relief, even when seen at a grazing angle.
export function passBand(source: HTMLImageElement) {
  const sheet = document.createElement('canvas')
  sheet.width = pitch * size
  sheet.height = 4 * stride
  const pen = sheet.getContext('2d', { alpha: false })!
  pen.imageSmoothingQuality = 'high'
  pen.font = 'bold 98px Georgia, serif'
  pen.textAlign = 'center'
  const gold = pen.createLinearGradient(0, -42, 0, 42)
  gold.addColorStop(0, '#fff5cf')
  gold.addColorStop(0.48, '#ffdf91')
  gold.addColorStop(0.68, '#d99a42')
  gold.addColorStop(1, '#ffdf92')
  for (let side = 0; side < 4; side++) {
    const y = side * stride
    for (let x = 0; x < sheet.width; x += 2 * pitch) {
      pen.drawImage(source, x, y + padding, 2 * pitch, height)
    }
    for (let i = 0; i < size; i++) {
      const label = passLabel(side, i)
      const metrics = pen.measureText(label)
      const baseline = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
      const width = label.length > 1 ? 88 : 69
      pen.save()
      pen.translate((i + 0.5) * pitch, y + stride / 2)
      pen.beginPath()
      pen.moveTo(-width - 24, 0)
      pen.lineTo(-width, -55)
      pen.lineTo(width, -55)
      pen.lineTo(width + 24, 0)
      pen.lineTo(width, 55)
      pen.lineTo(-width, 55)
      pen.closePath()
      pen.strokeStyle = '#ad8548'
      pen.lineWidth = 3
      pen.stroke()
      pen.clip()
      pen.drawImage(source, 450, 79, 334, 191, -119, -56, 238, 112)
      pen.lineWidth = 4
      pen.strokeStyle = '#040c19'
      pen.strokeText(label, 0, baseline)
      pen.fillStyle = '#714021'
      pen.fillText(label, 0, baseline + 4)
      pen.fillStyle = gold
      pen.fillText(label, 0, baseline)
      pen.restore()
    }
    // Extend the edges into the gutter so mipmaps cannot pick up another side.
    for (const edge of [0, height - 1]) {
      const sy = y + padding + edge
      pen.drawImage(sheet, 0, sy, sheet.width, 1, 0, edge ? sy + 1 : y, sheet.width, padding)
    }
  }
  const atlas = new T.CanvasTexture(sheet)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 8
  return new T.MeshStandardMaterial({
    map: atlas, bumpMap: atlas, bumpScale: 0.005, roughness: 0.48, metalness: 0.1,
  })
}

export function bandStrip(side: number) {
  const geo = new T.PlaneGeometry(size, height / pitch)
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) {
    const y = side * stride + padding + (1 - uv.getY(i)) * height
    uv.setY(i, 1 - y / (4 * stride))
  }
  return geo
}
