import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { Box3, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

test('Bears push the prism and its neighbour around one another in both directions', async (t) => {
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
  const { loadBear, loadGrizzly, grizzlyPreview } = await import('../src/grizzly.ts')
  const { pushPhase, exchangePath } = await import('../src/bearPush.ts')
  for (let i = 0; i <= 624; i++) {
    assert.equal(pushPhase(i / 1000, true), pushPhase(i / 1000))
  }
  const arrival = .779
  assert.equal(exchangePath(pushPhase(arrival, true)).travel, 1)
  assert.ok(exchangePath(pushPhase(arrival)).travel < 1)
  const { loadBoarMoon, loadStagCrown } = await import('../src/boarMoon.ts')
  const { world } = await import('../src/shapes.ts')
  const view = {
    camera: { position: new Vector3(0,2,-3), aspect: 1.7 },
    controls: { target: new Vector3(), update() {} }, renderer: { shadowMap: {} },
  }
  const pulse = { update: () => false, start: () => assert.fail('Unexpected shot') }
  for (const role of ['mirror', 'shield']) {
    const scene = new Scene()
    const piece = role === 'mirror' ? await loadBoarMoon(new Texture()) : await loadGrizzly()
    const prism = await loadStagCrown()
    scene.add(piece, prism)
    const settled = []
    const models = {
      get(id) { return id === 'partner' ? prism : piece },
      sync(units) {
        assert.equal(units.length, 2)
        for (const u of units) {
          const m = this.get(u.id)
          m.position.copy(world(u.at))
          m.rotation.y = -u.facing * Math.PI / 2
        }
        settled.push(units[0].at[0])
      },
    }
    const bear = await loadBear()
    const play = grizzlyPreview(models, pulse, view, () => false, bear, 'swap', undefined, false, role)
    const pair = new Set()
    let pass = 0
    for (let frame = 0; frame < 700 && settled.length < 3; frame++) {
      const previousX = piece.position.x
      play(1 / 60)
      const roots = scene.children.filter(obj => obj.name === 'BearPush' && obj.visible)
      if (!roots.length) continue
      assert.equal(roots.length, 2)
      const [left, right] = roots.map(r => r.getObjectByName('Ursa'))
      assert.notEqual(left.geometry, right.geometry)
      assert.ok(left.visible === right.visible)
      assert.equal(left.material.opacity, right.material.opacity)
      if (left.visible) {
        assert.equal(roots[0].rotation.y, -roots[1].rotation.y)
        assert.ok((roots[1].position.x - roots[0].position.x) * roots[0].rotation.y > 0)
        pair.add(Math.sign(roots[0].rotation.y))
      }
      assert.ok(piece.visible && prism.visible && prism.scale.x === 1)
      assert.ok(piece.position.y < .05 && prism.position.y < .05)
      assert.ok(Math.abs(prism.rotation.y) < 1e-6 && Math.abs(piece.rotation.y) < 1e-6)
      assert.ok(Math.abs(piece.position.x + prism.position.x) < 1e-6)
      assert.ok(Math.abs(piece.position.z + prism.position.z - 7) < 1e-6)
      if (Math.abs(piece.position.x) < .08) {
        pass++
        assert.ok(Math.abs(piece.position.z - prism.position.z) > .95)
        // The sideways motion pauses at the apex, so the forward motion
        // alone must carry the pieces through at over 1.3 cells per second.
        assert.ok(Math.abs(piece.position.x - previousX) * 60 > 1.3)
      }
      const a = new Box3().setFromObject(piece, true)
      const b = new Box3().setFromObject(prism, true)
      assert.ok(Math.max(a.max.z, b.max.z) < 5)
      assert.ok(!a.intersectsBox(b), role + ' intersection at ' + frame + ' ' + piece.position.toArray())
    }
    assert.ok(pass > 0)
    assert.equal(pair.size, 2)
    assert.deepEqual(settled, [4,5,4])
    assert.ok(piece.position.equals(world([4,1])) && prism.position.equals(world([5,1])))
    assert.ok(scene.children.filter(obj => obj.name === 'BearPush').every(obj => !obj.visible))
  }
})
