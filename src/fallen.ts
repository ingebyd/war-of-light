import * as T from 'three'
import { face } from './motion'
import type { Side, Unit } from './match'

// Pieces knocked out of the game stand in two columns at the edges of the view: the humans'
// on the left, the orcs' on the right, each facing the viewer and filling from the bottom.
// They are darkened and struck through, so they never read as pieces still in play. They live in a layer of their
// own, drawn over the battle with its own camera and light, so they stay in place whatever
// the map or the camera does. A narrow, portrait view has no room for them: the scoreboard
// counts the losses there.
export function fallenLayer() {
  const layer = new T.Scene()
  const lens = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 60)
  lens.position.set(0, 5.5, 14)
  lens.lookAt(0, 0, 0)
  lens.updateMatrixWorld()
  layer.add(new T.HemisphereLight(0xdfe8ff, 0x2a2420, 1.5))
  const key = new T.DirectionalLight(0xfff1dc, 2.6)
  key.position.set(-4, 9, 8)
  layer.add(key)
  const rim = new T.DirectionalLight(0x9fc4ff, 1.4)
  rim.position.set(5, 4, -6)
  layer.add(rim)

  const height = 9
  const gap = 0.92
  const shown = new Map<T.Object3D, { side: Side; row: number }>()
  const growing = new Map<T.Object3D, { t: number; size: number }>()
  const sizes = new WeakMap<T.Object3D, number>()
  const size = new T.Vector2()
  const strikes = new Map<T.Object3D, T.Mesh>()
  const stroke = new T.PlaneGeometry(1, 1)
  const ink = new T.MeshBasicMaterial({ map: brush(), depthTest: false, depthWrite: false, transparent: true })
  const box = new T.Box3()
  const corner = new T.Vector3()
  const low = new T.Vector2()
  const high = new T.Vector2()
  // A knocked-out piece keeps its shape but loses its colour and glow.
  function darken(obj: T.Object3D) {
    obj.traverse((part) => {
      if (!(part instanceof T.Mesh)) return
      const dim = (m: T.Material) => {
        // Mirror glass is a shader that paints the mountains: a dead mirror gets dull smoked glass.
        if (m instanceof T.ShaderMaterial)
          return new T.MeshStandardMaterial({ color: 0x1c2228, metalness: 0.55, roughness: 0.45, side: m.side })
        const c = m.clone() as T.MeshStandardMaterial
        c.color?.multiplyScalar(0.28)
        if (c.emissive) c.emissiveIntensity *= 0.1
        return c
      }
      part.material = Array.isArray(part.material) ? part.material.map(dim) : dim(part.material)
    })
  }

  // The stroke runs corner to corner across the piece as the lens sees it, from bottom
  // left to top right on the humans' side and mirrored on the orcs'.
  function cross(line: T.Mesh, obj: T.Object3D, left: boolean) {
    obj.updateMatrixWorld(true)
    box.setFromObject(obj)
    low.set(Infinity, Infinity)
    high.set(-Infinity, -Infinity)
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
      corner.applyMatrix4(lens.matrixWorldInverse)
      low.min(corner as unknown as T.Vector2)
      high.max(corner as unknown as T.Vector2)
    }
    const w = high.x - low.x,
      h = high.y - low.y
    corner.set((low.x + high.x) / 2, (low.y + high.y) / 2, -10).applyMatrix4(lens.matrixWorld)
    line.position.copy(corner)
    line.quaternion.copy(lens.quaternion)
    line.rotateZ((left ? 1 : -1) * Math.atan2(h, w))
    line.scale.set(Math.hypot(w, h) * 1.08, Math.max(0.09, Math.min(w, h) * 0.16), 1)
  }
  function place(obj: T.Object3D, side: Side, row: number, width: number) {
    const left = side === 'human'
    const x = (left ? -1 : 1) * (width / 2 - 0.85)
    const y = -height / 2 + 1.5 + row * gap
    obj.position.set(x, y, 0)
    const line = strikes.get(obj)
    if (line) cross(line, obj, left)
  }

  return {
    // fallen lists the models of the knocked-out pieces in the order they should stand.
    set(fallen: { side: Side; role: Unit['role']; obj: T.Object3D }[]) {
      const rows = { human: 0, orc: 0 }
      const now = new Set<T.Object3D>()
      for (const { side, role, obj } of fallen) {
        if (!sizes.has(obj)) {
          sizes.set(obj, obj.scale.x)
          darken(obj)
          const line = new T.Mesh(stroke, ink)
          line.renderOrder = 10
          strikes.set(obj, line)
          layer.add(line)
        }
        strikes.get(obj)!.visible = true
        const row = rows[side]++
        if (obj.parent !== layer) layer.add(obj)
        obj.visible = true
        // Facing 2 is south, towards the lens: every fallen piece shows its front to the viewer.
        // Mirrors and prisms sit on a diagonal of their cell: a quarter turn more shows their face.
        face(obj, -Math.PI + (role === 'mirror' || role === 'prism' ? Math.PI / 4 : 0))
        if (!shown.has(obj)) {
          // A new arrival grows into its place instead of popping in.
          growing.set(obj, { t: 0, size: sizes.get(obj)! * 0.78 })
          obj.scale.setScalar(0.001)
        }
        shown.set(obj, { side, row })
        now.add(obj)
      }
      for (const obj of [...shown.keys()]) {
        if (now.has(obj)) continue
        obj.visible = false
        strikes.get(obj)!.visible = false
        shown.delete(obj)
        growing.delete(obj)
      }
    },
    update(dt: number) {
      for (const [obj, grow] of growing) {
        grow.t = Math.min(1, grow.t + dt / 0.7)
        obj.scale.setScalar(grow.size * (1 - (1 - grow.t) ** 3))
        if (grow.t === 1) growing.delete(obj)
      }
    },
    render(renderer: T.WebGLRenderer) {
      if (!shown.size) return
      renderer.getDrawingBufferSize(size)
      const aspect = size.x / size.y
      if (aspect < 1.05) return
      const width = height * aspect
      lens.left = -width / 2
      lens.right = width / 2
      lens.top = height / 2
      lens.bottom = -height / 2
      lens.updateProjectionMatrix()
      for (const [obj, { side, row }] of shown) place(obj, side, row, width)
      const auto = renderer.autoClear
      try {
        renderer.autoClear = false
        renderer.clearDepth()
        renderer.render(layer, lens)
      } finally {
        renderer.autoClear = auto
      }
    },
  }
}

// A brush stroke in dark red with tapered ends and a dark edge, so it reads on snow and on stone.
function brush() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 64
  const g = canvas.getContext('2d')!
  const shape = (inset: number) => {
    g.beginPath()
    g.moveTo(6 + inset, 34)
    g.bezierCurveTo(120, 14 + inset, 390, 12 + inset, 506 - inset, 28)
    g.bezierCurveTo(400, 50 - inset, 130, 54 - inset, 6 + inset, 34)
    g.closePath()
  }
  g.fillStyle = 'rgba(20, 6, 6, 0.75)'
  shape(0)
  g.fill()
  const paint = g.createLinearGradient(0, 12, 0, 54)
  paint.addColorStop(0, '#e8503f')
  paint.addColorStop(0.55, '#b7231a')
  paint.addColorStop(1, '#7c120d')
  g.fillStyle = paint
  shape(5)
  g.fill()
  // Dry bristle streaks along the stroke.
  g.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 26; i++) {
    const y = 20 + ((i * 37) % 26)
    g.fillRect(60 + ((i * 97) % 360), y, 30 + ((i * 53) % 70), 1)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}
