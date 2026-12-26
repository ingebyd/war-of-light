import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { Box3, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

test('Grizzly blocks, fractures and reassembles from a bear leap on steps and swaps', async (t) => {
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
  const { loadGrizzly, loadBear, animateGrizzly, grizzlyPreview } = await import('../src/grizzly.ts')
  const { collision } = await import('../src/impactEffects.ts')
  const { world } = await import('../src/shapes.ts')
  const shield = (await loadGrizzly()).clone()
  const wood = shield.getObjectByName('Palisade')
  const scene = new Scene()
  scene.add(shield)
  const update = animateGrizzly(shield)
  const box = new Box3().setFromObject(shield, true)
  assert.ok(Math.abs(box.min.y) < 1e-5 && box.max.y > 0.7)
  for (const axis of ['x', 'z']) assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5)
  assert.equal(wood.geometry.index.count / 3, 18160)
  assert.equal(wood.geometry.attributes.position.count, wood.geometry.attributes.uv.count)
  const forward = new Vector3(0, 0, 1)
  const { point } = new Raycaster(new Vector3(0, 0.34, -1), forward).intersectObject(wood)[0]
  assert.ok(point.z < -0.05)
  const unit = { role: 'shield' }
  const block = collision(scene, shield, unit, true, point, forward, 'claw', false)
  block.update(0.11)
  update()
  assert.ok(shield.visible && wood.rotation.x > 0)
  block.dispose()
  update()
  assert.equal(wood.rotation.x, 0)
  assert.equal(wood.position.y, 0)
  for (const rear of [false, true]) {
    shield.visible = true
    const dir = rear ? new Vector3(0, 0, -1) : new Vector3(-1, 0, 0)
    const hit = collision(scene, shield, unit, false, point, dir, 'oak', false)
    assert.ok(!shield.visible)
    const parts = scene.getObjectByName('Brace0').parent.children
    assert.equal(parts.length, rear ? 5 : 10)
    assert.equal(parts.some(p => p.name === 'Fan'), rear)
    const pieces = parts.flatMap(p => p.children)
    assert.equal(pieces.reduce((s,p) => s + p.geometry.attributes.position.count, 0), wood.geometry.index.count)
    for (const time of [0.16, 0.44, 0.8, 1.5]) {
      hit.update(time)
      assert.ok(parts.every(p => Number.isFinite(p.position.y)))
    }
    assert.ok(parts.every(p => p.scale.length() === 0))
    hit.dispose()
    assert.deepEqual(scene.children, [shield])
  }

  // Simulate the full demo at an uneven frame rate, including a second loop.
  const partner = new Scene()
  const models = {
    get(id) { return id === 'grizzly' ? shield : partner },
    sync(units) {
      for (const u of units) {
        const m = this.get(u.id)
        m.visible = true
        m.position.copy(world(u.at))
        m.rotation.set(0, -u.facing * Math.PI / 2, 0)
      }
    },
  }
  const shots = []
  const pulse = {
    cancel() {},
    update() { return false },
    start(shot) { shots.push([shot.end, Math.round(-shield.rotation.y * 2 / Math.PI) || 0, shot.points[1][0]]) },
  }
  const camera = { position: new Vector3(1, 0.6, -1), aspect: 1.8 }
  const controls = { target: new Vector3(), update() {} }
  const bear = await loadBear()
  const play = grizzlyPreview(models, pulse, { camera, controls, renderer: { shadowMap: {} } }, () => false, bear, false, undefined, true)
  const form = scene.getObjectByName('BearForm')
  const boards = form.getObjectByName('Timbers').children
  assert.equal(boards.length, 10)
  const airborne = new Set()
  const emerging = new Set()
  const landing = new Set()
  let spread = 0
  let swapped = false
  for (let i = 0; i < 1200 && shots.length < 4; i++) {
    play(i % 2 ? 0.024 : 0.037)
    assert.equal(wood.visible, !form.visible)
    if (form.visible && bear.visible) {
      assert.equal(shield.position.y, 0)
      const direction = shots.length === 1 ? 1 : -1
      const forward = bear.getWorldDirection(new Vector3())
      assert.ok(forward.distanceTo(new Vector3(direction, 0, 0)) < 1e-6)
      assert.equal(bear.getWorldPosition(new Vector3()).z, shield.position.z)
      if (direction * shield.position.x < -.49) emerging.add(direction)
      if (bear.position.y > .32 && Math.abs(shield.position.x) < .1) {
        airborne.add(shots.length)
        form.updateMatrixWorld(true)
        assert.ok(new Box3().setFromObject(bear, true).min.y > .3)
        assert.ok(boards.every(p => p.visible && p.scale.x < .6))
        spread = Math.max(...boards.map(p => Math.abs(p.rotation.z)))
      }
      if (airborne.has(shots.length) && bear.position.y === 0 && bear.scale.x > .88) {
        landing.add(shots.length)
        // The timbers are already rising as the forefeet make contact.
        assert.ok(boards.some(p => Math.abs(p.rotation.z) < spread - .1))
      }
    }
    if (partner.position.y > 1) {
      swapped = true
      assert.ok(partner.position.y - bear.position.y > .64)
      assert.ok(Math.abs(shield.rotation.y) < 1e-6)
    }
  }
  assert.ok(swapped)
  assert.deepEqual([...emerging], [1, -1])
  assert.deepEqual([...airborne], [1, 2])
  assert.deepEqual([...landing], [1, 2])
  assert.ok(!form.visible && wood.visible)
  assert.deepEqual(shots, [['block', 0, 4], ['hit', 1, 5], ['hit', 2, 4], ['block', 0, 4]])
  assert.ok(controls.target.length() < 1e-6)
  assert.ok(camera.position.distanceTo(new Vector3(1, 0.6, -1)) < 1e-6)

  await t.test('bear plants its hind feet, strikes with alternating paws, then slides the intact shield', async () => {
    const { bearPush, pushDistance } = await import('../src/bearPush.ts')
    const pusher = await loadBear()
    const push = bearPush(shield, pusher)
    const positions = pusher.geometry.attributes.position
    const rest = positions.array.slice()
    const vec = new Vector3()
    for (const direction of [1, -1]) {
      const start = world([direction === 1 ? 4 : 5, 0])
      let previous = 0
      for (const time of [.18, .34, .42, .44, .46, .49, .52, .54, .56, .6, .72, .8, 1]) {
        const slide = pushDistance(time)
        assert.ok(slide >= previous && slide <= 1)
        if (time <= .44) assert.equal(slide, 0)
        previous = slide
        shield.position.copy(start)
        shield.position.x += direction * slide
        push(time, start, direction)
        assert.ok(wood.visible)
        pusher.updateWorldMatrix(true, false)
        const paws = [-Infinity, -Infinity]
        let low = Infinity, high = -Infinity
        for (let i = 0; i < positions.count; i++) {
          const y = rest[3*i+1], z = rest[3*i+2]
          vec.fromBufferAttribute(positions, i).applyMatrix4(pusher.matrixWorld)
          low = Math.min(low, vec.y)
          high = Math.max(high, vec.y)
          if (y < .075 && z < -.19) {
            assert.equal(positions.getY(i), y)
            assert.equal(positions.getZ(i), z)
          }
          if (y > .095 || z < 0) continue
          if (time === .34) assert.ok(vec.y > .48)
          const side = rest[3*i] > 0 ? 1 : 0
          paws[side] = Math.max(paws[side], direction * (vec.x - shield.position.x))
        }
        assert.ok(low >= -.001 && low < .005)
        if (time === .34) assert.ok(high > .92)
        if (time === .44 || time === .54) {
          const lead = direction === 1 ? 1 : 0
          const striking = time === .44 ? lead : 1 - lead
          assert.ok(paws[striking] > -.36 && paws[striking] < -.3)
          assert.ok(paws[1 - striking] < -.48)
          if (time === .54) assert.ok(slide > .05 && slide < .1)
        }
        if (time === .49) assert.ok(paws.every(x => x < -.5))
      }
      assert.equal(previous, 1)
      assert.equal(Math.abs(wood.rotation.z), 0)
      assert.equal(Math.abs(wood.rotation.y), 0)
      assert.ok(!pusher.parent.visible)
    }
  })

  await t.test('both strikes remain distinct at 30 and 60 fps', async () => {
    for (const fps of [30, 60]) {
      const pusher = await loadBear()
      const positions = pusher.geometry.attributes.position
      const toes = [[], []]
      for (let i = 0; i < positions.count; i++) {
        if (positions.getY(i) < .095 && positions.getZ(i) > 0)
          toes[positions.getX(i) > 0 ? 1 : 0].push(i)
      }
      const advance = grizzlyPreview(models, pulse, { camera, controls, renderer: { shadowMap: {} } }, () => false, pusher, true)
      const hits = []
      const vertex = new Vector3()
      for (let i = 0; i < 4 * fps; i++) {
        advance(1 / fps)
        if (!pusher.parent.visible || !pusher.visible) continue
        pusher.updateWorldMatrix(true, false)
        for (const side of [1, 0]) {
          const touching = toes[side].some(index =>
            vertex.fromBufferAttribute(positions, index).applyMatrix4(pusher.matrixWorld).x > shield.position.x - .34)
          if (touching && hits.at(-1)?.side !== side) hits.push({ side, time: i / fps })
        }
      }
      assert.deepEqual(hits.map(h => h.side), [1, 0])
      assert.ok(Math.abs(hits[1].time - hits[0].time - .126) <= 1 / fps)
      assert.ok(shield.position.distanceTo(world([5, 0])) < 1e-6)
    }
  })
})
