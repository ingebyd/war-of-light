import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { loadMiniature } from './loadMiniature.mjs'
import { mirrorLights } from '../src/reflector.ts'

test('Axis and Halo have unobstructed glass across the aperture', async () => {
  for (const name of ['axis', 'halo']) {
    const model = await loadMiniature(name)
    const pane = model.getObjectByName('Reflector')
    model.updateMatrixWorld()
    const normal = pane.getWorldDirection(new Vector3())
    const contour = pane.geometry.attributes.position
    for (const side of name === 'halo' ? [1, -1] : [1]) {
      for (let i = 0; i < contour.count; i += name === 'halo' ? 5 : 1) {
        for (const fraction of [0.5, 0.94]) {
          const local = new Vector3().fromBufferAttribute(contour, i).multiplyScalar(fraction)
          const origin = pane.localToWorld(local).addScaledVector(normal, side)
          const ray = new Raycaster(origin, normal.clone().multiplyScalar(-side))
          const hit = ray.intersectObject(model)[0]
          assert.ok(hit?.object === pane, `${name} obstructed at vertex ${i} by ${hit?.object.name}`)
        }
      }
    }
  }
})

test('Fang keeps its animated light outside the glass even at board distance', async () => {
  const model = await loadMiniature('fang')
  const pane = model.getObjectByName('Reflector')
  const light = model.getObjectByName('HousingLights')
  model.updateMatrixWorld()
  const normal = pane.getWorldDirection(new Vector3())
  const probe = (x, y) => {
    const point = pane.localToWorld(new Vector3(x, y, 0))
    const ray = new Raycaster(point.addScaledVector(normal, 24), normal.clone().negate())
    return ray.intersectObject(light).length > 0
  }
  // A full luminous plate barely behind the pane can win the depth test
  // at long range. The aperture must be physically clear.
  for (const x of [-260, 0, 260])
    for (const y of [-145, 0, 145]) assert.equal(probe(x, y), false)
  for (const sign of [-1, 1]) {
    assert.ok(probe(sign * 320, 0))
    assert.ok(probe(0, sign * 170))
  }
})

test('Ratchet advances one extra tooth on reflection and both pinions stay in mesh', async () => {
  const scene = await loadMiniature('ratchet')
  const motion = { matches: false }
  const fx = mirrorLights(motion)
  const idle = scene.clone()
  idle.position.x = 2
  fx.attach(scene)
  fx.attach(idle)
  const gears = ['ToothedRim', 'PinionLeft', 'PinionRight'].map((name) => scene.getObjectByName(name))
  const start = gears.map((gear) => gear.rotation.z)
  const glass = scene.getObjectByName('Reflector')
  const pose = glass.quaternion.clone()
  fx.reflect(new Vector3(0, 0.34, 0))
  for (let i = 0; i < 30; i++) {
    fx.update(0.025)
    for (const j of [1, 2])
      assert.ok(Math.abs(gears[j].rotation.z - start[j] + 4 * gears[0].rotation.z) < 1e-6)
  }
  const delta = gears[0].rotation.z - idle.getObjectByName('ToothedRim').rotation.z
  assert.ok(Math.abs(delta - Math.PI / 16) < 1e-6)
  assert.ok(glass.quaternion.equals(pose))
  motion.matches = true
  const stopped = gears[0].rotation.z
  fx.update(1)
  assert.equal(gears[0].rotation.z, stopped)
})

test('Ratchet exposes rotating teeth on both sides and keeps the latch clear of the wheel', async () => {
  const model = await loadMiniature('ratchet')
  const fx = mirrorLights({ matches: false })
  fx.attach(model)
  const wheel = model.getObjectByName('ToothedRim')
  const vertices = wheel.children[0].geometry.attributes.position
  let reach = 0
  for (let i = 0; i < vertices.count; i++)
    reach = Math.max(reach, Math.hypot(vertices.getX(i), vertices.getY(i)))
  const housing = model.getObjectByName('SaddleCeramic').geometry.attributes.position
  let clearance = Infinity
  for (let i = 0; i < housing.count; i++) {
    const y = housing.getY(i) - wheel.position.y
    if (y < -90) continue
    clearance = Math.min(clearance, Math.hypot(housing.getX(i), y) - reach)
  }
  assert.ok(Number.isFinite(clearance) && clearance > 10)

  // Probe the exposed upper edge from the front and back. Over half a
  // revolution the visible silhouette must alternate between teeth and gaps.
  const pinions = ['PinionLeft', 'PinionRight'].map((name) => model.getObjectByName(name))
  const samples = pinions.flatMap((gear) => [-1, 1].map((side) => {
    const origin = gear.position.clone().add(new Vector3(0, 56, 300 * side))
    return { gear, origin, side, hits: new Set() }
  }))
  for (let i = 0; i < 24; i++) {
    fx.update(.5)
    model.updateMatrixWorld()
    for (const { gear, origin, side, hits } of samples) {
      const ray = new Raycaster(
        gear.parent.localToWorld(origin.clone()),
        new Vector3(0, 0, -side).transformDirection(gear.parent.matrixWorld),
      )
      const hit = ray.intersectObject(model)[0]
      hits.add(hit?.object.parent === gear)
    }
  }
  for (const { gear, hits } of samples) assert.equal(hits.size, 2, gear.name)
})

for (const model of ['axis', 'halo', 'fang', 'ratchet', 'moon-dew', 'twin-leaf']) {
  test(`${model} lights follow a swap, flash independently and respect reduced motion`, async () => {
    const scene = await loadMiniature(model)
    const motion = { matches: false }
    const lights = mirrorLights(motion)
    const a = scene.clone(),
      b = scene.clone()
    lights.attach(a)
    lights.attach(b)
    const name =
      model === 'ratchet' ? 'RatchetHousingLights' : model === 'halo' ? 'HaloHousingLights' : 'HousingLights'
    const first = a.getObjectByName(name).material.uniforms
    const second = b.getObjectByName(name).material.uniforms
    const point = new Vector3(1, 0.34, 0)
    b.position.x = 1
    lights.update(0.2)
    lights.reflect(point)
    assert.equal(second.lastHit.value, 0.2)
    assert.ok(first.lastHit.value < 0)
    a.position.x = 1
    b.position.x = 0
    lights.update(0.3)
    lights.reflect(point)
    assert.equal(first.lastHit.value, 0.5)
    assert.equal(second.lastHit.value, 0.2)
    motion.matches = true
    lights.update(1)
    lights.reflect(point)
    assert.equal(first.clock.value, 0.5)
    assert.ok(first.lastHit.value < 0)
  })
  test(`${model} presents the correct reflective faces at beam height for all four orientations`, async () => {
    const scene = await loadMiniature(model)
    const lights = mirrorLights({ matches: false })
    lights.attach(scene)
    const pane = scene.getObjectByName('Reflector')
    assert.ok(pane?.isMesh)
    // Board north is world -Z. Facing order follows engine/beam.go.
    const diagonals = [
      [1, -1],
      [1, 1],
      [-1, 1],
      [-1, -1],
    ]
    const center = new Vector3(0, 0.34, 0)
    for (const [facing, [x, z]] of diagonals.entries()) {
      lights.update(0.337)
      scene.rotation.y = (-facing * Math.PI) / 2
      scene.updateMatrixWorld()
      const normal = new Vector3(x, 0, z).normalize()
      assert.ok(pane.getWorldDirection(new Vector3()).distanceTo(normal) < 1e-6)
      const bounds = new Box3().setFromObject(scene, true)
      for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] >= -0.5 && bounds.max[axis] <= 0.5)
      for (const [dx, dz] of [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]) {
        const dir = new Vector3(dx, 0, dz)
        const hit = new Raycaster(center.clone().sub(dir), dir).intersectObject(scene)[0]
        assert.ok(hit)
        const reflects =
          model === 'halo' || model === 'ratchet' || model === 'twin-leaf' || dir.dot(normal) < 0
        assert.equal(hit.object === pane, reflects)
        if (reflects) assert.ok(hit.point.distanceTo(center) < 1e-6)
      }
    }
  })
}
