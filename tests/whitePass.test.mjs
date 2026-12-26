import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4, Scene, Vector3 } from 'three'
import { loadMiniature } from './loadMiniature.mjs'
import { size } from '../src/optics.ts'
import { brazierOffset, installPassModels } from '../src/passModels.ts'
import { bandStrip, passLabel } from '../src/passBand.ts'

const [beacon, arcade] = await Promise.all(
  ['pass-beacon', 'pass-arcade'].map(async (name) => (await loadMiniature(name)).children[0]),
)

test('White Pass labels face outwards and agree with the same cells on opposite sides', () => {
  const bands = ['ABCDEFGHIJ', '12345678910', 'JIHGFEDCBA', '10987654321']
  for (const [side, expected] of bands.entries()) {
    assert.equal(Array.from({ length: size }, (_, i) => passLabel(side, i)).join(''), expected)
    const { uv } = bandStrip(side).attributes
    for (let i = 0; i < uv.count; i++) {
      assert.equal(Math.floor((1 - uv.getY(i)) * 4), side)
    }
  }
})

test('The beacon atlas preserves surface detail along every triangle edge', () => {
  const { index, attributes: { position, uv } } = beacon.geometry
  const delta = (a, b, attr) => Math.hypot(attr.getX(a) - attr.getX(b), attr.getY(a) - attr.getY(b),
    attr.itemSize === 3 ? attr.getZ(a) - attr.getZ(b) : 0)
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i)
    const b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
    const length = delta(a, b, position)
    const mapped = delta(a, b, uv)
    assert.ok(mapped >= length * 0.14 - 1e-6 && mapped <= length * 0.32 + 1e-6)
  }
})

test('White Pass keeps four fires aligned with their bowls and the arches below the playing surface', () => {
  const scene = new Scene()
  installPassModels(scene, { beacon, arcade })
  assert.equal(scene.children.length, 2)
  const corners = new Set()
  const panels = new Set()
  const matrix = new Matrix4()
  for (const batch of scene.children) {
    assert.ok(batch.isInstancedMesh && batch.geometry.index && batch.material.map)
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, matrix)
      const bounds = batch.geometry.boundingBox.clone().applyMatrix4(matrix)
      const center = bounds.getCenter(new Vector3())
      if (batch.geometry === beacon.geometry) {
        for (const x of [center.x, center.z]) assert.ok(Math.abs(Math.abs(x) - brazierOffset) < 1e-5)
        assert.ok(bounds.min.y < 0 && bounds.max.y > 0.39)
        corners.add([Math.sign(center.x), Math.sign(center.z)].join())
      } else {
        assert.ok(bounds.max.y < 0.03)
        assert.ok(Math.max(Math.abs(center.x), Math.abs(center.z)) > size / 2)
        panels.add([center.x.toFixed(3), center.z.toFixed(3)].join())
      }
    }
  }
  assert.equal(corners.size, 4)
  assert.equal(panels.size, 32)
})

test('White Pass decorations can load independently', () => {
  for (const part of [beacon, arcade]) {
    const scene = new Scene()
    installPassModels(scene, { beacon: part === beacon ? part : null, arcade: part === arcade ? part : null })
    assert.equal(scene.children.length, 1)
    assert.equal(scene.children[0].geometry, part.geometry)
  }
})
