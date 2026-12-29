import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Texture, Vector3, Vector4 } from 'three'
import { arenaSky, skyView } from '../src/arenaSky.ts'

const target = new Vector3()
function view(angle, height = 18) {
  const camera = new Vector3(14 * Math.sin(angle), height, 14 * Math.cos(angle))
  return skyView(new Vector4(), camera, target, 22.5)
}

test('the panorama travels continuously past both seats and the join', () => {
  let previous = view(0)
  let distance = 0
  for (let degree = 1; degree <= 360; degree++) {
    const current = view(degree * Math.PI / 180)
    const delta = current.w - previous.w
    const scroll = delta - Math.round(delta)
    assert.ok(Math.abs(scroll - 1 / 180) < 1e-8)
    assert.ok(Math.abs(current.x - previous.x) < .003)
    distance += scroll
    previous = current
  }
  assert.ok(Math.abs(distance - 2) < 1e-8)
  assert.ok(view(0).sub(view(Math.PI)).length() < 1e-8)
  assert.ok(view(Math.PI / 4).x > 0)
})

test('near overhead and close to the board the panorama stays finite', () => {
  for (const eye of [new Vector3(0,22,0), new Vector3(.001,21,-.001), new Vector3(2,.2,0)]) {
    const travel = skyView(new Vector4(), eye, target, 22.5)
    assert.ok(travel.toArray().every(Number.isFinite))
    assert.ok(travel.z >= 0 && travel.z <= .065)
  }
})

test('all five arenas keep a continuous depth profile and respect reduced motion', () => {
  const preference = { matches: false }
  globalThis.window = { matchMedia: () => preference }
  try {
    for (const map of ['whitePass','grove','foundry','veil','hollow']) {
      const scene = new Scene()
      const sky = new Texture()
      const update = arenaSky(scene, sky, map, target)
      const backdrop = scene.getObjectByName('Arena backdrop')
      const { travel, time, span } = backdrop.material.uniforms
      assert.equal(span.value, sky.repeat)
      assert.equal(backdrop.material.depthWrite, false)
      assert.equal(backdrop.count, 3)
      const { position } = backdrop.geometry.attributes
      const row = backdrop.geometry.parameters.widthSegments + 1
      for (let i = 0; i < position.count; i += row) {
        assert.equal(position.getZ(i), position.getZ(i + row - 1))
        assert.ok(position.getZ(i) < position.getZ(i + Math.floor(row / 2)))
      }
      const eye = new Vector3(14,18,14)
      preference.matches = false
      update(7, eye, 22.5)
      assert.equal(time.value, 7)
      assert.equal(travel.value.w, .25)
      preference.matches = true
      update(8, eye, 22.5)
      assert.deepEqual(travel.value.toArray(), [0,0,0,0])
      assert.equal(time.value, 0)
    }
  } finally {
    delete globalThis.window
  }
})
