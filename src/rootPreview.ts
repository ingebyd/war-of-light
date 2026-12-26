import type { army } from './army'
import type { battlefield } from './battlefield'
import { armyTypes, type ArmyRace } from './armyRaces'
import { ashKnot, boundRoles } from './ashKnot'
import { loadOak } from './groveSource'
import { face } from './motion'
import { world } from './shapes'
import type { Point } from './optics'

type View = 'all' | { race: ArmyRace; role: string }
type Stage = Pick<Awaited<ReturnType<typeof battlefield>>, 'camera' | 'controls' | 'focus' | 'renderer'>

export async function rootPreview(models: Awaited<ReturnType<typeof army>>, stage: Stage) {
  const { camera, controls, focus, renderer } = stage
  const oak = await loadOak()
  const center = world([4, 5])
  const targets = armyTypes.flatMap((race, column) =>
    boundRoles.map((role, row) => ({
      id: race + '-' + role, race, role,
      at: [column * 2, 7 - row * 2] as Point,
      side: race === 'orc' ? 'orc' as const : 'human' as const,
      facing: 2,
    })))
  models.sync(targets)
  models.update(0)
  const knots = targets.map(({ id, race, role }) => {
    const piece = models.get(id)
    const knot = ashKnot(race, role, oak)
    // The gallery lines the faces up for comparison. The knot also follows
    // the original quarter turns if the piece is viewed in its game pose.
    knot.root.rotation.y = role === 'shield' ? Math.PI : .75 * Math.PI
    face(piece, -knot.root.rotation.y)
    piece.add(knot.root)
    return { piece, knot, position: piece.position.clone() }
  })

  function frame(view: View, top: boolean) {
    const all = view === 'all'
    // Keep the board trim and corner braziers out of the macro shot.
    for (const { piece, position } of knots) piece.position.copy(all ? position : center)
    const subject = { position: center }
    const wide = Math.max(1, camera.aspect)
    controls.minDistance = .7
    if (top) {
      controls.target.copy(subject.position)
      camera.position.copy(controls.target)
      camera.position.y = all ? Math.max(9.8, 16.8 / camera.aspect) : Math.max(2, 2 / camera.aspect)
      controls.update()
    } else if (all) {
      focus(subject, .18, [0, 1.05, 1], Math.max(8.65, 17.2 / wide + 1.55))
    } else {
      const low = view.role === 'mirror' && ['human', 'orc', 'elf'].includes(view.race) ||
        view.role === 'prism' && view.race === 'elf'
      focus(subject, low ? .238 : .302, [.36, .68, 1.78], low ? 1.89 : 2.18)
    }
  }

  let progress = 0
  let delay = .85 // Allow the loading screen to fade before the first growth.
  let bound = true
  let replay = false
  let cue = false
  let clock = 0
  function update(dt: number, reduced: boolean, onCast: () => void) {
    if (!reduced) clock += dt
    if (replay && (progress === 0 || reduced)) {
      replay = false
      delay = .32
      cue = true
    }
    if (!replay && delay > 0) {
      delay = reduced ? 0 : Math.max(0, delay - dt)
      if (!delay && cue) {
        cue = false
        onCast()
      }
    }
    const growing = bound && !replay && !delay
    progress = reduced ? Number(bound) : Math.min(1, Math.max(0, progress + dt * (growing ? .62 : -1.12)))
    for (const { piece, knot } of knots) {
      if (piece.visible && knot.sample(progress, clock)) renderer.shadowMap.needsUpdate = true
    }
  }
  function bind(next: boolean, repeat: boolean) {
    if (!repeat && next === bound) return false
    bound = next
    replay = repeat
    cue = false
    delay = 0
    return bound && !repeat
  }
  return { frame, update, bind }
}
