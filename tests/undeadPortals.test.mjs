import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Scene, Vector3 } from 'three'
import { loadMiniature as load } from './loadMiniature.mjs'
import { face, motion } from '../src/motion.ts'
import { spiritTransfer } from '../src/spiritTransfer.ts'
import { clawBounds } from './graspBounds.mjs'

const [hand, bat, grasp] = await Promise.all(['dead-hand', 'night-bat', 'grasp'].map(load))
hand.userData.portal = 'hand'
bat.userData.portal = 'bat'

for (const [role, template] of [['mirror', hand], ['prism', bat]]) {
  test(role + ' clears the beam at every facing and keeps the correct sides active', () => {
    const model = template.clone()
    for (let i = 0; i < 4; i++) {
      face(model, -i * Math.PI / 2)
      const turn = motion(model, role, 'right', new Vector3())
      for (let frame = 0; frame <= 8; frame++) {
        turn.sample(frame / 8)
        const box = new Box3().setFromObject(model, true)
        assert.ok(Math.abs(box.min.y) < 0.001)
        for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
      }
      face(model, -i * Math.PI / 2)
      model.updateMatrixWorld(true)
      for (const [x, z] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) {
        const from = new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), model.rotation.y)
        const ray = new Raycaster(from.clone().setY(0.34), from.negate())
        const hit = ray.intersectObject(model)[0]
        assert.ok(hit)
        if (role === 'prism' || x - z > 0) {
          assert.equal(hit.object.name, 'Gateway')
          assert.ok(hit.point.distanceTo(new Vector3(0, 0.34, 0)) < 1e-6)
        } else assert.equal(hit.object.name, 'Reliquary')
      }
    }
  })
}

for (const swap of [false, true]) {
  test((swap ? 'Swap' : 'Step') + ' uses one overhand grasp per piece, submerges it and releases it', () => {
    const scene = new Scene()
    const model = (swap ? bat : hand).clone()
    const other = swap ? hand.clone() : undefined
    const end = new Vector3(1, 0, swap ? 1 : 0)
    other?.position.copy(end)
    const path = spiritTransfer(scene, grasp, model, end, other)
    const arms = scene.children.filter((item) => item.getObjectByName('Grasp'))
    assert.equal(arms.length, swap ? 2 : 1)
    path.sample(0.28)
    scene.updateMatrixWorld(true)
    const arm = arms[0]
    const palm = arm.getObjectByName('Palm')
    assert.ok(palm.isSkinnedMesh && palm.material.map)
    assert.equal(palm.skeleton.bones.length, 16)
    assert.notEqual(palm.skeleton, grasp.getObjectByName('Palm').skeleton)
    if (swap) assert.notEqual(palm.skeleton, arms[1].getObjectByName('Palm').skeleton)
    assert.ok(new Box3().setFromObject(arm, true).max.y > new Box3().setFromObject(model, true).max.y)
    for (let i = 0; i < 4; i++) {
      const hook = clawBounds(arm, i)
      assert.ok(hook.min.y < 0.61 && hook.max.y > 0.65)
    }
    path.sample(0.5)
    scene.updateMatrixWorld(true)
    for (const part of [model, other, ...arms].filter(Boolean))
      assert.ok(new Box3().setFromObject(part, true).max.y < 0)
    path.sample(1)
    assert.ok(model.position.equals(end))
    if (other) assert.equal(other.position.length(), 0)
    path.dispose()
    assert.equal(scene.children.length, 0)
  })
}
