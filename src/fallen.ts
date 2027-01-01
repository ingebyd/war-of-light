import * as T from 'three'
import { face } from './motion.ts'
import type { Side, Unit } from './match'

type Role = Unit['role']
// One line of a side's casualty panel. The picture follows once its shaders are ready.
export interface Loss {
  role: Role
  count: number
  image?: string
}
export type Losses = Record<Side, Loss[]>

// Top to bottom. The panel stands on its last line and grows upwards.
const order: readonly Role[] = ['core', 'source', 'prism', 'mirror', 'shield']
export function countLosses(army: readonly Unit[], units: readonly Unit[]): Losses {
  const alive = new Set(units.map((u) => u.id))
  const lost = army.filter((u) => !alive.has(u.id))
  const list = (side: Side) =>
    order
      .map((role): Loss => ({ role, count: lost.filter((u) => u.side === side && u.role === role).length }))
      .filter((l) => l.count)
  return { human: list('human'), orc: list('orc') }
}

const pixels = 256

// Photographs the knocked-out pieces for the casualty panels: the real models of this battle
// under a studio light of their own, with the damage of the beam. Each side needs one picture
// a role, taken on the first loss and kept until the board closes.
export function fallenPortraits(renderer: T.WebGLRenderer, onReady: () => void) {
  const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40)
  lens.position.set(0, 3.6, 14)
  lens.lookAt(0, 0, 0)
  lens.updateMatrixWorld()
  const images = new Map<string, string>()
  const asked = new Set<string>()
  const ready: { key: string; role: Role; studio: T.Scene; glass: boolean }[] = []
  const size = new T.Vector2()
  let closed = false

  function request(side: Side, role: Role, model: () => T.Object3D) {
    const key = side + role
    if (asked.has(key)) return
    asked.add(key)
    const obj = model()
    const studio = lights()
    studio.add(obj)
    obj.visible = true
    obj.position.set(0, 0, 0)
    // Facing 2 is south, towards the lens. Mirrors and prisms sit on a diagonal of their
    // cell: a quarter turn more shows their face.
    face(obj, -Math.PI + (role === 'mirror' || role === 'prism' ? Math.PI / 4 : 0))
    const glass = crackGlass(obj)
    frame(lens, obj)
    // New lights mean new shader programs. Building them aside keeps the battle smooth.
    renderer
      .compileAsync(studio, lens)
      .catch(() => undefined)
      .then(() => {
        if (!closed) ready.push({ key, role, studio, glass })
      })
  }

  return {
    request,
    image: (side: Side, role: Role) => images.get(side + role),
    // Call right before the battle is drawn: the picture is taken on the same canvas, and the
    // battle covers it within the frame.
    update() {
      const next = ready.shift()
      if (!next) return
      renderer.getSize(size)
      const ratio = renderer.getPixelRatio()
      const edge = Math.min(pixels, renderer.domElement.width, renderer.domElement.height)
      const model = next.studio.children.at(-1)!
      // The board hides every model it does not use.
      model.visible = true
      frame(lens, model)
      renderer.setViewport(0, 0, edge / ratio, edge / ratio)
      renderer.render(next.studio, lens)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = pixels
      const g = canvas.getContext('2d')!
      const source = renderer.domElement
      g.drawImage(source, 0, source.height - edge, edge, edge, 0, 0, pixels, pixels)
      renderer.setViewport(0, 0, size.x, size.y)
      if (!next.glass) scorch(g)
      images.set(next.key, canvas.toDataURL())
      model.visible = false
      next.studio.clear()
      onReady()
    },
    dispose() {
      closed = true
      ready.length = 0
    },
  }
}

function lights() {
  const studio = new T.Scene()
  studio.add(new T.HemisphereLight(0xeaf1ff, 0x6b625c, 3))
  const key = new T.DirectionalLight(0xfff2de, 3.6)
  key.position.set(-4, 7, 9)
  // Silver light grazing both edges lifts the silhouette off the dark plate.
  const left = new T.DirectionalLight(0xcfe2ff, 3)
  left.position.set(-8, 3, -4)
  const right = new T.DirectionalLight(0xcfe2ff, 3.4)
  right.position.set(8, 4, -3)
  studio.add(key, left, right)
  return studio
}

// Fit the lens to what it sees of the piece. Hints for the overhead camera are on another layer.
function frame(lens: T.OrthographicCamera, obj: T.Object3D) {
  const box = new T.Box3()
  const point = new T.Vector3()
  obj.updateMatrixWorld(true)
  obj.traverseVisible((part) => {
    if (!(part instanceof T.Mesh) || !part.layers.test(lens.layers)) return
    const position = part.geometry.getAttribute('position')
    const step = Math.max(1, Math.floor(position.count / 4000))
    for (let i = 0; i < position.count; i += step)
      box.expandByPoint(part.getVertexPosition(i, point).applyMatrix4(part.matrixWorld).applyMatrix4(lens.matrixWorldInverse))
  })
  const center = box.getCenter(new T.Vector3())
  const reach = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) * 0.53
  lens.left = center.x - reach
  lens.right = center.x + reach
  lens.top = center.y + reach
  lens.bottom = center.y - reach
  lens.updateProjectionMatrix()
}

let cracks: T.MeshBasicMaterial | undefined
// The cracks lie on the pane itself, so the frame and the ornaments in front of it stay whole.
function crackGlass(obj: T.Object3D) {
  const pane = obj.getObjectByName('Reflector') ?? obj.getObjectByName('Gateway')
  if (!(pane instanceof T.Mesh)) return false
  cracks ??= new T.MeshBasicMaterial({
    map: crackTexture(),
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  // Portals have no texture coordinates of their own: spread the cracks over their outline.
  let geometry = pane.geometry
  if (!geometry.hasAttribute('uv')) {
    geometry = geometry.clone()
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox!
    const position = geometry.getAttribute('position')
    const uv = new Float32Array(position.count * 2)
    for (let i = 0; i < position.count; i++) {
      uv[i * 2] = (position.getX(i) - min.x) / (max.x - min.x)
      uv[i * 2 + 1] = (position.getY(i) - min.y) / (max.y - min.y)
    }
    geometry.setAttribute('uv', new T.BufferAttribute(uv, 2))
  }
  const layer = new T.Mesh(geometry, cracks)
  layer.renderOrder = 5
  pane.add(layer)
  return true
}

// A repeatable scatter, so the same piece always breaks the same way.
function dice(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
type Path = [number, number][]
// Jagged rays from the point of impact, each with a fork or two.
function fissures(x: number, y: number, rays: number, reach: number, random: () => number) {
  const paths: { path: Path; width: number }[] = []
  const run = (x: number, y: number, angle: number, length: number, width: number) => {
    const path: Path = [[x, y]]
    const steps = Math.max(3, Math.round(length / 38))
    for (let i = 0; i < steps; i++) {
      angle += (random() - 0.5) * 0.95
      x += (Math.cos(angle) * length) / steps
      y += (Math.sin(angle) * length) / steps
      path.push([x, y])
      if (width > 2 && i && random() < 0.3)
        run(x, y, angle + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.5), length * 0.42, width * 0.55)
    }
    paths.push({ path, width })
  }
  for (let i = 0; i < rays; i++)
    run(x, y, ((i + random() * 0.55) / rays) * Math.PI * 2, reach * (0.6 + random() * 0.5), 4)
  return paths
}
function trace(g: CanvasRenderingContext2D, paths: ReturnType<typeof fissures>, color: string, scale: number, shift = 0) {
  g.strokeStyle = color
  g.lineJoin = 'miter'
  for (const { path, width } of paths) {
    g.lineWidth = width * scale
    g.beginPath()
    for (const [x, y] of path) g.lineTo(x + shift, y + shift)
    g.stroke()
  }
}

function crackTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const g = canvas.getContext('2d')!
  const paths = fissures(306, 232, 3, 300, dice(2024))
  trace(g, paths, 'rgba(255,255,255,.8)', 1.5, 3)
  trace(g, paths, 'rgba(12,18,27,.95)', 1.7)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

// The hole a beam burns through armour: soot, a ragged dark wound and splits running from it.
// Painted over the picture and only where the piece is.
function scorch(g: CanvasRenderingContext2D) {
  const random = dice(93)
  const x = pixels * 0.56
  const y = pixels * 0.47
  g.globalCompositeOperation = 'source-atop'
  const soot = g.createRadialGradient(x, y, 6, x, y, 46)
  soot.addColorStop(0, 'rgba(8,6,6,.88)')
  soot.addColorStop(0.45, 'rgba(14,10,9,.62)')
  soot.addColorStop(1, 'rgba(14,10,9,0)')
  g.fillStyle = soot
  g.fillRect(0, 0, pixels, pixels)
  const paths = fissures(x, y, 5, 58, random)
  trace(g, paths, 'rgba(255,236,214,.3)', 0.55, 1.2)
  trace(g, paths, 'rgba(6,5,6,.9)', 0.6)
  g.fillStyle = '#050506'
  g.strokeStyle = 'rgba(255,190,130,.28)'
  g.lineWidth = 1.2
  g.beginPath()
  for (let i = 0; i < 13; i++) {
    const r = 7 + random() * 7
    g.lineTo(x + Math.cos((i / 13) * Math.PI * 2) * r, y + Math.sin((i / 13) * Math.PI * 2) * r)
  }
  g.closePath()
  g.fill()
  g.stroke()
  g.globalCompositeOperation = 'source-over'
}
