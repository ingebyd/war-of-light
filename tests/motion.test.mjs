import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Group, Quaternion, Vector3, Scene, Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { face, motion, powder, hoist } from '../src/motion.ts'
import { separatePlatform } from '../src/turntable.ts'
import { loadMiniature as model } from './loadMiniature.mjs'

test('a turn always takes the requested quarter circle across north and settles exactly', () => {
  const obj = new Group()
  for (const sign of [-1, 1]) {
    const start = sign === 1 ? 0 : -1.5 * Math.PI
    face(obj, start)
    const path = motion(obj, 'mirror', sign === 1 ? 'left' : 'right', obj.position.clone())
    path.sample(0.5)
    const angle = (obj.rotation.y - start) * sign
    assert.ok(angle > 0.5 && angle < 1.2)
    path.sample(1)
    assert.equal(obj.rotation.y, start + (sign * Math.PI) / 2)
  }
})

test('Fang turns its housing without dragging its outriggers across the snow', async () => {
  const fang = await model('fang')
  const bearing = fang.getObjectByName('Bearing')
  const pane = fang.getObjectByName('Reflector')
  const stationary = bearing.getWorldQuaternion(new Quaternion())
  const normal = pane.getWorldDirection(new Vector3())
  const turn = motion(fang, 'mirror', 'right', new Vector3())
  for (let i = 0; i <= 20; i++) {
    turn.sample(i / 20)
    assert.ok(bearing.getWorldQuaternion(new Quaternion()).angleTo(stationary) < 1e-6)
  }
  assert.ok(Math.abs(normal.dot(pane.getWorldDirection(new Vector3()))) < 1e-6)
})

test('Crucible base remains fixed throughout a turn while the beam follows the housing', async () => {
  const obj = await model('crucible')
  const bearing = obj.getObjectByName('Bearing')
  const emitter = obj.getObjectByName('BeamOrigin')
  const fixed = bearing.getWorldQuaternion(new Quaternion())
  face(obj, -Math.PI)
  const path = motion(obj, 'source', 'right', obj.position.clone())
  for (const t of [0, 0.07, 0.5, 0.85, 1]) {
    path.sample(t)
    assert.ok(bearing.getWorldQuaternion(new Quaternion()).angleTo(fixed) < 1e-6)
    const front = new Vector3(0, 0.426, -0.473).applyQuaternion(obj.quaternion)
    assert.ok(emitter.getWorldPosition(new Vector3()).distanceTo(front) < 1e-5)
  }
  assert.ok(emitter.getWorldPosition(new Vector3()).x < -0.45)
})

test('Cyclops splits at the race and only the upper half turns', async () => {
  const glb = await readFile(new URL('../public/art/cyclops-smart-p2.glb', import.meta.url))
  const end = 20 + glb.readUInt32LE(12)
  const gltf = JSON.parse(glb.toString('utf8', 20, end))
  // Skip the image decoder in Node while retaining the original positions, normals and UVs.
  delete gltf.materials[0].pbrMetallicRoughness.baseColorTexture
  glb.write(JSON.stringify(gltf).padEnd(end - 20), 20, end - 20)
  const { scene } = await new GLTFLoader().parseAsync(
    glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length),
    '',
  )
  const { base, upper } = separatePlatform(scene.children[0].geometry, 0.141)
  base.computeBoundingBox()
  upper.computeBoundingBox()
  assert.ok(base.attributes.position.count > 0 && upper.attributes.position.count > 0)
  assert.ok(Math.abs(base.boundingBox.max.y - 0.141) < 1e-6)
  assert.equal(base.boundingBox.max.y, upper.boundingBox.min.y)
  const platform = new Group()
  platform.name = 'Bearing'
  scene.add(platform)
  const path = motion(scene, 'source', 'right', new Vector3())
  for (const t of [0, 0.3, 0.58, 0.91, 1]) {
    path.sample(t)
    assert.ok(platform.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion()) < 1e-6)
  }
  assert.equal(scene.rotation.y, -Math.PI / 2)
})

test('a diagonal transfer clears the surrounding squares and keeps the original orientation', () => {
  const obj = new Group()
  face(obj, -1.5 * Math.PI)
  const original = obj.quaternion.clone()
  const target = new Vector3(-1, 0, 1)
  const path = motion(obj, 'core', 'step', target)
  assert.ok(path.seconds > motion(obj, 'core', 'step', new Vector3(0, 0, 1)).seconds)
  for (let i = 0; i <= 100; i++) {
    const t = i / 100
    path.sample(t)
    if (obj.position.y > 0) assert.equal(hoist(t).cable, 1)
    if (obj.position.x < -0.01 && obj.position.x > -0.99) assert.ok(obj.position.y > 1.09)
    assert.ok(obj.quaternion.equals(original))
  }
  path.sample(1)
  assert.ok(obj.position.equals(target))
  assert.ok(obj.quaternion.equals(original))
})

test('Halo clears Bastion during a swap and both land in the opposite squares', async () => {
  const [prism, shield] = await Promise.all([model('halo'), model('bastion')])
  const target = new Vector3(1, 0, 0)
  shield.position.copy(target)
  const path = motion(prism, 'prism', 'swap', target, shield)
  for (let i = 0; i <= 60; i++) {
    path.sample(i / 60)
    assert.equal(prism.position.y, shield.position.y)
    assert.ok(prism.quaternion.equals(shield.quaternion))
    assert.ok(!new Box3().setFromObject(prism).intersectsBox(new Box3().setFromObject(shield)), 'frame ' + i)
  }
  assert.ok(prism.position.equals(target))
  assert.ok(shield.position.equals(new Vector3()))
})

test('snow can be interrupted, reused and cleared on the final frame', () => {
  const scene = new Scene()
  const snow = powder(scene, new Texture())
  const trail = snow.trail(new Vector3(), new Vector3(1, 0, 0), false)
  trail(0.4)
  assert.ok(scene.children[0].visible)
  snow.clear()
  assert.ok(!scene.children[0].visible)
  trail(0.7)
  trail(1)
  assert.ok(!scene.children[0].visible)
  assert.equal(scene.children.length, 1)
})

for (const [name, role] of [
  ['moon-dew', 'mirror'],
  ['twin-leaf', 'prism'],
]) {
  test(name + ' turns with fixed roots, keeping its glass on the beam centre', async () => {
    const obj = await model(name)
    const bearing = obj.getObjectByName('Bearing')
    const pane = obj.getObjectByName('Reflector')
    const start = bearing.getWorldQuaternion(new Quaternion())
    const normal = pane.getWorldDirection(new Vector3())
    const turn = motion(obj, role, 'right', new Vector3())
    const center = new Vector3(0, 0.34, 0)
    for (let i = 0; i <= 16; i++) {
      turn.sample(i / 16)
      assert.ok(bearing.getWorldQuaternion(new Quaternion()).angleTo(start) < 1e-6)
      assert.ok(pane.getWorldPosition(new Vector3()).distanceTo(center) < 1e-6)
      const bounds = new Box3().setFromObject(obj, true)
      for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] >= -0.5 && bounds.max[axis] <= 0.5)
    }
    assert.ok(Math.abs(normal.dot(pane.getWorldDirection(new Vector3()))) < 1e-6)
  })
}
