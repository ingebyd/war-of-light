import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { readFile } from 'node:fs/promises'
import { Box3, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

function loadLocalModels(t) {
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
}

test('Boar Moon reflects at beam height and breaks into timber and glass', async (t) => {
  loadLocalModels(t)
  const { loadBoarMoon, loadStagCrown } = await import('../src/boarMoon.ts')
  const { mirrorLights } = await import('../src/reflector.ts')
  const { fracture, variation } = await import('../src/fracture.ts')
  const { loadBear, grizzlyPreview } = await import('../src/grizzly.ts')
  const { world } = await import('../src/shapes.ts')
  const grove = new Texture()
  const original = await loadBoarMoon(grove)
  const moon = original.clone()
  const other = original.clone()
  const scene = new Scene()
  scene.add(moon, other)
  other.position.x = 1
  const lights = mirrorLights({ matches: false })
  lights.attach(moon)
  lights.attach(other)
  const pane = moon.getObjectByName('Reflector')
  const timber = moon.getObjectByName('BoarOak')
  const bounds = new Box3().setFromObject(moon, true)
  assert.ok(Math.abs(bounds.min.y) < 1e-5 && bounds.max.y > .69)
  for (const axis of ['x','z']) assert.ok(bounds.min[axis] > -.5 && bounds.max[axis] < .5)
  assert.equal(timber.userData.sections.reduce((n, [,size]) => n+size, 0), timber.geometry.index.count)
  assert.equal(pane.material.uniforms.grove.value, grove)
  const up = new Vector3(0,1,0)
  for (let i = 0; i < 4; ++i) {
    moon.rotation.y = -i*Math.PI/2
    moon.updateMatrixWorld(true)
    for (const axis of [new Vector3(0,0,-1), new Vector3(1,0,0)]) {
      const front = axis.applyAxisAngle(up, moon.rotation.y)
      const beam = new Raycaster(front.clone().setY(.34), front.clone().negate())
      const contact = beam.intersectObject(moon)[0]
      assert.equal(contact.object.name, pane.name)
      assert.ok(contact.point.distanceTo(new Vector3(0,.34,0)) < 1e-5)
      const back = new Raycaster(front.clone().negate().setY(.34), front)
      assert.equal(back.intersectObject(moon)[0].object.name, timber.name)
    }
  }
  lights.update(.2)
  assert.equal(lights.reflect(new Vector3(0,.34,0)), moon)
  assert.equal(pane.material.uniforms.lastHit.value, .2)
  assert.equal(other.getObjectByName('Reflector').material.uniforms.lastHit.value, -10)
  const broken = fracture(moon, new Vector3(0,0,1), variation('moon'))
  assert.equal(broken.root.children.length, timber.userData.sections.length + pane.userData.outline.length)
  broken.update(.47)
  assert.ok(broken.root.children.every(p => Number.isFinite(p.position.y)))
  broken.dispose()
  const prism = await loadStagCrown()
  scene.add(prism)

  const models = {
    get(id) { return id === 'boar-moon' ? moon : prism },
    sync(units) {
      this.get('partner').visible = units.length === 2
      for (const u of units) {
        const model = this.get(u.id)
        model.position.copy(world(u.at))
        model.rotation.y = -u.facing*Math.PI/2
      }
    },
  }
  const shots = []
  const pulse = {
    start(shot) { shots.push([shot.end, Math.round(-moon.rotation.y * 2 / Math.PI), shot.points[1][0]]) },
    cancel() {}, update() { return false },
  }
  const view = {
    camera: { position: new Vector3(1,.5,-1), aspect: 1.5 },
    controls: { target: new Vector3(), update() {} }, renderer: { shadowMap: {} },
  }
  const bear = await loadBear()
  const play = grizzlyPreview(models, pulse, view, () => false, bear, false, undefined, false, 'mirror')
  let swap = false, push = false
  for (let i = 0; i < 1000 && shots.length < 4; ++i) {
    play(1/30)
    swap ||= prism.visible && Math.abs(prism.position.z - moon.position.z) > .95
    push ||= bear.parent.visible && Math.abs(moon.getObjectByName('MoonMount').rotation.z) > .06
  }
  assert.ok(swap && push)
  assert.deepEqual(shots, [['exit',0,4],['hit',1,5],['exit',0,4],['hit',2,4]])

  // The second paw has to reach across the angled mirror as it slides away.
  const { bearPush, pushDistance } = await import('../src/bearPush.ts')
  const pusher = await loadBear()
  const strike = bearPush(moon, pusher)
  const pos = pusher.geometry.attributes.position
  const point = new Vector3()
  moon.rotation.y = 0
  for (const dir of [1,-1]) {
    for (const t of [.44,.54]) {
      moon.position.set(dir * pushDistance(t),0,0)
      strike(t, new Vector3(), dir)
      scene.updateMatrixWorld(true)
      const tip = new Vector3(-dir,0,0)
      for (let i = 0; i < pos.count; i++) {
        point.fromBufferAttribute(pos,i).applyMatrix4(pusher.matrixWorld)
        if ((point.x - tip.x) * dir > 0) tip.copy(point)
      }
      const ray = new Raycaster(tip.clone().setX(-dir), new Vector3(dir,0,0))
      assert.ok(ray.intersectObject(moon)[0].point.distanceTo(tip) < .02)
    }
  }
})

test('Stag Crown reflects on both faces and exchanges places with Boar Moon', async (t) => {
  loadLocalModels(t)
  const { loadBoarMoon, loadStagCrown } = await import('../src/boarMoon.ts')
  const { mirrorLights } = await import('../src/reflector.ts')
  const { loadBear, grizzlyPreview } = await import('../src/grizzly.ts')
  const { world } = await import('../src/shapes.ts')
  const { beamHeight } = await import('../src/vehicles.ts')
  const original = await loadStagCrown()
  const stag = original.clone()
  const moon = await loadBoarMoon(new Texture())
  const scene = new Scene()
  scene.add(stag, moon)
  const lights = mirrorLights({ matches: false })
  lights.attach(stag)
  lights.attach(moon)
  const pane = stag.getObjectByName('Reflector')
  const uniforms = pane.material.uniforms
  assert.ok(uniforms.grove.value.isTexture)
  assert.equal(uniforms.grove.value, original.getObjectByName('Reflector').material.uniforms.grove.value)
  assert.ok(Math.abs(pane.userData.center + pane.userData.radius * uniforms.impact.value - beamHeight) < 1e-6)
  const center = new Vector3(0,beamHeight,0)
  for (let i = 0; i < 4; i++) {
    stag.rotation.y = -i*Math.PI/2
    stag.updateMatrixWorld(true)
    const bounds = new Box3().setFromObject(stag, true)
    assert.ok(Math.abs(bounds.min.y) < 1e-5 && bounds.max.y > .8)
    for (const axis of ['x','z']) {
      assert.ok(bounds.min[axis] > -.5 && bounds.max[axis] < .5)
      for (const sign of [-1,1]) {
        const direction = new Vector3()
        direction[axis] = sign
        const beam = new Raycaster(center.clone().sub(direction), direction)
        const contact = beam.intersectObject(stag)[0]
        assert.equal(contact.object.name, pane.name)
        assert.ok(contact.point.distanceTo(center) < 1e-5)
      }
    }
  }
  lights.update(.2)
  assert.equal(lights.reflect(center), stag)
  assert.equal(uniforms.lastHit.value, .2)
  assert.equal(moon.getObjectByName('Reflector').material.uniforms.lastHit.value, -10)
  const models = {
    get(id) { return id === 'stag-crown' ? stag : moon },
    sync(units) {
      this.get('partner').visible = units.length === 2
      for (const u of units) {
        const model = this.get(u.id)
        model.position.copy(world(u.at))
        model.rotation.y = -u.facing*Math.PI/2
      }
    },
  }
  const shots = []
  const pulse = {
    start(shot) { shots.push([shot.end, Math.round(-stag.rotation.y * 2 / Math.PI), shot.points[1][0], shot.points[2][0]]) },
    update() { return false },
  }
  const view = {
    camera: { position: new Vector3(1,.5,-1), aspect: 1.5 },
    controls: { target: new Vector3(), update() {} }, renderer: { shadowMap: {} },
  }
  const bear = await loadBear()
  const play = grizzlyPreview(models, pulse, view, () => false, bear, false, undefined, false, 'prism')
  let swap = false
  for (let i = 0; i < 900 && shots.length < 4; ++i) {
    play(1/30)
    swap ||= moon.visible && Math.abs(moon.position.z - stag.position.z) > .95
  }
  assert.ok(swap)
  assert.deepEqual(shots, [['exit',0,4,9.5],['exit',1,5,-.5],['exit',2,5,9.5],['exit',0,4,9.5]])

  const { bearPush, pushDistance } = await import('../src/bearPush.ts')
  const pusher = await loadBear()
  const strike = bearPush(stag, pusher, true)
  const pos = pusher.geometry.attributes.position
  const point = new Vector3()
  for (const dir of [1,-1]) {
    for (const t of [.44,.445,.544,.55]) {
      stag.position.set(dir * pushDistance(t),0,0)
      strike(t, new Vector3(), dir)
      scene.updateMatrixWorld(true)
      let penetration = -Infinity
      for (let i = 0; i < pos.count; ++i) {
        point.fromBufferAttribute(pos,i).applyMatrix4(pusher.matrixWorld)
        pane.worldToLocal(point)
        if (Math.abs(point.x) + Math.abs(point.y - pane.userData.center) < pane.userData.radius)
          penetration = Math.max(penetration, dir * point.z)
      }
      assert.ok(penetration <= 0 && penetration > -.006, `Claw depth ${penetration} at ${t}`)
    }
  }
})
