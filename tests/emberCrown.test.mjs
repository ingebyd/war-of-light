import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { Box3, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

test('Ember Crown carries the fire and breaks into textured oak pieces', async (t) => {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return next(/^\.\.?\/[\w/]+$/.test(name) ? name + '.ts' : name, context)
    },
  })
  globalThis.self = { URL }
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    }),
  }
  t.after(() => {
    hooks.deregister()
    delete globalThis.self
    delete globalThis.document
  })
  t.mock.method(TextureLoader.prototype, 'load', (_, loaded) => loaded(new Texture()))
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const bytes = await readFile(new URL('../public' + url, import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  })
  const { loadCrown, animateCrown } = await import('../src/emberCrown.ts')
  const { collision } = await import('../src/impactEffects.ts')
  const model = (await loadCrown()).clone()
  const scene = new Scene()
  scene.add(model)
  const pose = animateCrown(model)
  const wood = model.getObjectByName('Totems')
  const fire = model.getObjectByName('Nucleus')
  const start = new Vector3()
  const end = new Vector3(1, 0, 0)
  const bounds = new Box3().setFromObject(wood, true)
  assert.ok(Math.abs(bounds.min.y) < 0.001 && bounds.max.y > 0.8)
  for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
  const forward = new Vector3(0, 0, 1)
  pose.update(0)
  const center = fire.getWorldPosition(new Vector3())
  const ray = new Raycaster(new Vector3(0, center.y, -1), forward)
  assert.ok((ray.intersectObject(wood)[0]?.distance ?? Infinity) > center.z + 1)
  pose.transfer(start, end, 0.5)
  assert.equal(wood.visible, false)
  assert.ok(fire.getWorldPosition(new Vector3()).y > center.y + 0.2)
  pose.transfer(start, end, 1)
  assert.ok(model.position.equals(end) && wood.visible && wood.castShadow)
  assert.equal(model.rotation.y, 0)
  const hit = collision(scene, model, { role: 'core' }, false, fire.getWorldPosition(new Vector3()), forward, 'ember', false)
  assert.equal(model.visible, false)
  const debris = scene.getObjectByName('Oak0').parent
  const logs = debris.children.filter((piece) => piece.name.startsWith('Oak'))
  assert.equal(logs.length, 20)
  let count = 0
  for (const piece of logs) {
    const geo = piece.children[0].geometry
    assert.equal(geo.attributes.uv.count, geo.attributes.position.count)
    count += geo.attributes.position.count
  }
  assert.equal(count, wood.geometry.index.count)
  const origins = logs.map((log) => log.position.clone())
  for (const time of [0.5, 1, 1.6, 2.7]) {
    hit.update(time)
    pose.update(0.016)
    if (time <= 1) assert.ok(logs.every((log, i) => log.position.equals(origins[i])))
    if (time === 1.6) assert.ok(logs.every((log, i) => !log.position.equals(origins[i])))
  }
  assert.ok(logs.every((log) => log.scale.length() === 0))
  hit.dispose()
  assert.equal(model.userData.crownImpact, 0)
  assert.deepEqual(scene.children, [model])
})
