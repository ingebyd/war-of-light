import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Box3, Texture, Vector3 } from 'three'
import { ashKnot, boundRoles } from '../src/ashKnot.ts'
import { armyTypes } from '../src/armyRaces.ts'
import { loadMiniature } from './loadMiniature.mjs'

test('every knot wraps the body inside one tile and returns to its original shape after release', () => {
  assert.deepEqual(boundRoles, ['mirror', 'prism', 'shield'])
  for (const race of armyTypes) for (const role of boundRoles) {
    const { root, sample } = ashKnot(race, role, new Texture())
    const wood = root.children.find(o => o.castShadow)
    const position = wood.geometry.attributes.position
    const original = position.array.slice()
    for (const t of [1, .65, .27, 0, .5, .89, 1]) {
      sample(t, 2*t)
      assert.equal(root.visible, t !== 0)
      for (const angle of [0, role === 'shield' ? Math.PI : .75*Math.PI]) {
        root.rotation.y = angle
        const { min, max } = new Box3().setFromObject(root, true)
        assert.ok(Math.max(max.x, -min.x, max.z, -min.z) < .5, race + ' ' + role)
        if (t === 1) assert.ok(max.y > .35)
      }
      if (!t) assert.equal(position.getX(0), position.getX(1))
      if (t === .5) assert.notDeepEqual(position.array, original)
    }
    assert.deepEqual(position.array, original)
    assert.equal(sample(1, 5), false, 'idle glow does not invalidate the shadow map')
  }
})

test('the beam reaches the centre of the mirror from both incident directions', () => {
  for (const race of armyTypes) for (const role of ['mirror', 'prism']) {
    const { root, sample } = ashKnot(race, role, new Texture())
    sample(1, 0)
    const wood = root.children.find(o => o.castShadow)
    const points = wood.geometry.attributes.position
    for (let i = 0; i < points.count; i++) {
      if (Math.abs(points.getY(i)-.34) > .019) continue
      const distance = Math.abs(Math.abs(points.getX(i)) - Math.abs(points.getZ(i))) / Math.SQRT2
      assert.ok(distance > .019, race + ' ' + role + ' at ' + new Vector3().fromBufferAttribute(points, i).toArray())
    }
  }
})

test('the binding clears the swept volume of both ratchet pinions and its toothed rim', async () => {
  const model = await loadMiniature('ratchet')
  model.rotation.y = -.75*Math.PI
  model.updateMatrixWorld()
  const { root, sample } = ashKnot('orc', 'prism', new Texture())
  const points = root.children.find(o => o.castShadow).geometry.attributes.position
  const v = new Vector3()
  for (const name of ['PinionLeft', 'PinionRight', 'ToothedRim']) {
    const gear = model.getObjectByName(name)
    const center = gear.getWorldPosition(new Vector3())
    const box = new Box3().setFromObject(gear, true)
    let reach = 0
    gear.traverse(part => {
      if (!part.isMesh) return
      const vertices = part.geometry.attributes.position
      for (let i = 0; i < vertices.count; i++) {
        v.fromBufferAttribute(vertices, i).applyMatrix4(part.matrixWorld)
        reach = Math.max(reach, Math.hypot(v.x-center.x, v.y-center.y))
      }
    })
    for (const t of [.25, .5, .75, 1]) {
      sample(t, 0)
      for (let i = 0; i < points.count; i++) {
        v.fromBufferAttribute(points, i)
        if (v.z < box.min.z || v.z > box.max.z) continue
        assert.ok(Math.hypot(v.x-center.x, v.y-center.y) > reach, name + ' at ' + v.toArray())
      }
    }
  }
})
