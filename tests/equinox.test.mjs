import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadAsset } from './loadMiniature.mjs'
import { AnimationMixer, Box3, Quaternion, Raycaster, Vector3 } from 'three'
import { motion } from '../src/motion.ts'

const { scene, animations } = await loadAsset('equinox')
const clip = animations.find((c) => c.name === 'Alignment')

test('Equinox aligns the rings around one stationary crystal within a single tile', () => {
  const model = scene.clone()
  const mixer = new AnimationMixer(model)
  mixer.clipAction(clip).play()
  const inner = model.getObjectByName('Epicycle')
  const meridian = model.getObjectByName('Meridian')
  const crystal = model.getObjectByName('Helios')
  assert.ok(crystal.isMesh && crystal.geometry.attributes.position.count > 0)
  assert.ok(model.getObjectByName('Gimbal'))
  const center = crystal.getWorldPosition(new Vector3())
  for (const t of [0, 0.3, 0.7, 1.1, 1.54, 1.95, 2]) {
    mixer.setTime(t)
    const bounds = new Box3().setFromObject(model, true)
    for (const axis of ['x', 'z']) {
      assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
    }
    assert.ok(inner.getWorldPosition(new Vector3()).distanceTo(center) < 1e-6)
    assert.ok(crystal.getWorldPosition(new Vector3()).distanceTo(center) < 1e-6)
    if (t === 1.1) {
      assert.ok(Math.abs(Math.abs(inner.rotation.z) - Math.PI) < 1e-6)
      assert.ok(Math.abs(meridian.rotation.y) < 0.12)
    }
    if (t === 2) assert.ok(Math.abs(meridian.rotation.y - 0.525) < 1e-6)
  }
})

test('Equinox fires from inside the orb, with no barrel or branches in the beam after turning', () => {
  const model = scene.clone()
  const mixer = new AnimationMixer(model)
  mixer.clipAction(clip).play()
  mixer.setTime(1.1)
  const roots = model.getObjectByName('OldYew')
  const fixed = roots.getWorldQuaternion(new Quaternion())
  const orb = model.getObjectByName('Helios')
  const origin = model.getObjectByName('BeamOrigin')
  for (const [x, z] of [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
  ]) {
    const turn = motion(model, 'source', 'left', new Vector3())
    for (const t of [0, 0.5, 1]) {
      turn.sample(t)
      assert.ok(roots.getWorldQuaternion(new Quaternion()).angleTo(fixed) < 1e-6)
    }
    model.updateMatrixWorld()
    const p = origin.getWorldPosition(new Vector3())
    assert.ok(p.distanceTo(orb.getWorldPosition(new Vector3())) < 1e-6)
    const dir = new Vector3(x, 0, z)
    assert.equal(new Raycaster(p, dir, 0.089).intersectObject(model).length, 0)
  }
})
