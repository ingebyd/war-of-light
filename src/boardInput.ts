import * as T from 'three'
import { half, world, group, mesh } from './shapes'
import { index, cell, type Unit, type Action } from './match'
import type { Point } from './optics'

export function boardInput(
  scene: T.Scene,
  camera: T.Camera,
  canvas: HTMLCanvasElement,
  units: Map<T.Group, Unit>,
  onPick: (n: number, model?: T.Group) => void,
  enabled: () => boolean = () => true,
) {
  const ray = new T.Raycaster()
  const floor = new T.Plane(new T.Vector3(0, 1, 0), 0)
  function project(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(((e.clientX - r.left) * 2) / r.width - 1, 1 - ((e.clientY - r.top) * 2) / r.height),
      camera,
    )
    const visible = [...units.keys()].filter((obj) => obj.visible)
    const hit = ray.intersectObjects(visible)[0]
    if (hit) {
      let obj: T.Object3D = hit.object
      while (obj.parent && obj.parent !== scene) obj = obj.parent
      const u = units.get(obj as T.Group)
      if (u) return { n: index(u.at), model: obj as T.Group }
    }
    const point = ray.ray.intersectPlane(floor, new T.Vector3())
    if (!point || Math.abs(point.x) >= half || Math.abs(point.z) >= half) return { n: -1 }
    const n = index([Math.floor(point.x + half), Math.floor(half - point.z)])
    return { n, model: visible.find((obj) => index(units.get(obj)!.at) === n) }
  }
  let down: PointerEvent | null = null
  let hoverFrame = 0
  canvas.addEventListener('pointerdown', (e) => {
    down = enabled() && e.isPrimary && e.button === 0 ? e : null
  })
  canvas.addEventListener('pointercancel', () => (down = null))
  canvas.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 5) down = null
    if (e.buttons || !enabled()) return
    // Coalesce high-frequency mouse events before raycasting the detailed models.
    cancelAnimationFrame(hoverFrame)
    hoverFrame = requestAnimationFrame(() => {
      if (down || !canvas.isConnected || !enabled()) return
      const { n, model } = project(e)
      canvas.style.cursor = markers.some((m) => m.root.visible && m.pos === n) || model ? 'pointer' : ''
    })
  })
  canvas.addEventListener('pointerup', (e) => {
    if (
      enabled() &&
      down?.pointerId === e.pointerId &&
      Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <= 5
    ) {
      const { n, model } = project(e)
      onPick(n, model)
    }
    down = null
  })
  // One marker for the selected piece, the rest for targets: a cairn may have dozens.
  const markers = Array.from({ length: 101 }, () => {
    const root = group(scene)
    root.visible = false
    const fill = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.34 })
    const tile = mesh(root, new T.PlaneGeometry(0.944, 0.944), fill)
    tile.rotation.x = -Math.PI / 2
    tile.castShadow = false
    const rim = new T.LineBasicMaterial()
    tile.add(new T.LineSegments(new T.EdgesGeometry(tile.geometry), rim))
    return { root, fill, rim, pos: -1 }
  })
  return (selected: Point | undefined, moves: Action[], tint = 0xffffff) => {
    markers.forEach((m) => (m.root.visible = false))
    function show(i: number, p: Point, color: number) {
      const m = markers[i]
      m.root.visible = true
      m.pos = index(p)
      m.root.position.copy(world(p, 0.04))
      m.fill.color.set(color)
      m.rim.color.set(color)
    }
    if (selected) show(0, selected, tint)
    moves
      .filter((a) => a.to >= 0)
      .forEach((a, i) => show(i + 1, cell(a.to), a.kind === 'swap' ? 0xf186ff : 0xffd055))
    return markers[0].root
  }
}
