import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4, Scene, Vector3 } from 'three'
import { installFoundryModels } from '../src/foundryModels.ts'
import { size } from '../src/optics.ts'
import { loadMiniature } from './loadMiniature.mjs'

const [jaw, armour, winch] = await Promise.all(
  ['jaw', 'armour', 'winch'].map(async (id) => (await loadMiniature('foundry-' + id)).children[0]),
)

test('the foundry faces outwards on all four sides and keeps the grid clear', () => {
  const scene = new Scene()
  const drive = installFoundryModels(scene, { jaw, armour, winch })
  for (const [part, count] of [[jaw, 4], [armour, 16]]) {
    const batch = scene.getObjectByName(part.name)
    assert.ok(batch.isInstancedMesh && batch.geometry.index && batch.material.map)
    assert.equal(batch.count, count)
    const m = new Matrix4()
    const sides = new Set()
    for (let i = 0; i < count; i++) {
      batch.getMatrixAt(i, m)
      const normal = new Vector3(0, 0, 1).transformDirection(m)
      const box = batch.geometry.boundingBox.clone().applyMatrix4(m)
      assert.ok(box.getCenter(new Vector3()).dot(normal) > size / 2)
      assert.ok(box.max.y < 0.04 && box.min.y > -0.9)
      sides.add(normal.toArray().map(Math.round).join())
    }
    assert.equal(sides.size, 4)
  }
  const gears = []
  scene.traverse((node) => { if (node.name === 'cog') gears.push(node) })
  assert.equal(gears.length, 4)
  drive(2)
  for (const gear of gears) {
    assert.notEqual(gear.rotation.y, 0)
    assert.ok(gear.parent.geometry === winch.geometry && gear.geometry !== winch.geometry)
    const center = gear.getWorldPosition(new Vector3())
    assert.ok(Math.min(Math.abs(center.x), Math.abs(center.z)) > size / 2)
    assert.ok(Math.abs(gear.parent.rotation.y - Math.PI / 4) < 1e-6)
  }
})

test('a missing boiler does not remove the other foundry parts', () => {
  const scene = new Scene()
  installFoundryModels(scene, { jaw, armour, winch: null })(1)
  assert.equal(scene.getObjectByName(armour.name).count, 16)
  assert.equal(scene.getObjectByName(jaw.name).count, 4)
})
