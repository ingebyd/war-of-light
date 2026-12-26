import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Raycaster } from 'three'
import { loadAsset } from './loadMiniature.mjs'
import { prepareMaw, mawImpact } from '../src/maw.ts'
import { fracture, variation } from '../src/fracture.ts'
const { scene } = await loadAsset('maw')

test('Maw fronts the beam in all orientations and stays in its cell throughout a block', () => {
  const model = scene.clone()
  prepareMaw(model)
  const impact = mawImpact(model)
  for (const [facing, [x, z]] of [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ].entries()) {
    model.rotation.y = (-facing * Math.PI) / 2
    const ray = new Raycaster(new Vector3(x, 0.34, z), new Vector3(-x, 0, -z))
    for (const time of [0, 0.18, 0.48, 0.89]) {
      impact(time)
      model.updateMatrixWorld()
      const box = new Box3().setFromObject(model, true)
      assert.ok(Math.abs(box.min.y) < 0.002)
      for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
      const hit = ray.intersectObject(model)[0]
      assert.ok(hit.distance < 0.85 && /Rampart|Tusks/.test(hit.object.name))
    }
  }
})

test('Maw closes and cools independently of the other shield, even when cancelled', () => {
  const a = scene.clone(),
    b = scene.clone()
  prepareMaw(a)
  prepareMaw(b)
  const sample = mawImpact(a)
  const jaw = a.getObjectByName('Mandible')
  const heat = (m) => m.getObjectByName('TusksCeramic').material.emissive.r
  assert.ok(!scene.getObjectByName('RampartLights')?.isMesh)
  const glow = (m) => m.getObjectByName('JawCeramic').material.emissive.r
  for (const end of [0, 0.89]) {
    sample(0.18)
    assert.ok(jaw.rotation.x > 0.15 && heat(a) > 1 && glow(a) > glow(b))
    assert.equal(heat(b), 0)
    assert.equal(Math.abs(b.getObjectByName('Mandible').rotation.x), 0)
    sample(end)
    assert.equal(heat(a), 0)
    assert.equal(jaw.rotation.x, 0)
    assert.equal(glow(a), glow(b))
  }
})
test('Maw breaks into plates, braces and teeth for side and rear hits', () => {
  for (const dir of [new Vector3(1, 0, 0), new Vector3(0, 0, -1)]) {
    const pieces = fracture(scene.clone(), dir, variation('maw'))
    pieces.update(0.5)
    for (const name of ['Incisor51', 'Brace1', 'Cheek-1', 'Brow', 'Chin']) {
      const part = pieces.root.getObjectByName(name)
      assert.ok(part.position.toArray().every(Number.isFinite))
    }
    pieces.dispose()
  }
})
