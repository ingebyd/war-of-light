import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadMiniature as load } from './loadMiniature.mjs'
import { Vector3, Box3 } from 'three'
import { fracture, variation, impactSide, splitModel } from '../src/fracture.ts'

const left = new Vector3(1, 0, 0),
  rear = new Vector3(0, 0, -1)

test('impact side follows the final orientation on a turn or swap', () => {
  for (let i = 0; i < 4; i++) {
    const yaw = (-i * Math.PI) / 2
    for (const [label, x, z] of [
      ['left', 1, 0],
      ['right', -1, 0],
      ['front', 0, 1],
      ['rear', 0, -1],
    ]) {
      assert.equal(impactSide(new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), yaw), yaw), label)
    }
  }
})

test('all exported ranges are triangles and preserve the intact geometry', async () => {
  for (const name of ['bastion', 'axis']) {
    const model = await load(name)
    let original = 0,
      fragments = 0
    model.traverse((child) => {
      if (!child.isMesh || child.name === 'Reflector') return
      const counts = child.userData.sections.map(([, n]) => n)
      assert.ok(counts.every((n) => n > 0 && n % 3 === 0))
      assert.equal(
        counts.reduce((a, b) => a + b),
        child.geometry.index.count,
      )
      original += child.geometry.index.count
    })
    for (const obj of splitModel(model, false).values())
      obj.traverse((child) => {
        if (child.isMesh) fragments += child.geometry.attributes.position.count
      })
    assert.equal(fragments, original)
  }
})

test('side strikes peel from opposite edges, a rear strike topples a single fan', async () => {
  const model = await load('bastion')
  for (const sign of [-1, 1]) {
    const hit = fracture(model, left.clone().multiplyScalar(sign), variation('test'))
    hit.update(0.23)
    assert.ok(Math.abs(hit.root.getObjectByName('Leaf' + -3 * sign).rotation.z) > 0.01)
    assert.equal(hit.root.getObjectByName('Leaf' + 3 * sign).rotation.z, 0)
    hit.dispose()
  }
  const hit = fracture(model, rear, variation('test'))
  hit.update(0.8)
  assert.ok(hit.root.getObjectByName('Fan').rotation.x < -1.4)
  hit.dispose()
})

test('debris is grounded, repeatable across frame rates and independent of source meshes', async () => {
  for (const name of ['bastion', 'axis', 'orbit', 'fang', 'moon-dew']) {
    const model = await load(name)
    model.position.set(-1.5, 0, 3.5)
    model.rotation.y = -Math.PI / 2
    const multi = fracture(model, left, variation('game:12'))
    const single = fracture(model, left, variation('game:12'))
    if (name === 'axis' || name === 'fang' || name === 'moon-dew')
      assert.equal(multi.root.children.filter((p) => p.name.startsWith('Shard')).length, 24)
    const time = name === 'orbit' ? 1.62 : 0.84
    for (let i = 0; i < 28; i++) multi.update((time * i) / 28)
    multi.update(time)
    single.update(time)
    const transforms = (hit) =>
      hit.root.children.map((c) => [c.position.toArray(), c.quaternion.toArray(), c.scale.toArray()])
    assert.deepEqual(transforms(multi), transforms(single))
    assert.ok(new Box3().setFromObject(multi.root, true).min.y >= -1e-5, name)
    multi.dispose()
    single.dispose()
    assert.ok(model.visible)
  }
})
