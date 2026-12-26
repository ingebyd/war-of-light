import * as T from 'three'
import { beam } from './beam'
import { picking } from './picking'
import { impact, testCart } from './cart'
import { panel } from './interface'
import { world } from './shapes'
import { staging, trace, routeText, destinations, label, same, type Point, type Shot } from './optics'

type Action =
  | { kind: 'move'; from: Point; to: Point; progress: number }
  | { kind: 'rotate'; progress: number }
  | { kind: 'shoot'; shot: Shot }
  | { kind: 'idle' }

export function rehearsal(
  scene: T.Scene,
  camera: T.Camera,
  renderer: T.WebGLRenderer,
  boar: T.Group,
  reset: (top: boolean) => void,
) {
  const pulse = beam(scene)
  const cart = testCart(scene)
  const burst = impact(scene)
  let position: Point | null = staging
  let turned = false,
    selecting = false
  let action: Action = { kind: 'idle' }
  const ui = panel(reset, rotate, launch, select, restart)
  const mark = picking(renderer.domElement, camera, scene, cart, select, move)
  function sync(message = '') {
    const busy = action.kind !== 'idle'
    if (busy) selecting = false
    mark(selecting && position ? destinations(position) : [])
    ui.state(busy, position ? label(position) : '', selecting, message)
  }
  function select() {
    if (!position || action.kind !== 'idle') return
    selecting = !selecting
    sync(selecting ? 'Выбери соседнюю клетку' : '')
  }
  function move(to: Point) {
    if (!position || action.kind !== 'idle' || !selecting || !destinations(position).some((p) => same(p, to)))
      return
    action = { kind: 'move', from: position, to, progress: 0 }
    sync()
  }
  function rotate() {
    if (action.kind !== 'idle') return
    action = { kind: 'rotate', progress: 0 }
    sync()
  }
  function launch() {
    if (action.kind !== 'idle') return
    const shot = trace(turned, position)
    action = { kind: 'shoot', shot }
    pulse.start(shot.points)
    sync()
  }
  function restart() {
    if (action.kind !== 'idle') return
    turned = selecting = false
    position = staging
    cart.position.copy(world(staging))
    cart.visible = true
    burst.clear()
    boar.rotation.y = 0
    renderer.shadowMap.needsUpdate = true
    sync()
  }
  sync()
  return (delta: number) => {
    const dt = delta * ui.speed()
    burst.update(dt)
    if (action.kind === 'idle') return
    if (action.kind === 'shoot') {
      const { shot } = action
      const { playing, arrived } = pulse.update(dt)
      if (arrived && shot.hit && position && same(position, shot.hit)) {
        cart.visible = false
        burst.start(position)
        position = null
        renderer.shadowMap.needsUpdate = true
      }
      if (!playing) {
        action = { kind: 'idle' }
        sync(routeText(shot))
      }
      return
    }
    action.progress = Math.min(1, action.progress + dt / 0.65)
    const p = T.MathUtils.smootherstep(action.progress, 0, 1)
    if (action.kind === 'move') {
      cart.position.lerpVectors(world(action.from), world(action.to), p)
      cart.position.y = 0.045 * Math.sin(Math.PI * p)
      if (p === 1) position = action.to
    } else {
      boar.rotation.y = ((turned ? 1 - p : p) * Math.PI) / 2
      if (p === 1) turned = !turned
    }
    renderer.shadowMap.needsUpdate = true
    if (p === 1) {
      action = { kind: 'idle' }
      sync()
    }
  }
}
