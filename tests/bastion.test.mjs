import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadAsset } from './loadMiniature.mjs'
import { Box3, Raycaster, Vector3 } from 'three'

test('both lower Bastion plates cover the mechanism above their hinges', async () => {
  const { scene } = await loadAsset('bastion')
  scene.updateMatrixWorld()
  for (const sign of [-1, 1]) {
    for (const height of [0.16, 0.2, 0.25, 0.3, 0.33]) {
      const center = sign * (0.077 + height * 0.18)
      for (const offset of [-0.014, 0, 0.014]) {
        const ray = new Raycaster(new Vector3(center + offset, height, -1), new Vector3(0, 0, 1))
        const hit = ray.intersectObject(scene)[0]
        assert.ok(hit && hit.point.z < -0.18, `gap at ${center + offset}, ${height}`)
      }
    }
  }
})

test('Bastion stays grounded and presents its armour to the protected direction', async () => {
  const { scene } = await loadAsset('bastion')
  const center = new Vector3(0, 0.34, 0)
  for (const [facing, [x, z]] of [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ].entries()) {
    scene.rotation.y = (-facing * Math.PI) / 2
    scene.updateMatrixWorld()
    const box = new Box3().setFromObject(scene, true)
    assert.ok(Math.abs(box.min.y) < 1e-5)
    for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
    const front = new Vector3(x, 0, z)
    const ray = new Raycaster(center.clone().add(front), front.clone().negate())
    const first = ray.intersectObject(scene)[0]
    assert.equal(first.object.name, 'BastionHousingCeramic')
    assert.ok(first.point.dot(front) > 0.18)
  }
})
