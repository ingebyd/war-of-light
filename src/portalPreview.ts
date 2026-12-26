import { MathUtils, Vector3 } from 'three'
import type { army } from './army'
import type { battlefield } from './battlefield'
import { index, type Unit } from './match'
import type { Point } from './optics'
import type { strikes } from './strike'
import { world } from './shapes'

export function portalPreview(
  kind: 'hand' | 'bat' | 'sarcophagus',
  movesOnly: boolean,
  models: Awaited<ReturnType<typeof army>>,
  pulse: ReturnType<typeof strikes>,
  { scene, camera, renderer, controls }: Pick<
    Awaited<ReturnType<typeof battlefield>>,
    'scene' | 'camera' | 'renderer' | 'controls'
  >,
  overhead: () => boolean,
) {
  const fires = scene.getObjectByName('White Pass braziers')
  if (fires) fires.visible = false
  const shield = kind === 'sarcophagus'
  const dual = kind === 'bat'
  const unit: Unit = {
    id: kind,
    side: 'human',
    role: shield ? 'shield' : dual ? 'prism' : 'mirror',
    at: [4, 4],
    facing: 0,
  }
  const partner: Unit = {
    id: shield ? 'bat' : 'hand', side: 'human', role: shield ? 'prism' : 'mirror', at: [5, 3], facing: 0,
  }
  const units = dual || shield ? [unit, partner] : [unit]
  const sync = () => {
    models.sync(units)
    if (dual || shield) models.get(partner.id).visible = overhead()
    renderer.shadowMap.needsUpdate = true
  }
  sync()
  let pause = movesOnly ? 1.2 : 3.6
  const sequence = movesOnly ? [dual ? 'swap' : 'step']
    : shield ? ['block', 'step', 'turn', 'hit', 'restore', 'swap', 'turn', 'turn', 'hit', 'restore']
    : dual ? ['front', 'back', 'swap', 'turn', 'turn']
    : ['front', 'step', 'turn', 'turn', 'hit', 'restore']
  let phase = 0
  let exchanging = false
  let moving: ReturnType<typeof models.move> | undefined
  let track: ((dt: number) => void) | undefined

  // Pull back to show the entire hand and both wells during an exchange.
  // Apply only the frame delta, preserving the player's orbit and zoom.
  function follow(to: Point, seconds: number) {
    const offset = world(to).sub(world(unit.at))
    const retreat = camera.position.clone().sub(controls.target).normalize()
    retreat.multiplyScalar(exchanging ? Math.max(1.46, 2.3 / camera.aspect) : 0.85)
    const previous = new Vector3()
    const delta = new Vector3()
    const target = new Vector3()
    let elapsed = 0
    return (dt: number) => {
      elapsed += dt
      const t = Math.min(1, elapsed / seconds)
      const open = MathUtils.smootherstep(t, 0, 0.165)
      const close = MathUtils.smootherstep(t, 0.835, 1)
      const travel = exchanging ? (open + close) * 0.5 : MathUtils.smootherstep(t, 0.4, 0.6)
      target.copy(offset).multiplyScalar(travel)
      target.y = 0.116 * (open - close)
      delta.subVectors(target, previous)
      if (!overhead()) {
        controls.target.add(delta)
        camera.position.add(delta).addScaledVector(retreat, delta.y / 0.116)
        controls.update()
      }
      previous.copy(target)
    }
  }

  return (dt: number, frame?: number) => {
    if (dual || shield) models.get(partner.id).visible = exchanging || overhead()
    if (moving) {
      track?.(dt)
      moving(dt)
      renderer.shadowMap.needsUpdate = true
      return
    }
    if (pulse.update(dt)) return
    pause -= dt
    if (pause > 0 && frame === undefined) return
    const [x, y] = unit.at
    const action = sequence[phase]
    phase = (phase + 1) % sequence.length
    if (action === 'front' || action === 'back') {
      const edge = action === 'front' ? 9 : 0
      const exit = action === 'front' ? 9.5 : -0.5
      pulse.start({ points: [[edge, y], unit.at, [x, exit]], end: 'exit' }, undefined, unit.id)
      pause = 1
    } else if (action === 'step' || action === 'swap') {
      exchanging = action === 'swap'
      const to: Point = exchanging ? partner.at : [x === 4 ? 5 : 4, y]
      const actor = shield && exchanging ? partner : unit
      moving = models.move({ unit: actor.id, kind: action, to: index(actor === partner ? unit.at : to) }, () => {
        if (exchanging) partner.at = unit.at
        exchanging = false
        unit.at = to
        sync()
        moving = track = undefined
      })
      track = follow(to, moving.seconds)
      if (frame !== undefined) {
        if (exchanging) models.get(partner.id).visible = true
        track(frame * moving.seconds)
        moving.sample(frame)
        renderer.shadowMap.needsUpdate = true
      }
      pause = 1.5
    } else if (action === 'turn') {
      moving = models.move({ unit: unit.id, kind: 'right', to: -1 }, () => {
        unit.facing = (unit.facing + 1) % 4
        sync()
        moving = undefined
      })
      pause = sequence[phase] === 'turn' ? 0.55 : 1.8
    } else if (action === 'hit' || action === 'block') {
      pulse.start({ points: [[x, 9], unit.at], end: action, target: unit.id }, undefined, unit.id)
      pause = action === 'hit' ? 0.25 : 1.1
    } else {
      unit.facing = 0
      sync()
      pause = phase === 0 ? 3.6 : 1.2
    }
  }
}
