import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { loadAsset } from './loadMiniature.mjs'

const { scene, animations } = await loadAsset('crucible')
test('Crucible stays in its square with its beam anchored just outside the glass', () => {
  const model = scene.clone()
  const lens = model.getObjectByName('CrucibleLens')
  const marker = model.getObjectByName('BeamOrigin')
  for (const [i, [x, z]] of [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ].entries()) {
    model.rotation.y = (-i * Math.PI) / 2
    model.updateMatrixWorld()
    const bounds = new Box3().setFromObject(model, true)
    for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] >= -0.5 && bounds.max[axis] <= 0.5)
    assert.ok(Math.abs(bounds.min.y) < 1e-6)
    const front = new Vector3(x, 0, z)
    const start = marker.getWorldPosition(new Vector3())
    assert.ok(start.distanceTo(new Vector3(0.473 * x, 0.426, 0.473 * z)) < 1e-5)
    assert.ok(bounds.getSize(new Vector3()).dot(front.clone().multiply(front)) > 0.94)
    const glass = new Box3().setFromObject(lens, true)
    const offset =
      start.dot(front) -
      glass.getCenter(new Vector3()).dot(front) -
      Math.abs(glass.getSize(new Vector3()).dot(front)) * 0.5
    assert.ok(offset > 0 && offset < 0.004)
  }
})

test('six gears turn in mesh and the exhaust outlets clear the arched jacket', () => {
  const model = scene.clone()
  const mixer = new AnimationMixer(model)
  const clip = animations.find((a) => a.name === 'Drive')
  mixer.clipAction(clip).play()
  mixer.setTime(0)
  const initial = clip.tracks.map((track) =>
    model.getObjectByName(track.name.split('.')[0]).quaternion.clone(),
  )
  assert.equal(initial.length, 6)
  mixer.setTime(0.5)
  for (const [i, track] of clip.tracks.entries()) {
    const current = model.getObjectByName(track.name.split('.')[0]).quaternion
    const delta = initial[i].invert().multiply(current)
    const angle = Math.atan2(delta.z, delta.w) * 2
    assert.ok(Math.abs(angle - ((i < 3 ? -1 : 1) * [1, -2, -3][i % 3] * Math.PI) / 18) < 1e-5)
  }
  for (const name of ['Exhaust0', 'Exhaust1'])
    assert.ok(model.getObjectByName(name).getWorldPosition(new Vector3()).y > 0.84)
})

test('Crucible shares one weathered atlas across the stationary base and rotating housing', () => {
  const atlas = scene.getObjectByName('BearingCeramic').material.map
  assert.ok(atlas?.isTexture)
  for (const name of ['BearingCeramic', 'VesselCeramic', 'JacketCeramic']) {
    const part = scene.getObjectByName(name)
    const { uv, position } = part.geometry.attributes
    assert.equal(part.material.map, atlas)
    assert.equal(uv.count, position.count)
    assert.ok(uv.array.every((c) => c >= 0 && c <= 1))
  }
  assert.ok(scene.getObjectByName('VesselLights').isMesh)
  assert.ok(!scene.getObjectByName('JacketLights')?.isMesh)
})
