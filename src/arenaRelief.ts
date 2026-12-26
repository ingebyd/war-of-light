import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { size } from './optics'
import { deckSteel, fastenPlates } from './deckSteel'
import { grassTufts, turf } from './groveGrass'
import { mat, mesh } from './shapes'

export function paving(root: T.Group, map: T.Texture, iron: boolean) {
  if (iron) fastenPlates(root, size)
  else grassTufts(root)
  mesh(root, stoneSlabs(iron), iron ? deckSteel(map) : turf(map))
}

// Independent bevels keep each joint sharp even at a grazing camera angle.
// The first two samples on each side are reserved for the wall and the bevel.
export function stoneSlabs(iron = false) {
  let seed = 832
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const n = 24
  const slabs: T.BufferGeometry[] = []
  for (let x = 0; x < size; x++)
    for (let z = 0; z < size; z++) {
      const g = new T.PlaneGeometry(1, 1, n, n).rotateX(-Math.PI / 2)
      const { position, uv } = g.attributes
      const tint = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
      // Rotate the cut through the material independently of the square tile.
      const angle = iron
        ? (Math.floor(rand() * 4) * Math.PI) / 2 + (rand() - 0.5) * 0.15
        : rand() * 2 * Math.PI
      const rolling = iron ? new T.BufferAttribute(new Float32Array(position.count * 2), 2) : undefined
      const span = 0.29 + 0.26 * rand()
      const a = Math.cos(angle) * span,
        b = Math.sin(angle) * span
      const room = 1 - Math.abs(a) - Math.abs(b)
      const u = 0.5 + (rand() - 0.5) * room,
        v = 0.5 + (rand() - 0.5) * room
      const shade = 0.9 + rand() * 0.17
      const width = iron ? 0.014 : 0.016
      function coord(i: number) {
        const ring = Math.min(i, n - i)
        const side = i < n / 2 ? -1 : 1
        if (ring === 0) return side * 0.49
        if (ring === 1) return side * (0.49 - 0.002 * rand())
        if (ring === 2) return side * (0.49 - width - rand() ** 5 * (iron ? 0.002 : 0.021))
        return 0.846 * ((i - 3) / (n - 6) - 0.5)
      }
      for (let i = 0; i < position.count; i++) {
        const col = i % (n + 1),
          row = Math.floor(i / (n + 1))
        const ring = Math.min(col, row, n - col, n - row)
        const px = coord(col),
          pz = coord(row)
        const y = ring === 0 ? -0.114 : ring === 1 ? -width * (0.75 + rand() * 0.66) : -0.0009 * rand()
        const light =
          ring === 0 ? 0.06 : ring === 1 ? 0.17 + 0.12 * rand() : ring === 2 ? 0.83 + 0.4 * rand() : shade
        tint.setXYZ(i, light, light, light)
        rolling?.setXY(i, a / span, b / span)
        uv.setXY(i, u + a * px + b * pz, v + b * px - a * pz)
        position.setXYZ(i, px, y, pz)
      }
      g.setAttribute('color', tint)
      if (rolling) g.setAttribute('rolling', rolling)
      g.computeVertexNormals()
      slabs.push(g.translate(x + 0.5 - size / 2, 0, z + 0.5 - size / 2))
    }
  const geometry = mergeGeometries(slabs)
  for (const g of slabs) g.dispose()
  return geometry
}

// Recover the broad ridges from a filtered sample once per board. Preserve
// the fine bark and plate edges with a full-resolution bump map at render time.
export function reliefPanel(texture: T.Texture<HTMLImageElement>, iron: boolean) {
  const w = 144,
    h = 48
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  c.drawImage(texture.image, 0, 0, w, h)
  const pixels = c.getImageData(0, 0, w, h).data
  const height = (x: number, y: number) => {
    const n = 4 * (Math.max(0, Math.min(w - 1, x)) + Math.max(0, Math.min(h - 1, y)) * w)
    return (0.42 * pixels[n] + 0.47 * pixels[n + 1] + 0.11 * pixels[n + 2]) / 255
  }
  const panel = mat(0xffffff, 0.03, 0.7, {
    map: texture,
    bumpMap: texture,
    bumpScale: iron ? 0.004 : 0.005,
    emissiveMap: texture,
    emissive: 0xffffff,
    emissiveIntensity: 0.38,
  })
  return (
    parent: T.Group,
    x: number,
    y: number,
    z: number,
    width: number,
    depth: number,
    u0: number,
    u1: number,
    v0 = 0,
    v1 = 1,
  ) => {
    const cols = Math.ceil(w * Math.abs(u1 - u0))
    const geo = new T.PlaneGeometry(width, depth, cols, h)
    const { uv, position } = geo.attributes
    for (let i = 0; i < uv.count; i++) {
      const a = uv.getX(i),
        b = uv.getY(i)
      const u = u0 + (u1 - u0) * a,
        v = v0 + (v1 - v0) * b
      uv.setXY(i, u, v)
      const j = Math.floor(u * w),
        k = Math.floor((1 - v) * h)
      const body =
        (4 * height(j, k) + height(j + 1, k) + height(j - 1, k) + height(j, k + 1) + height(j, k - 1)) / 8
      const mask = T.MathUtils.smoothstep(Math.min(a, 1 - a, b, 1 - b), 0, 0.065)
      position.setZ(i, mask * (iron ? 0.047 : 0.138) * Math.min(1, body * 1.62))
    }
    geo.computeVertexNormals()
    mesh(parent, geo, panel, x, y, z)
  }
}
