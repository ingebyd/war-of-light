import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { Box3, Quaternion, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { face, motion } from '../src/motion.ts'

test('Pack Howl stays in its cell and fires and absorbs on the board axis', async (t) => {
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
  const { loadHowl, animateHowl } = await import('../src/packHowl.ts')
  const { beam } = await import('../src/beam.ts')
  const { collision } = await import('../src/impactEffects.ts')
  const scene = new Scene()
  const gun = (await loadHowl()).clone()
  scene.add(gun)
  const update = animateHowl(gun)
  const emitter = gun.getObjectByName('BeamOrigin')
  const head = gun.getObjectByName('Wolf')
  const feet = gun.getObjectByName('Bearing')
  const meshes = []
  gun.traverse((o) => { if (o.isMesh && o.castShadow) meshes.push(o) })
  assert.ok(head.material.map && feet.isMesh)
  const jaw = () => {
    // Measure the actual gap at the muzzle, including animated vertex positions.
    const v = new Vector3()
    let top = Infinity
    let bottom = -Infinity
    head.updateMatrix()
    for (let i = 0; i < head.geometry.attributes.position.count; i++) {
      head.getVertexPosition(i, v)
      v.applyMatrix4(head.matrix)
      if (v.z > -0.23) continue
      if (v.y > emitter.position.y) top = Math.min(top, v.y)
      else bottom = Math.max(bottom, v.y)
    }
    return top - bottom
  }
  update(0)
  const rest = jaw()
  assert.ok(Number.isFinite(rest) && rest > 0)
  function clear() {
    gun.updateMatrixWorld(true)
    const box = new Box3()
    for (const part of meshes) box.expandByObject(part, true)
    assert.ok(Math.abs(box.min.y) < 1e-5, 'floor ' + box.min.y)
    for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5,
      axis + ' ' + box.min[axis] + '..' + box.max[axis])
    assert.ok(feet.getWorldQuaternion(new Quaternion()).angleTo(new Quaternion()) < 1e-6)
  }
  for (const kind of ['left', 'right']) {
    const path = motion(gun, 'source', kind, new Vector3())
    for (let i = 0; i <= 14; i++) {
      path.sample(i / 14)
      clear()
    }
  }
  const pulse = beam(scene)
  for (const [i, to] of [[9, 9], [0, 0]].entries()) {
    face(gun, i * Math.PI / 2)
    const dir = new Vector3(-i, 0, i - 1)
    const { path, delay } = pulse.start([[9, 0], to], gun)
    assert.ok(path[0].distanceTo(emitter.getWorldPosition(new Vector3())) < 1e-6)
    assert.ok(Math.abs(path[0].y - 0.498) < 1e-6)
    for (const dt of [delay, 0.09, 0.35, 1]) {
      pulse.update(dt)
      update(dt)
      clear()
      const ray = new Raycaster(path[0], path[1].clone().sub(path[0]).normalize())
      assert.equal(ray.intersectObjects(meshes, false).length, 0)
      if (dt === delay) assert.ok(jaw() > rest)
    }
    assert.equal(jaw(), rest)
    const block = collision(scene, gun, { role: 'source' }, true, dir.clone().multiplyScalar(0.49), dir.negate(), 'howl', false)
    block.update(0.45)
    update(0.45)
    assert.ok(jaw() < rest)
    block.dispose()
    update(0)
    assert.equal(jaw(), rest)
    assert.ok(gun.visible)
  }
})
