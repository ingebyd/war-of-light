import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Quaternion, Raycaster, Vector3 } from 'three'
import { loadMiniature as load } from './loadMiniature.mjs'
import { face, motion } from '../src/motion.ts'

const scene = await load('reaper')

test('Reaper rotates inside its cell without lifting or dragging the talons', () => {
  const model = scene.clone()
  const claws = model.getObjectByName('Talons')
  const feet = claws.getWorldQuaternion(new Quaternion())
  for (const kind of ['left', 'right']) {
    const path = motion(model, 'source', kind, new Vector3())
    for (let i = 0; i <= 12; i++) {
      path.sample(i / 12)
      assert.ok(claws.getWorldQuaternion(new Quaternion()).angleTo(feet) < 1e-6)
      const bounds = new Box3().setFromObject(model, true)
      assert.ok(Math.abs(bounds.min.y) < 0.001)
      for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
    }
  }
})

test('Reaper has a clear firing line between the moving jaws in every direction', () => {
  const model = scene.clone()
  const origin = model.getObjectByName('BeamOrigin')
  for (const [i, front] of [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]].entries()) {
    face(model, -i * Math.PI / 2)
    for (const [upper, lower] of [[-0.055, 0.121], [0.07, 0], [0.116, -0.028]]) {
      model.getObjectByName('Cranium').rotation.x = upper
      model.getObjectByName('Mandible').rotation.x = lower
      model.updateMatrixWorld(true)
      const dir = new Vector3(...front)
      const start = origin.getWorldPosition(new Vector3())
      assert.ok(start.distanceTo(dir.clone().multiplyScalar(0.099).setY(0.34)) < 1e-6)
      assert.equal(new Raycaster(start, dir).intersectObject(model).length, 0)
    }
  }
})
