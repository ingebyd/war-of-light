import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Box3, Group, Raycaster, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { size } from '../src/optics.ts'

const bytes = await readFile(new URL('../public/art/veil-rim.glb', import.meta.url))
const { scene: rim } = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '',
)
const half = size / 2
const frame = new Group()
for (let i = 0; i < 4; i++) {
  const side = rim.clone()
  side.rotation.y = i * Math.PI / 2
  frame.add(side)
}
frame.updateMatrixWorld(true)

test('The four Necropolis braziers occupy distinct corners outside the playable area', () => {
  const corners = new Set()
  for (const side of frame.children) {
    const bounds = new Box3().setFromObject(side.getObjectByName('Reliquary'), true)
    const center = bounds.getCenter(new Vector3())
    assert.ok(Math.abs(Math.abs(center.x) - (half + 0.28)) < 0.01)
    assert.ok(Math.abs(Math.abs(center.z) - (half + 0.28)) < 0.01)
    assert.ok(bounds.max.y > 0.3)
    corners.add([Math.sign(center.x), Math.sign(center.z)].join())
  }
  assert.equal(corners.size, 4)
  rim.traverse((mesh) => {
    if (!mesh.isMesh) return
    const p = new Vector3()
    const vertices = mesh.geometry.attributes.position
    for (let i = 0; i < vertices.count; i++) {
      p.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld)
      if (p.y >= 0) assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) >= half - 1e-5, mesh.name)
    }
  })
})

test('Every beam can exit the rim and all coordinate labels have space above the trim', () => {
  const ray = new Raycaster()
  for (const side of frame.children) {
    const direction = new Vector3(0, 0, 1).applyQuaternion(side.quaternion)
    for (let i = 0; i < size; i++) {
      const center = i + 0.5 - half
      ray.set(new Vector3(center, 0.34, 0).applyQuaternion(side.quaternion), direction)
      assert.equal(ray.intersectObject(frame).length, 0)
      ray.set(new Vector3(center, 1, half + 0.132).applyQuaternion(side.quaternion), new Vector3(0, -1, 0))
      const hit = ray.intersectObject(frame)[0]
      assert.ok(hit && hit.point.y < 0.037 && hit.point.y >= 0)
    }
  }
})
