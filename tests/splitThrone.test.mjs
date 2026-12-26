import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { loadMiniature as load } from './loadMiniature.mjs'
import { fracture, variation } from '../src/fracture.ts'

const scene = await load('split-throne')
scene.userData.splitThrone = true
scene.updateMatrixWorld(true)

test('The throne fits one cell with wings flaring beyond both facades', () => {
  const bounds = new Box3().setFromObject(scene, true)
  assert.ok(Math.abs(bounds.min.y) < 0.001)
  for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
  for (const side of [0, 1]) {
    const crypt = new Box3().setFromObject(scene.getObjectByName('Crypt' + side), true)
    for (const face of [0, 1]) {
      const wing = new Box3().setFromObject(scene.getObjectByName('Wing' + side + face), true)
      assert.ok(wing.min.y < crypt.max.y && wing.max.y > 0.65)
      assert.ok(side ? wing.max.x > crypt.max.x : wing.min.x < crypt.min.x)
      assert.ok(face ? wing.max.z > crypt.max.z : wing.min.z < crypt.min.z)
    }
  }
})

test('The soul can be hit through either entrance at beam height', () => {
  const nucleus = scene.getObjectByName('Nucleus')
  assert.ok(nucleus.getWorldPosition(new Vector3()).distanceTo(new Vector3(0, 0.34, 0)) < 1e-6)
  for (const sign of [-1, 1]) {
    const ray = new Raycaster(new Vector3(0, 0.34, sign), new Vector3(0, 0, -sign))
    assert.equal(ray.intersectObject(scene)[0]?.object.name, 'Nucleus')
  }
})

test('Chains break in sequence before the towers fall apart and the crypts sink', () => {
  const fx = fracture(scene, new Vector3(0, 0, 1), variation('throne'))
  const pos = (name) => fx.root.getObjectByName(name).position.clone()
  const chains = Array.from({ length: 4 }, (_, i) => pos('Chain' + i))
  const towers = [pos('Tower0'), pos('Tower1')]
  const base = pos('Crypt0')
  for (let i = 0; i < 4; i++) {
    fx.update(0.21 + 0.135 * i)
    chains.forEach((p, j) => assert.equal(p.equals(pos('Chain' + j)), j > i))
    towers.forEach((p, j) => assert.ok(p.equals(pos('Tower' + j))))
  }
  fx.update(1.55)
  assert.ok(pos('Tower0').x < towers[0].x && pos('Tower1').x > towers[1].x)
  assert.ok(pos('Crypt0').y < base.y)
  fx.update(2.65)
  assert.ok(fx.root.children.every((part) => part.scale.length() === 0))
  fx.dispose()
})
