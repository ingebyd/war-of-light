import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Color, Vector3 } from 'three'
import { armyTypes } from '../src/armyRaces.ts'
import { abilityCast, castClock, castDuration, castModel, castPose, castStyles } from '../src/abilityCast.ts'
import { loadMiniature } from './loadMiniature.mjs'

test('each race has its own animated, centred 3D emblem', async () => {
  assert.equal(new Set(armyTypes.map(r => castStyles[r].model)).size, armyTypes.length)
  for (const race of armyTypes) {
    const name = castStyles[race].model
    const { pivot, animate } = castModel(race, await loadMiniature(name))
    animate(.1)
    const initial = pivot.position.clone()
    animate(.45)
    const peak = new Box3().setFromObject(pivot, true)
    const size = peak.getSize(new Vector3())
    assert.ok(peak.min.x < 0 && peak.max.x > 0 && peak.min.y < 0 && peak.max.y > 0, race)
    assert.ok(Math.max(size.x, size.y) > .65 && size.x <= 1.06, race)
    assert.ok(pivot.position.distanceTo(initial) > .05, race)
    animate(.95)
    animate(.45)
    assert.deepEqual(new Box3().setFromObject(pivot, true), peak)
  }
})

test('the board resumes during the fade, and reduced motion skips the delay', () => {
  const clock = castClock()
  assert.equal(clock.phase, 1)
  clock.start(.85)
  assert.equal(clock.update(.85, false), false)
  assert.equal(castPose(clock.phase).alpha, 0)
  assert.equal(clock.update(castDuration * .45, false), false)
  assert.equal(castPose(clock.phase).light, 1)
  assert.equal(clock.update(castDuration * .39, false), true)
  assert.ok(castPose(clock.phase).alpha < 1 && castPose(clock.phase).alpha > 0)
  clock.update(1, false)
  assert.equal(castPose(clock.phase).alpha, 0)
  clock.start()
  assert.equal(clock.update(.01, true), true)
  assert.equal(clock.phase, 1)
  clock.freeze(.5)
  clock.update(5, true)
  assert.equal(clock.phase, .5)
})

test('the two quarter turns leave the deployed Orbit independent of the preview', async () => {
  const source = await loadMiniature('orbit')
  const { pivot, animate } = castModel('human', source)
  const angles = () => ['Equator', 'Meridian'].map(name => pivot.getObjectByName(name).rotation.x)
  assert.ok(source.getObjectByName('Chassis'))
  assert.equal(pivot.getObjectByName('Chassis'), undefined)
  const original = source.getObjectByName('Meridian').rotation.x
  animate(0)
  const start = angles()
  animate(.35)
  const first = angles()
  animate(.55)
  const second = angles()
  assert.ok(Math.abs(start[0] - first[0] - Math.PI / 2) < .0001)
  assert.ok(Math.abs(second[1] - start[1] - Math.PI / 2) < .0001)
  assert.equal(source.getObjectByName('Meridian').rotation.x, original)
})

test('the sound starts once per use after the delay, including instant repeats', async () => {
  const heard = []
  const cast = await abilityCast(['human'], await loadMiniature('orbit'), race => heard.push(race))
  cast.clock.start(.85)
  cast.clock.update(.8, false)
  assert.deepEqual(heard, [])
  cast.clock.update(.1, false)
  cast.clock.update(.2, false)
  assert.deepEqual(heard, ['human'])
  cast.trigger('human', false)
  cast.clock.update(.01, false)
  cast.trigger('human', true)
  cast.clock.update(1, true)
  assert.deepEqual(heard, ['human', 'human', 'human'])
  cast.dispose()
})

test('the overlay leaves the board render target and background intact', async () => {
  const cast = await abilityCast(['human'], await loadMiniature('orbit'))
  const board = {}
  let current = board
  const color = new Color(0x135792)
  let alpha = .9
  const passes = []
  const renderer = {
    autoClear: true,
    getDrawingBufferSize: size => size.set(720, 1280),
    getRenderTarget: () => current,
    setRenderTarget: target => { current = target },
    getClearColor: dest => dest.copy(color),
    getClearAlpha: () => alpha,
    setClearColor(value, opacity) { color.set(value); alpha = opacity },
    render() { passes.push([current === board, this.autoClear]) },
  }
  for (const t of [-.1, 0, .45, 1]) cast.render(renderer, t)
  assert.deepEqual(passes, [[false, true], [true, false]])
  assert.equal(renderer.autoClear, true)
  assert.equal(color.getHex(), 0x135792)
  assert.equal(alpha, .9)
  assert.equal(current, board)
  cast.dispose()
})
