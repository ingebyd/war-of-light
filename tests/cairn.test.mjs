import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3, Mesh, MeshStandardMaterial, ConeGeometry } from 'three'
import { cairnContact, cairnHeight, cairnPose, cairnSurface, fitCairn } from '../src/cairn.ts'
import { loadMiniature } from './loadMiniature.mjs'

test('the amethyst cairn occupies one tile and swallows the beam from all four sides', async () => {
  const prop = await loadMiniature('amethyst-cairn')
  const body = prop.children[0]
  assert.ok(body.isMesh && body.material.map)
  assert.equal(body.geometry.index.count / 3, 23205)
  const { position, normal, uv } = body.geometry.attributes
  for (const attr of [normal, uv]) {
    assert.equal(attr.count, position.count)
    assert.ok(attr.array.every(Number.isFinite))
  }
  fitCairn(body)
  prop.position.set(-.5, 0, .5)
  const pose = cairnSurface(body)
  pose(cairnPose(2))
  const box = new Box3().setFromObject(prop, true)
  const size = box.getSize(new Vector3())
  assert.ok(Math.abs(size.y - cairnHeight) < .001)
  assert.ok(Math.abs(box.min.y) < .01)
  assert.ok(size.x < .9 && size.z < .9)
  const center = prop.position.clone().setY(.34)
  for (const [x,z] of [[1,0], [-1,0], [0,1], [0,-1]]) {
    const from = center.clone().add(new Vector3(x,0,z))
    const hit = cairnContact(body, from, center)
    assert.ok(hit.distanceTo(center) > .08 && hit.distanceTo(center) < .4)
    assert.ok(hit.distanceTo(from) < 1)
    assert.ok(Math.abs(hit.y - center.y) < 1e-6)
  }
})

test('the crystal flashes before the sockets and all effects reset between uses', () => {
  const resting = cairnPose(2)
  assert.deepEqual(resting, { rise: 1, dissolve: 0, flash: 0, eyes: 0, smoke: 0 })
  const impact = cairnPose(2, .1)
  assert.ok(impact.flash === 1 && impact.eyes < .2)
  const afterglow = cairnPose(2, .3)
  assert.ok(afterglow.eyes === 1 && afterglow.smoke > .9)
  assert.deepEqual(cairnPose(3, 2), resting)
  const body = new Mesh(new ConeGeometry(.25, 1), new MeshStandardMaterial())
  const apply = cairnSurface(body)
  apply(cairnPose(0))
  assert.equal(body.visible, false)
  apply(cairnPose(.55))
  assert.ok(body.visible && body.position.y < -.4)
  apply(resting)
  assert.equal(body.rotation.y, 0)
  const y = body.position.y
  apply(cairnPose(7, 4, 2))
  assert.equal(body.visible, false)
  apply(resting)
  assert.equal(body.visible, true)
  assert.equal(body.position.y, y)
  let released = false
  body.customDepthMaterial.addEventListener('dispose', () => { released = true })
  body.material.dispose()
  assert.ok(released)
})
