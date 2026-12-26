import * as T from 'three'
import type { army } from './army'
import type { ArmyRace } from './armyRaces'
import { ashKnot, boundRoles, type BoundRole } from './ashKnot'
import type { battleAudio } from './battleAudio'
import { landing, overload } from './craneOverload'
import { loadOak } from './groveSource'
import { howlMask } from './howlMask'
import { cell, type Action, type Effects, type Side } from './match'
import { face } from './motion'
import { linkScanners, scanner } from './recalScanner'
import { world } from './shapes'

type Models = Awaited<ReturnType<typeof army>>
type Knot = { piece: T.Object3D; knot: ReturnType<typeof ashKnot>; progress: number; bound: boolean }
type Stepper = (dt: number) => boolean

const growth = 0.62
const release = 1.12
const smooth = T.MathUtils.smootherstep
const quarter = Math.PI / 2

// Recalibration clock from the approved scene: scanners lock on, both servos
// turn together, the dials lock, then the source fires.
const startTurn = 0.48
const lock = startTurn + 0.64
const settle = lock + 0.58

// Plays race abilities in a live battle with the animations approved in the local
// scenes under Concepts/Abilities: the overloaded crane, the rising wolf of the
// Pack Howl, the linked scanners of Recalibration and the Ash Knot of the roots.
// Afterglow (scanners, mask, sparks) keeps running in update after the turn ends.
export async function abilityPlay(
  scene: T.Scene,
  camera: T.Camera,
  models: Models,
  raceOf: (side: Side) => ArmyRace,
  audio: ReturnType<typeof battleAudio>,
) {
  const [oak, mask] = await Promise.all([loadOak(), howlMask(scene, camera)])
  const knots = new Map<string, Knot>()
  // Effects that outlive the stepper of their turn. Each returns false when done.
  let trails: Stepper[] = []
  let clock = 0

  const anchors = [new T.Vector3(), new T.Vector3()]
  const heights = [0, 0]
  const sights = anchors.map((at) => scanner(scene, at))
  const link = linkScanners(scene, camera, anchors[0], anchors[1])
  // Built once and reused. A negative time hides them until the first recalibration.
  sights.forEach((sight) => sight(-1, 1, 0, lock))
  link(-1, heights, lock, false, null)

  // The scrap lift loads with the army. Build its furnace on the first crane.
  let heat: ReturnType<typeof overload> | null = null
  const sparks = landing(scene)

  function bind(effects: Effects | undefined, animate: boolean) {
    const wanted = new Set((effects?.roots ?? []).map((r) => r.unit))
    for (const id of wanted) {
      if (knots.has(id)) continue
      const piece = models.get(id)
      const unit = piece && models.byCell.get(piece)
      if (!piece || !unit || !(boundRoles as readonly string[]).includes(unit.role)) continue
      const role = unit.role as BoundRole
      const knot = ashKnot(raceOf(unit.side), role, oak)
      // The same quarter turn the root lab uses, so the knot follows the face of the piece.
      knot.root.rotation.y = role === 'shield' ? Math.PI : 0.75 * Math.PI
      piece.add(knot.root)
      knots.set(id, { piece, knot, progress: animate ? 0 : 1, bound: true })
    }
    for (const [id, entry] of knots) {
      entry.bound = wanted.has(id)
      if (!entry.bound && !animate) entry.progress = 0
    }
  }

  // True while something changed, so the caller refreshes the shadow map.
  function update(dt: number) {
    clock += dt
    let changed = false
    trails = trails.filter((trail) => trail(dt))
    for (const [id, entry] of knots) {
      const speed = entry.bound ? growth : -release
      entry.progress = Math.min(1, Math.max(0, entry.progress + dt * speed))
      if (entry.knot.sample(entry.progress, clock)) changed = true
      // A destroyed piece takes its knot with it.
      if ((!entry.bound && entry.progress === 0) || !entry.piece.parent) {
        entry.knot.root.removeFromParent()
        knots.delete(id)
        changed = true
      }
    }
    return changed
  }

  const delta = (spin?: 'left' | 'right') => (spin === 'right' ? -quarter : quarter)

  function crane(action: Action, fire: () => void): Stepper {
    heat ??= overload(scene, camera) ?? null
    const model = models.get(action.unit)
    const to = new T.Vector3()
    let seconds = 0
    let started = false
    const moving = models.move({ ...action, kind: 'step' }, () => {
      // Let the sparks and the cooling furnace finish after the piece has landed.
      let age = (1 - 0.669) * seconds
      trails.push((dt) => {
        age += dt
        sparks(to, age)
        heat?.(1, false, to, age)
        return age < 0.7
      })
      fire()
    }, {
      // The overloaded winch holds the load a moment, then drops it hard.
      warp: (t) => {
        const drop = T.MathUtils.clamp((t - 0.588) / 0.087, 0, 1)
        return drop > 0 && drop < 1 ? 0.588 + 0.087 * drop ** 2.5 : t
      },
      each: (t) => {
        if (!started) {
          started = true
          if (model) audio.machine('orc/overload', model.position, 0.72)
        }
        const age = (t - 0.669) * seconds
        sparks(to, age)
        heat?.(t, true, to, age)
      },
    })
    seconds = moving.seconds
    to.copy(world(cell(action.to)))
    return moving
  }

  function howl(action: Action, fire: () => void): Stepper {
    const target = models.get(action.unit)
    const unit = target && models.byCell.get(target)
    if (!target || !unit) return models.move({ unit: action.unit, kind: action.spin ?? 'left', to: -1 }, fire)
    let t = 0
    let turning: (Stepper & { seconds: number }) | undefined
    let turned = 0
    let done = false
    const role = unit.role
    // The mask keeps fading out after the piece fires, so it runs as a trail.
    trails.push((dt) => {
      t += dt
      const swing = turning ? Math.min(1, turned / turning.seconds) : 0
      mask.pose(target, role, t, swing)
      if (t < 1.8) return true
      mask.hide()
      return false
    })
    return (dt) => {
      if (done) return false
      if (t < mask.lead) return true
      turning ??= models.move({ unit: action.unit, kind: action.spin ?? 'left', to: -1 }, () => {
        done = true
        fire()
      })
      turned += dt
      if (turning(dt)) return true
      return !done
    }
  }

  function recalibrate(action: Action, fire: () => void): Stepper {
    const pair = [
      { unit: action.unit, spin: action.spin },
      { unit: action.other ?? '', spin: action.otherSpin },
    ].flatMap((p) => {
      const model = p.unit ? models.get(p.unit) : undefined
      const unit = model && models.byCell.get(model)
      return model && unit ? [{ model, role: unit.role, yaw: model.rotation.y, turn: delta(p.spin) }] : []
    })
    pair.forEach((p, i) => anchors[i].copy(p.model.position))
    let t = 0
    let fired = false
    let servo = false
    const draw = () => {
      const s = T.MathUtils.clamp((t - startTurn) / (lock - startTurn), 0, 1)
      // Windup, two-stage swing and a small overshoot, shared by both servos.
      const progress = -0.023 * smooth(s, 0, 0.13) + 0.54 * smooth(s, 0.07, 0.48) +
        0.512 * smooth(s, 0.46, 0.89) - 0.029 * smooth(s, 0.89, 1)
      pair.forEach((p, i) => {
        face(p.model, p.yaw + p.turn * (s === 1 ? 1 : progress))
        heights[i] = sights[i](t, p.role === 'mirror' ? 0.69 : 0.9, p.turn * progress, lock)
      })
      link(t, heights, lock, pair.length === 2, null)
    }
    // The scanners fade after the shot leaves, so drawing continues as a trail.
    trails.push((dt) => {
      t += dt
      if (!servo && t >= startTurn) {
        servo = true
        if (pair[0]) audio.machine('human/servo', pair[0].model.position, 0.66)
      }
      draw()
      return t < lock + 0.6
    })
    return () => {
      if (fired) return false
      if (t < settle) return true
      fired = true
      fire()
      return false
    }
  }

  // Returns a stepper that is true while the ability is still on screen. fire runs once, when the source should shoot.
  function play(action: Action, fire: () => void): Stepper {
    switch (action.kind) {
      case 'crane':
        return crane(action, fire)
      case 'howl':
        return howl(action, fire)
      case 'recalibrate':
        return recalibrate(action, fire)
      case 'roots': {
        let waited = 0
        return (dt) => {
          waited += dt
          const knot = knots.get(action.unit)
          if (knot && knot.progress < 1 && waited < 2.4) return true
          fire()
          return false
        }
      }
      default:
        return models.move(action, fire)
    }
  }

  function prepare(race: ArmyRace) {
    if (race === 'orc') audio.prepareMachine('orc/overload')
    if (race === 'human') audio.prepareMachine('human/servo')
  }

  return { bind, update, play, prepare }
}
