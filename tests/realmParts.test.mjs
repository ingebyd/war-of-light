import { test } from 'node:test'
import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { Box3, Group, Matrix4, Scene, Vector3 } from 'three'
import { frameAssets, frieze, mountCorner } from '../src/realmParts.ts'
import { size } from '../src/optics.ts'
import { battleMusic } from '../web/src/battleMusic.ts'
import { loadMiniature } from './loadMiniature.mjs'

for (const [theme, names] of Object.entries(frameAssets)) {
  test(theme + ' frame meshes load with their atlases and keep all four corner cells clear', async () => {
    const parts = await Promise.all(names.map(loadMiniature))
    for (const part of parts) {
      assert.equal(part.children.length, 1)
      const prop = part.children[0]
      assert.ok(prop.isMesh && prop.material.map)
      assert.ok(prop.geometry.index.count / 3 <= 16000)
    }
    const corner = parts[0].children[0]
    const point = new Vector3()
    const quadrants = new Set()
    for (let i = 0; i < 4; i++) {
      const side = new Group()
      side.rotation.y = i * Math.PI / 2
      const piece = mountCorner(side, corner, theme)
      side.updateMatrixWorld()
      const bounds = new Box3().setFromObject(piece, true)
      assert.ok(bounds.min.y < 0 && bounds.max.y > 0)
      bounds.getCenter(point)
      quadrants.add([Math.sign(point.x), Math.sign(point.z)].join(','))
      const vertices = piece.geometry.attributes.position
      for (let v = 0; v < vertices.count; v++) {
        point.fromBufferAttribute(vertices, v).applyMatrix4(piece.matrixWorld)
        // The diagonal through the corner separates the entire mesh from the board.
        assert.ok(Math.abs(point.x) + Math.abs(point.z) > size)
      }
    }
    assert.equal(quadrants.size, 4)
  })
}

test('the repeating reliefs face outwards and meet across every side', async () => {
  for (const [theme, name] of [['grove', 'grove-bough'], ['hollow', 'hollow-braid']]) {
    const prop = (await loadMiniature(name)).children[0]
    const panels = frieze(new Scene(), prop, theme)
    assert.equal(panels.count, 16)
    for (let i = 0; i < panels.count; i++) {
      const matrix = new Matrix4()
      panels.getMatrixAt(i, matrix)
      matrix.premultiply(new Matrix4().makeRotationY(-Math.floor(i / 4) * Math.PI / 2))
      const bounds = prop.geometry.boundingBox.clone().applyMatrix4(matrix)
      assert.ok(bounds.min.z > size / 2)
      assert.ok(new Vector3(0, 0, 1).transformDirection(matrix).z > .999)
      const x = (i % 4) * size / 4 - size / 2
      assert.ok(bounds.min.x <= x && bounds.max.x >= x + size / 4)
    }
  }
})

test('Pack Hollow has its own battle track', async () => {
  assert.equal(battleMusic.hollow, '/music/beastfolk.mp3')
  await access(new URL('../web/public' + battleMusic.hollow, import.meta.url))
})
