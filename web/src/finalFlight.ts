import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Turn, Unit } from '../../src/match'
import type { army } from '../../src/army'
import type { strikes } from '../../src/strike'

type Pulse = ReturnType<typeof strikes>
type Flight = ReturnType<Pulse['start']>
const ease = MathUtils.smootherstep

// A1 -> A4 -> H4 -> H7 -> D7 -> D10. The mirrors face the incoming beam.
const route: Unit[] = [
  { id: 'gun', side: 'human', role: 'source', at: [0, 0], facing: 0 },
  { id: 'axis', side: 'human', role: 'mirror', at: [0, 3], facing: 1 },
  { id: 'ratchet', side: 'orc', role: 'prism', at: [7, 3], facing: 3 },
  { id: 'fang', side: 'orc', role: 'mirror', at: [7, 6], facing: 2 },
  { id: 'halo', side: 'human', role: 'prism', at: [3, 6], facing: 0 },
  { id: 'fort', side: 'orc', role: 'core', at: [3, 9], facing: 2 },
]
export const finaleUnits: Unit[] = [
  ...route,
  { id: 'citadel', side: 'human', role: 'core', at: [4, 0], facing: 0 },
  { id: 'forge', side: 'orc', role: 'source', at: [9, 9], facing: 2 },
  { id: 'guard', side: 'human', role: 'shield', at: [1, 1], facing: 0 },
  { id: 'gate', side: 'human', role: 'shield', at: [5, 2], facing: 0 },
  { id: 'ice', side: 'human', role: 'mirror', at: [2, 4], facing: 2 },
  { id: 'iron', side: 'orc', role: 'mirror', at: [8, 5], facing: 3 },
  { id: 'maw', side: 'orc', role: 'shield', at: [5, 7], facing: 2 },
  { id: 'rampart', side: 'orc', role: 'shield', at: [2, 9], facing: 2 },
  { id: 'sentry', side: 'orc', role: 'mirror', at: [6, 8], facing: 1 },
]
export const finaleShot: Turn['shot'] = { points: route.map(unit => unit.at), end: 'hit', target: 'fort' }

// The clock drives the real beam, its reflection sounds and the camera together.
// Brake over the last two squares, then run the destruction at normal speed.
export function flightPlan({ path, delay, speed }: Flight) {
  const distances = [0]
  const directions = path.slice(1).map((p, i) => {
    const delta = p.clone().sub(path[i])
    distances.push(distances[i] + delta.length())
    return delta.normalize()
  })
  const length = distances.at(-1)!
  const cruise = 5.55
  const brake = 2
  const coast = (length - brake) / cruise
  const duration = 2 * brake / (cruise + 1)
  const impact = delay + coast + duration
  function distance(time: number) {
    const t = Math.max(0, time - delay)
    const slow = MathUtils.clamp((t - coast) / duration, 0, 1)
    return cruise * Math.min(t, coast) + duration * slow * (cruise - .5 * (cruise - 1) * slow)
  }
  function clock(time: number) {
    return Math.min(delay, time) + distance(time) / speed + Math.max(0, time - impact)
  }

  // Blend the incoming and outgoing tangents inside each corner. Only the
  // camera cuts across the bend. The shot itself reaches the mirror surface.
  function sample(out: Vector3, s: number, radius: number) {
    out.copy(path[0]).addScaledVector(directions[0], s)
    for (let i = 1; i < directions.length; i++) {
      const d = s - distances[i]
      if (d <= -radius) break
      const weight = d >= radius ? d : (d + radius) ** 2 / (4 * radius)
      out.addScaledVector(directions[i - 1], -weight).addScaledVector(directions[i], weight)
    }
  }
  const aim = new Vector3()
  const end = path.at(-1)!
  const wide = end.clone().add(new Vector3(1.7, 1.56, 3.35))
  function pose(camera: PerspectiveCamera, time: number, aspect: number) {
    const s = distance(time)
    const charge = 1 - ease(time, 0, delay)
    const launch = 1 - ease(s, .35, 2.05)
    const age = time - impact
    const retreat = ease(age, 0, 1.18)
    const approach = ease(s, length - 2.1, length)
    const eye = camera.position
    const lag = 1.23
    sample(eye, s - lag, 1.23)
    sample(aim, s + .51 - approach * .51, .93)
    let bank = 0
    let lift = 0
    for (let i = 1; i < directions.length; i++) {
      const a = directions[i - 1], b = directions[i]
      const turn = 1 - ease(Math.abs(s - distances[i] - .61), 0, 1.42)
      bank += (a.z * b.x - a.x * b.z) * turn
      lift += 1 - ease(Math.abs(s - lag - distances[i]), .1, 1.28)
    }
    eye.x += 1.61 * charge
    eye.z += .55 * charge
    eye.y += .44 + .39 * launch + .36 * lift + .34 * charge
    aim.y += .19 * (1 - approach) - .16 * charge
    eye.lerp(wide, retreat)
    aim.lerp(end, retreat)
    aim.y += .11 * retreat
    const blast = Math.max(0, age - 1.27)
    eye.z += .19 * (1 - Math.exp(-23 * blast)) * Math.exp(-2.2 * blast)
    camera.lookAt(aim)
    camera.rotateZ(.095 * bank)
    camera.aspect = aspect
    const fov = 64 - 14 * charge - 8 * approach - 17 * retreat
    camera.fov = Math.min(100, MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) / Math.min(1, aspect))))
    camera.updateProjectionMatrix()
  }
  return { pose, clock, impact, distance }
}

export function finalFlight(models: Awaited<ReturnType<typeof army>>, pulse: Pulse, shadows: { needsUpdate: boolean }) {
  const camera = new PerspectiveCamera(64, 1, .038, 130)
  let plan: ReturnType<typeof flightPlan>
  let time = 0
  function restart() {
    pulse.cancel(true)
    models.sync(finaleUnits)
    models.update(0)
    shadows.needsUpdate = true
    plan = flightPlan(pulse.start(finaleShot, models.source('human'), 'last-light'))
    time = 0
  }
  function advance(dt: number, aspect: number) {
    const before = plan.clock(time)
    time += dt
    const active = pulse.update(plan.clock(time) - before)
    if (!active && time > plan.impact + 3.55) restart()
    plan.pose(camera, time, aspect)
  }
  return { camera, advance, restart }
}
