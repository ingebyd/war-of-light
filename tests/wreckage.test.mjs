import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { wreckage } from '../src/wreckage.ts'

const east = new Vector3(1, 0, 0)
const west = new Vector3(-1, 0, 0)

test('settled debris stays inside the tile, with glass only for destroyed mirrors', () => {
  for (const race of ['human', 'orc', 'elf', 'undead']) {
    for (const role of ['mirror', 'shield', 'core']) {
      const mark = wreckage(race + role, role, race, race, east)
      const geometry = mark.rubble.geometry
      geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox
      assert.ok(min.x > -0.49 && min.z > -0.49 && max.x < 0.49 && max.z < 0.49)
      assert.equal(min.y, 0)
      assert.ok(max.y < 0.12)
      const finishes = geometry.attributes.finishId.array
      assert.equal(finishes.includes(3), role === 'mirror' && race !== 'undead')
      assert.equal(finishes.includes(4), race === 'elf')
      mark.dispose()
    }
  }
})

test('replays keep the debris pattern and reversing the beam rotates it half a turn', () => {
  const make = (dir) => wreckage('room:45', 'mirror', 'orc', 'human', dir)
  const a = make(east),
    b = make(east),
    reverse = make(west)
  const positions = (mark) => mark.rubble.geometry.attributes.position.array
  const soot = (mark) => mark.root.children[0].material.map.image.data
  assert.deepEqual(positions(a), positions(b))
  assert.deepEqual(soot(a), soot(b))
  assert.notDeepEqual(soot(a), soot(reverse))
  const opposite = positions(reverse)
  assert.ok(positions(a).every((v, i) => Math.abs(opposite[i] - (i % 3 === 1 ? v : -v)) < 1e-6))
  for (const mark of [a, b, reverse]) mark.dispose()
})

test('clearing a wreck releases its decal, geometry and materials', () => {
  const mark = wreckage('room:5', 'shield', 'human', 'human', east)
  const [soot, rubble] = mark.root.children
  const resources = [soot.geometry, soot.material, soot.material.map, rubble.geometry, rubble.material]
  let released = 0
  for (const item of resources) item.addEventListener('dispose', () => released++)
  mark.dispose()
  assert.equal(released, resources.length)
})
