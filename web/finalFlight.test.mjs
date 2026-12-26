import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { finaleShot, finaleUnits, flightPlan, finalFlight } from './src/finalFlight.ts'
import { play } from './src/landing/rules.ts'

test('the finale is a winning four-reflection shot under the game rules', () => {
  const units = finaleUnits.map(unit => unit.id === 'axis' ? { ...unit, facing: 0 } : unit)
  const { state, turn } = play({ units, side: 'human' }, { unit: 'axis', kind: 'right', to: -1 })
  assert.equal(state.winner, 'human')
  assert.equal(turn.shot.points.length - 2, 4)
  assert.deepEqual(turn.shot, finaleShot)
})

const path = finaleShot.points.map(([x, y]) => new Vector3(x - 4.5, .34, 4.5 - y))
path[0].z -= .42
path.at(-1).z += .45
const beam = { path, delay: 1.1, speed: 9 }
const plan = flightPlan(beam)
const length = path.slice(1).reduce((sum, p, i) => sum + p.distanceTo(path[i]), 0)

test('the tip stays in frame through every turn and braking ends exactly at contact', () => {
  const camera = new PerspectiveCamera(64, 1, .038, 130)
  assert.equal(plan.clock(beam.delay), beam.delay)
  assert.ok(Math.abs(plan.clock(plan.impact) - beam.delay - length / beam.speed) < 1e-8)
  for (const aspect of [.55, 1, 2.4]) {
    for (let t = beam.delay; t < plan.impact; t += 1 / 120) {
      plan.pose(camera, t, aspect)
      camera.updateMatrixWorld()
      let d = (plan.clock(t) - beam.delay) * beam.speed
      let i = 0
      while (d > path[i].distanceTo(path[i + 1])) {
        d -= path[i].distanceTo(path[i + 1])
        i++
      }
      const tip = path[i].clone().lerp(path[i + 1], d / path[i].distanceTo(path[i + 1]))
      const p = tip.project(camera)
      assert.ok(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1, JSON.stringify({ aspect, t, p }))
    }
  }
})

test('replay restores the citadel and clears the previous impact before firing again', () => {
  const events = []
  const models = { sync: units => events.push(units.find(u => u.id === 'fort').id), update() {}, source() {} }
  const pulse = {
    cancel: clear => events.push(clear),
    start: () => { events.push('fire'); return beam },
    update: dt => { assert.ok(dt >= 0); return false },
  }
  const demo = finalFlight(models, pulse, {})
  demo.restart()
  for (let t = 0; t < plan.impact + 3.6; t += .02) demo.advance(.02, 1.6)
  assert.deepEqual(events, [true, 'fort', 'fire', true, 'fort', 'fire'])
})
