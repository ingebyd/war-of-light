import * as T from 'three'
import { beam } from './beam'
import { collision, scars } from './impactEffects'
import { world } from './shapes'
import { beamHeight } from './vehicles'
import type { Turn } from './match'
import type { army } from './army'
import type { battleAudio, Voice } from './battleAudio'
import type { cairnBoard } from './cairnBoard'

// Shared by the arena, the local board and the impact preview. The engine owns
// the outcome. Only the visible endpoint moves from the cell to the surface.
export function strikes(
  scene: T.Scene,
  models: Awaited<ReturnType<typeof army>>,
  renderer: T.WebGLRenderer,
  audio: ReturnType<typeof battleAudio>,
  finale?: (at: T.Vector3, t: number) => void,
  offscreenVoice: Voice = 'human',
  barriers?: ReturnType<typeof cairnBoard>,
) {
  function modelRace(model: T.Group) {
    if (model.userData.reaper || model.userData.splitThrone || model.userData.portal || model.userData.sarcophagus)
      return 'undead'
    const unit = models.byCell.get(model)
    return unit?.race ?? (model.userData.elven ? 'elf' : unit?.side ?? 'human')
  }
  function voice(model: T.Group): Voice {
    const { howl, emberCrown, grizzly, boarMoon, stagCrown } = model.userData
    return howl || emberCrown || grizzly || boarMoon || stagCrown ? 'beast' : modelRace(model)
  }
  let emitter: Voice = 'human'
  let launch: T.Vector3 | undefined
  const pulse = beam(scene, (point) => {
    const mirror = models.reflect(point)
    audio.reflect(mirror ? voice(mirror) : emitter, point)
  })
  const marks = scars(scene)
  let effect: ReturnType<typeof collision> | undefined
  let arrive: (() => void) | undefined
  let elapsed = 0
  function cancel(clear = false) {
    audio.cancel()
    launch = undefined
    pulse.update(100)
    effect?.dispose()
    effect = undefined
    arrive = undefined
    if (clear) marks.clear()
  }
  function start(
    shot: Turn['shot'],
    source: T.Group | 'sunlight' | undefined,
    seed: string,
    onHit?: () => void,
  ) {
    cancel()
    emitter = source === 'sunlight' ? 'elf' : source ? voice(source) : offscreenVoice
    const model = shot.target ? models.get(shot.target) : undefined
    const unit = model && models.byCell.get(model)
    const barrier = barriers?.intercept(shot)
    let end = barrier?.point
    arrive = barrier?.arrive
    if (model && unit && (shot.end === 'block' || shot.end === 'hit')) {
      const target = shot.points.at(-1)!
      const center = world(target, beamHeight)
      const from = world(shot.points.at(-2)!, beamHeight)
      const dir = center.clone().sub(from).normalize()
      const blocked = shot.end === 'block'
      model.updateWorldMatrix(true, true)
      const nucleus = unit.role === 'core' && model.getObjectByName('Nucleus')
      if (unit.role === 'source') end = center.clone().addScaledVector(dir, -0.49)
      else if (nucleus) end = nucleus.getWorldPosition(new T.Vector3())
      else end = new T.Raycaster(from, dir).intersectObject(model)[0]?.point ?? center
      const contact = end
      arrive = () => {
        audio.impact(emitter, voice(model), unit.role, blocked, contact)
        // The hit plays in full even with reduced motion: it shows which piece was lost.
        effect = collision(scene, model, unit, blocked, contact, dir, seed, false)
        if (!blocked) {
          const race = modelRace(model)
          const timber = model.userData.emberCrown || model.userData.grizzly
          marks.burn(target, seed, { ...unit, race }, model.userData.team ?? race, dir, timber)
          onHit?.()
          if (unit.role === 'core') finale?.(contact, effect.duration)
        }
        renderer.shadowMap.needsUpdate = true
      }
    }
    const flight = pulse.start(shot.points, source, end)
    const origin = source && source !== 'sunlight' ? source.position : world(shot.points[0], beamHeight)
    if (flight.delay) {
      launch = origin
      audio.charge(emitter, origin)
    } else audio.fire(emitter, origin)
    audio.prepare(emitter, model && voice(model), shot.end === 'hit' ? unit?.role : undefined)
    return flight
  }
  function update(dt: number) {
    const beamState = pulse.update(dt)
    if (beamState.tip && launch) {
      audio.fire(emitter, launch)
      launch = undefined
    }
    if (beamState.arrived) audio.arrive()
    else if (beamState.tip) audio.follow(beamState.tip)
    if (arrive && beamState.arrived) {
      arrive()
      arrive = undefined
      elapsed = beamState.age ?? 0
    } else elapsed += dt
    if (effect) {
      effect.update(elapsed)
      if (elapsed >= effect.duration) {
        effect.dispose()
        effect = undefined
        renderer.shadowMap.needsUpdate = true
      }
    }
    return beamState.playing || !!effect
  }
  return { start, update, cancel, occupy: marks.occupy }
}
