import * as T from 'three'
import { type Point, same } from './optics'
import { world, half, mesh, group } from './shapes'

export function picking(
  canvas: HTMLCanvasElement,
  camera: T.Camera,
  scene: T.Scene,
  cart: T.Group,
  select: () => void,
  move: (p: Point) => void,
) {
  const ray = new T.Raycaster()
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const markers = Array.from({ length: 8 }, () => {
    const root = group(scene)
    const fill = new T.MeshBasicMaterial({
      color: 0xffcc69,
      opacity: 0.26,
      transparent: true,
      depthWrite: false,
    })
    const tile = mesh(root, new T.PlaneGeometry(0.88, 0.88), fill)
    tile.rotation.x = -Math.PI / 2
    tile.castShadow = false
    const rim = new T.LineSegments(
      new T.EdgesGeometry(tile.geometry),
      new T.LineBasicMaterial({ color: 0xffdd95 }),
    )
    tile.add(rim)
    root.visible = false
    return { root, fill }
  })
  let available: Point[] = []
  let down: PointerEvent | null = null
  function pick(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      ),
      camera,
    )
    const hit = ray.ray.intersectPlane(plane, new T.Vector3())
    if (cart.visible && ray.intersectObject(cart).length) return 'cart'
    if (!hit) return
    const cell: Point = [Math.floor(hit.x + half), Math.floor(half - hit.z)]
    return available.find((p) => same(cell, p))
  }
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary && e.button === 0 ? e : null
  })
  canvas.addEventListener('pointercancel', () => (down = null))
  canvas.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) > 5) down = null
    if (e.buttons) return
    const over = pick(e)
    canvas.style.cursor = over ? 'pointer' : ''
    markers.forEach(({ fill }, i) => (fill.opacity = over && over === available[i] ? 0.62 : 0.26))
  })
  canvas.addEventListener('pointerup', (e) => {
    if (!down || e.pointerId !== down.pointerId) return
    down = null
    const selected = pick(e)
    if (selected === 'cart') select()
    else if (selected) move(selected)
    else if (available.length) select()
  })
  return (choices: Point[]) => {
    available = choices
    markers.forEach(({ root, fill }, i) => {
      root.visible = !!available[i]
      fill.opacity = 0.26
      if (root.visible) root.position.copy(world(available[i], 0.04))
    })
    canvas.style.cursor = ''
  }
}
