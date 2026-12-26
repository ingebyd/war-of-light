import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AnimationMixer, Box3, Vector3 } from 'three'
import { loadAsset } from './loadMiniature.mjs'
import { fracture, variation } from '../src/fracture.ts'

const { scene, animations } = await loadAsset('smelter')

test('Smelter clears adjacent squares and the crane seats below the flag', () => {
  const bounds = new Box3().setFromObject(scene, true)
  for (const key of ['x', 'z'])
    assert.ok(bounds.min[key] >= -0.5 && bounds.max[key] <= 0.5, JSON.stringify(bounds))
  assert.ok(Math.abs(bounds.min.y) < 1e-6, JSON.stringify(bounds))
  assert.ok(bounds.max.y < 1.1)
  const lift = scene.getObjectByName('LiftSocket').getWorldPosition(new Vector3())
  assert.ok(lift.y > 0.93 && lift.y < bounds.max.y)
  assert.ok(Math.hypot(lift.x, lift.z) < 0.01)
  const mouths = [0, 1, 2].map((i) => scene.getObjectByName('Exhaust' + i).getWorldPosition(new Vector3()))
  assert.ok(mouths[0].y > 0.65 && mouths[1].y > mouths[0].y && mouths[2].y > mouths[1].y)
})

test('Smelter pinion counter-rotates twice per flywheel revolution and loops cleanly', () => {
  const model = scene.clone()
  const mixer = new AnimationMixer(model)
  const clip = animations.find((a) => a.name === 'Mill')
  mixer.clipAction(clip).play()
  mixer.setTime(0)
  const rotors = ['Flywheel', 'Pinion'].map((n) => model.getObjectByName(n))
  const start = rotors.map((r) => r.quaternion.clone())
  mixer.setTime(1)
  for (const [i, r] of rotors.entries()) {
    const delta = start[i].clone().invert().multiply(r.quaternion)
    assert.ok(Math.abs(2 * Math.atan2(delta.y, delta.w) - Math.PI * (i ? -0.25 : 0.125)) < 1e-6)
  }
  mixer.setTime(clip.duration)
  rotors.forEach((r, i) => assert.ok(r.quaternion.angleTo(start[i]) < 0.001))
})

test('Smelter keeps weathering coordinates and breaks into independent sections at the citadel flash', () => {
  const hit = fracture(scene, new Vector3(0, 0, 1), variation('forge'))
  const stack = hit.root.getObjectByName('Stack2')
  const gate = hit.root.getObjectByName('Portcullis')
  const initial = stack.position.clone()
  const mesh = stack.children[0]
  assert.equal(mesh.geometry.attributes.uv.count, mesh.geometry.attributes.position.count)
  assert.ok(mesh.material.map?.isTexture)
  assert.equal(mesh.material.map, scene.getObjectByName('FortressCeramic').material.map)
  assert.ok(Math.abs(mesh.scale.y - 0.001) < 1e-6)
  hit.update(0.4)
  assert.ok(stack.position.equals(initial))
  hit.update(1.27)
  assert.ok(stack.position.distanceTo(initial) > 0.1)
  assert.ok(gate.scale.x === 1 && gate.rotation.x !== 0)
  hit.update(2.85)
  assert.equal(stack.scale.x, 0)
  hit.dispose()
})
