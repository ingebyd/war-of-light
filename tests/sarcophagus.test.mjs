import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Scene, Vector3 } from 'three'
import { loadMiniature as load } from './loadMiniature.mjs'
import { face, motion } from '../src/motion.ts'
import { fracture, variation } from '../src/fracture.ts'
import { sealImpact } from '../src/seal.ts'
import { spiritTransfer } from '../src/spiritTransfer.ts'
import { clawBounds } from './graspBounds.mjs'

const [shield, bat, hand] = await Promise.all(['sarcophagus', 'night-bat', 'grasp'].map(load))
shield.userData.sarcophagus = true
bat.userData.portal = 'bat'

test('The slab leans back between upright supports and the amethyst stays at beam height', () => {
  const lid = shield.getObjectByName('Lid')
  const top = lid.localToWorld(new Vector3(0, 0.69, 0))
  const base = lid.localToWorld(new Vector3())
  assert.ok(top.z - base.z > 0.09 && top.z - base.z < 0.11)
  for (const name of ['Lid', 'Brace0', 'Brace1']) {
    const part = shield.getObjectByName(name)
    const bounds = new Box3().setFromObject(part, true)
    assert.ok(Math.abs(bounds.min.y) < 0.0001)
    if (part !== lid) assert.ok(part.getWorldDirection(new Vector3()).y === 0)
  }
  const face = shield.getObjectByName('Amethyst').localToWorld(new Vector3(0, 0, 0.183))
  assert.ok(Math.abs(face.y - 0.34) < 1e-5)
})

test('Sarcophagus turns inside one square and presents the seal only to the front', () => {
  const model = shield.clone()
  for (let i = 0; i < 4; i++) {
    face(model, -i * Math.PI / 2)
    model.updateMatrixWorld(true)
    for (const [x, z] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
      const from = new Vector3(x, 0, z).applyAxisAngle(new Vector3(0, 1, 0), model.rotation.y)
      const ray = new Raycaster(from.clone().setY(0.34), from.negate())
      const hit = ray.intersectObject(model)[0]
      assert.ok(hit)
      assert.equal(hit.object.name === 'Amethyst', z === -1)
    }
    const turn = motion(model, 'shield', 'right', new Vector3())
    for (let frame = 0; frame <= 8; frame++) {
      turn.sample(frame / 8)
      const box = new Box3().setFromObject(model, true)
      assert.ok(Math.abs(box.min.y) < 0.001)
      for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
    }
  }
})

test('Absorption wakes only the hit skull and resets the seal, eyes and chains', () => {
  const model = shield.clone()
  const animate = sealImpact(model)
  const part = name => model.getObjectByName(name)
  animate(0.24)
  assert.ok(part('Seal').position.z < 0)
  assert.ok(part('Chain1').scale.z < 1)
  assert.ok(part('Skull').rotation.x < 0)
  assert.ok(part('Embers').material.emissive.b > 1)
  assert.equal(shield.getObjectByName('Embers').material.emissive.b, 0)
  for (const time of [0.89, 0]) {
    animate(time)
    assert.equal(Math.abs(part('Seal').position.z), 0)
    assert.equal(part('Chain1').scale.z, 1)
    assert.equal(Math.abs(part('Skull').rotation.x), 0)
    assert.equal(part('Embers').material.emissive.b, 0)
    assert.equal(part('Amethyst').material.emissive.b, 0)
  }
})

test('The seal remains attached on a rear fall and comes loose on a lateral split', () => {
  for (const rear of [true, false]) {
    const dir = rear ? new Vector3(0, 0, -1) : new Vector3(1, 0, 0)
    const parts = fracture(shield, dir, variation('seal'))
    parts.update(0.72)
    const find = name => parts.root.getObjectByName(name)
    if (rear) {
      assert.ok(find('Fan').rotation.x < -1.4)
      assert.equal(find('Seal'), undefined)
    } else {
      assert.ok(find('Leaf-1').rotation.z < -1.4 && find('Leaf1').rotation.z < -1.4)
      assert.ok(find('Seal') && find('Chain0') && find('Skull'))
    }
    parts.dispose()
  }
})

for (const swap of [false, true]) {
  test('Overhand transfer of the shield ' + (swap ? 'with the bat' : 'alone'), () => {
    const scene = new Scene()
    const model = shield.clone()
    const other = swap ? bat.clone() : undefined
    const end = new Vector3(1, 0, swap ? -1 : 0)
    other?.position.copy(end)
    const path = swap ? spiritTransfer(scene, hand, other, model.position.clone(), model)
      : spiritTransfer(scene, hand, model, end)
    path.sample(0.28)
    const arms = scene.children.filter(obj => obj.getObjectByName('Grasp'))
    assert.equal(arms.length, swap ? 2 : 1)
    const grip = arms.at(-1)
    scene.updateMatrixWorld(true)
    assert.ok(new Box3().setFromObject(grip, true).max.y > 0.69)
    assert.ok(clawBounds(grip, 1).min.y < 0.61)
    path.sample(0.5)
    scene.updateMatrixWorld(true)
    for (const part of [model, other, ...arms].filter(Boolean))
      assert.ok(new Box3().setFromObject(part, true).max.y < 0)
    path.sample(1)
    assert.ok(model.position.equals(end))
    if (swap) assert.equal(other.position.length(), 0)
    path.dispose()
    assert.equal(scene.children.length, 0)
  })
}
