import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadAsset } from './loadMiniature.mjs'
import { AnimationMixer, Box3 } from 'three'

test('Orbit stays inside one square throughout its idle cycle', async () => {
  const { scene, animations } = await loadAsset('orbit')
  const model = scene.clone()
  assert.ok(model.getObjectByName('Nucleus')?.isMesh)
  const idle = animations[0]
  const mixer = new AnimationMixer(model)
  mixer.clipAction(idle).play()
  const ring = model.getObjectByName('Azure')
  const start = ring.quaternion.clone()
  const bounds = new Box3()
  for (let i = 0; i <= 144; i++) {
    mixer.setTime((idle.duration * i) / 144)
    if (i === 18) assert.ok(start.angleTo(ring.quaternion) > 1)
    bounds.expandByObject(model, true)
  }
  assert.ok(start.angleTo(ring.quaternion) < 0.001)
  for (const axis of ['x', 'z']) {
    assert.ok(bounds.min[axis] >= -0.5 && bounds.max[axis] <= 0.5)
  }
  assert.ok(Math.abs(bounds.min.y) < 0.001 && bounds.max.y < 1.1)
})
