import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMiniature } from './loadMiniature.mjs'
import { Box3, Vector3, Raycaster } from 'three'
import { prepareRidge, ridgeImpact } from '../src/ridge.ts'
import { fracture, variation } from '../src/fracture.ts'

const scene = await loadMiniature('ridge')

test('Ridge has five separate upright bark panels sharing one painted atlas', () => {
  const atlas = scene.getObjectByName('Slab0').material.map
  assert.ok(atlas)
  let last = -Infinity
  for (let i = -2; i <= 2; i++) {
    const slab = scene.getObjectByName('Slab' + i)
    const { uv, position } = slab.geometry.attributes
    assert.equal(slab.parent.name, 'Leaf' + i)
    assert.equal(slab.material.map, atlas)
    assert.ok(uv.array.every(n => n >= 0 && n <= 1))
    assert.equal(uv.count, position.count)
    const bounds = slab.geometry.boundingBox
    assert.ok(bounds.max.y - bounds.min.y > 400)
    const center = bounds.getCenter(new Vector3()).x
    assert.ok(center > last)
    last = center
  }
})

test('Ridge blocks at the amber in every orientation and stays inside one cell', () => {
  const model = scene.clone()
  prepareRidge(model)
  const impact = ridgeImpact(model)
  for (const [facing, [x, z]] of [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ].entries()) {
    model.rotation.y = (-facing * Math.PI) / 2
    const ray = new Raycaster(new Vector3(x, 0.34, z), new Vector3(-x, 0, -z))
    for (const t of [0, 0.08, 0.38, 0.89]) {
      impact(t)
      model.updateMatrixWorld(true)
      const box = new Box3().setFromObject(model, true)
      assert.ok(box.min.y > -0.025 && box.max.y > 0.55)
      for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
      assert.equal(ray.intersectObject(model)[0].object.name, 'Heartseed')
    }
  }
})

test('A block resets the wall, amber and veins on completion or cancellation, independently per shield', () => {
  const a = scene.clone(),
    b = scene.clone()
  prepareRidge(a)
  prepareRidge(b)
  const impact = ridgeImpact(a)
  const wall = a.getObjectByName('Heartwood')
  const rest = wall.quaternion.clone()
  const intensity = (m) => m.getObjectByName('Heartseed').material.emissiveIntensity
  const age = (m) => m.getObjectByName('SapChannels').material.uniforms.age.value
  for (const t of [0, 0.89]) {
    impact(0.08)
    assert.ok(intensity(a) > intensity(b) && wall.quaternion.angleTo(rest) > 0.02)
    assert.equal(age(b), -1)
    assert.equal(age(a), 0.08)
    impact(t)
    assert.equal(age(a), -1)
    assert.equal(intensity(a), intensity(b))
    assert.ok(wall.quaternion.angleTo(rest) < 0.00001)
  }
})

test('Ridge splits on the flank and topples as one wall on a rear hit', () => {
  const side = fracture(scene.clone(), new Vector3(1, 0, 0), variation('ridge'))
  side.update(0.23)
  assert.ok(side.root.getObjectByName('Leaf-2').rotation.z < 0)
  assert.equal(side.root.getObjectByName('Leaf2').rotation.z, 0)
  side.dispose()
  const rear = fracture(scene.clone(), new Vector3(0, 0, -1), variation('ridge'))
  rear.update(0.8)
  assert.ok(rear.root.getObjectByName('Fan').rotation.x < -1.4)
  rear.dispose()
})
