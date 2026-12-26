import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { loadAsset, loadMiniature as load } from './loadMiniature.mjs'
import { Box3, Scene, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { craneSite } from '../src/craneSite.ts'
import { motion } from '../src/motion.ts'

test('crane stays on the board and away from both cells, including corners and exchanges', () => {
  const cells = Array.from({ length: 100 }, (_, i) => [i % 10, Math.floor(i / 10)])
  for (const from of cells)
    for (const to of cells) {
      const [x, y] = from
      if (Math.max(Math.abs(to[0] - x), Math.abs(to[1] - y)) !== 1) continue
      for (const swap of [false, true]) {
        const [a, b] = craneSite(from, to, [from], swap, 10)
        assert.ok(a >= 0 && a < 10 && b >= 0 && b < 10)
        assert.notDeepEqual([a, b], to)
        assert.notDeepEqual([a, b], from)
        const pickup = Math.max(Math.abs(a - x), Math.abs(b - y))
        const landing = Math.max(Math.abs(a - to[0]), Math.abs(b - to[1]))
        assert.equal(Math.min(pickup, landing), 1)
        if (swap) assert.ok(Math.hypot(a - (x + to[0]) / 2, b - (y + to[1]) / 2) > 1.57)
        else if (pickup > 1) assert.ok([0, 9].includes(x) && [0, 9].includes(y))
      }
    }
})
test('crane uses the only available neighbour or the next ring in a crowded position', () => {
  const full = Array.from({ length: 9 }, (_, i) => [(i % 3) + 3, Math.floor(i / 3) + 3])
  const from = [4, 4],
    to = [5, 4]
  assert.deepEqual(craneSite(from, to, full.slice(1), false, 10), [3, 3])
  const [x, y] = craneSite(from, to, full, false, 10)
  assert.equal(Math.max(Math.abs(x - 4), Math.abs(y - 4)), 2)
})
test('scrap lift fits its socket and has independently articulated stages', async () => {
  const lift = await load('scrap-lift')
  lift.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(lift.getObjectByName('Socket'), true)
  for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
  for (const name of ['Jack0', 'Jack1', 'Jack2', 'Slew', 'Derrick', 'Extension', 'Block', 'CogR', 'CogL']) {
    assert.ok(lift.getObjectByName(name), name)
  }
  const engine = new Box3().setFromObject(lift.getObjectByName('EngineCeramic'), true)
  assert.ok(Math.abs(engine.min.y - (1.65 - 0.111 - 0.061 / 2)) < 1e-5, String(engine.min.y))
})
test('freighter has four spinning assemblies and baked shading', async () => {
  const ship = await load('freighter')
  const hull = ship.getObjectByName('AirframeCeramic')
  const frames = hull.geometry.attributes
  assert.ok(hull.material.map?.isTexture)
  assert.equal(frames.uv.count, frames.position.count)
  assert.equal(frames._ao.count, frames.position.count)
  assert.ok(ship.getObjectByName('Windscreen').isMesh)
  for (const id of ['RA', 'RB', 'LA', 'LB']) {
    const rotor = ship.getObjectByName('Rotor' + id)
    assert.ok(rotor && !rotor.isMesh)
    assert.ok(Math.abs(rotor.position.x) === 656)
    assert.ok(rotor.userData.exhaustY < rotor.position.y)
  }
})

async function setupTransport(t) {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return next(/^\.\.?\/[\w/]+$/.test(name) ? name + '.ts' : name, context)
    },
  })
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    }),
  }
  t.after(() => {
    hooks.deregister()
    delete globalThis.document
  })
  t.mock.method(GLTFLoader.prototype, 'loadAsync', (url) => loadAsset(url.slice(5, -4)))
  const { transport } = await import('../src/transport.ts')
  const scene = new Scene()
  const rig = await transport(scene, new Texture())
  return { scene, rig }
}

test('orc chain pays out rigid links and each bare hook tracks its own load', async (t) => {
  const { scene, rig } = await setupTransport(t)
  const [prism, shield] = await Promise.all([load('ratchet'), load('maw')])
  const head = scene.getObjectByName('Block')
  const cog = scene.getObjectByName('CogR')
  const position = (obj) => obj.getWorldPosition(new Vector3())
  for (const swap of [true, false]) {
    const target = new Vector3(-1, 0, 1)
    const partner = swap ? shield : undefined
    prism.position.set(0, 0, 0)
    shield.position.copy(target)
    const loads = swap ? [prism, shield] : [prism]
    const heights = loads.map((obj) =>
      obj.getObjectByName('LiftSocket')?.getWorldPosition(new Vector3()).y ??
      new Box3().setFromObject(obj, true).max.y,
    )
    const path = motion(prism, 'prism', swap ? 'swap' : 'step', target, partner)
    const carry = rig.carry('orc', prism, target, partner, new Vector3(1, 0, -1))
    const links = []
    const angles = []
    for (const time of [0.35, 0.51, 0.68, 0.51]) {
      path.sample(time)
      carry(time)
      const hooks = []
      const chains = []
      scene.traverseVisible((object) => {
        if (object.name === 'ForgedHook') hooks.push(object)
        if (object.name === 'HoistChain') chains.push(object)
      })
      assert.equal(hooks.length, loads.length)
      assert.equal(chains.length, swap ? 3 : 1)
      assert.ok(hooks.every((hook) => hook.isMesh && hook.material.map?.isTexture))
      for (const chain of chains) {
        assert.ok(chain.isInstancedMesh && chain.count > 0 && chain.material.map?.isTexture)
        const [x, y, z] = chain.instanceMatrix.array
        assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-6)
      }
      const anchor = position(head)
      const center = swap ? target.clone().multiplyScalar(0.5) : prism.position
      assert.ok(Math.hypot(anchor.x - center.x, anchor.z - center.z) < 1e-6)
      for (const [i, load] of loads.entries()) {
        const p = position(hooks[i])
        assert.ok(Math.hypot(p.x - load.position.x, p.z - load.position.z) < 1e-6)
        assert.ok(Math.abs(p.y - load.position.y - heights[i]) < 0.04)
      }
      links.push(chains[0].count)
      angles.push(cog.rotation.z)
    }
    assert.ok(links[1] < links[0])
    assert.equal(links[1], links[3])
    assert.notEqual(angles[1], angles[0])
    assert.equal(angles[1], angles[3])
    carry(1)
    scene.traverseVisible((obj) => assert.notEqual(obj.name, 'ForgedHook'))
  }
})

test('fore and aft winches follow separate cargo through a half-turn and reset for a step', async (t) => {
  const { scene, rig } = await setupTransport(t)
  const aft = scene.getObjectByName('AftWinch')
  const fore = scene.getObjectByName('ForeWinch')
  const ship = scene.getObjectByName('Freighter').parent
  const [prism, shield] = await Promise.all([load('halo'), load('bastion')])
  const position = (obj) => obj.getWorldPosition(new Vector3())
  for (const to of [new Vector3(1, 0, 0), new Vector3(-1, 0, 1)]) {
    prism.position.set(0, 0, 0)
    shield.position.copy(to)
    const path = motion(prism, 'prism', 'swap', to, shield)
    const carry = rig.carry('human', prism, to, shield)
    for (const time of [0.35, 0.45, 0.49, 0.52, 0.57, 0.67, 0.5]) {
      path.sample(time)
      carry(time)
      for (const [winch, cargo, z] of [[aft, prism, 1], [fore, shield, -1]]) {
        const anchor = position(winch)
        const local = ship.worldToLocal(anchor.clone())
        assert.ok(local.z * z > 0.49 && local.z * z < 0.76)
        const pad = position(winch.getObjectByName('Gripper'))
        assert.ok(Math.hypot(pad.x - cargo.position.x, pad.z - cargo.position.z) < 1e-6)
        assert.ok(pad.y < anchor.y)
        assert.ok(Math.hypot(anchor.x - pad.x, anchor.z - pad.z) < 1e-6)
        const wires = winch.children.filter((obj) => obj.name === 'HoistCable')
        assert.equal(wires.length, 4)
        for (const wire of wires) {
          const axis = new Vector3(0, 1, 0).transformDirection(wire.matrixWorld)
          assert.ok(axis.y > 0.99999)
          const upper = ship.worldToLocal(wire.localToWorld(new Vector3(0, 0.5, 0)))
          assert.ok(upper.y > 0.09 && upper.y < 0.21)
        }
      }
    }
  }
  rig.carry('human', prism, new Vector3())(0.5)
  assert.ok(!fore.visible)
  assert.equal(aft.position.z, 0)
})
