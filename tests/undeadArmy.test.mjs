import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { Box3, Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { play } from '../web/src/landing/rules.ts'
import recordings from '../web/src/landing/replays.json' with { type: 'json' }

// Exercise the board with real GLBs and recorded turns, without a browser or a room.
async function board(t, opponent = 'undead', reverse = false, home = 'undead') {
  const hooks = registerHooks({
    resolve(name, context, next) {
      return next(/^\.\.?\/[\w/]+$/.test(name) ? name + '.ts' : name, context)
    },
  })
  globalThis.window = { matchMedia: () => ({ matches: false }) }
  globalThis.self = { URL }
  globalThis.document = {
    createElement: () => ({
      getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
    }),
  }
  t.after(() => {
    hooks.deregister()
    delete globalThis.window
    delete globalThis.self
    delete globalThis.document
  })
  t.mock.method(TextureLoader.prototype, 'loadAsync', async () => new Texture())
  t.mock.method(TextureLoader.prototype, 'load', (_, loaded) => loaded(new Texture()))
  t.mock.method(GLTFLoader.prototype, 'loadAsync', async function (url) {
    const bytes = await readFile(new URL('../public' + url, import.meta.url))
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  })
  const { army } = await import('../src/army.ts')
  const scene = new Scene()
  const races = reverse ? { human: opponent, orc: home } : { human: home, orc: opponent }
  const models = await army(scene, new Texture(), undefined, races)
  return { models, scene }
}

test('enlarged elf and undead pieces keep tile clearance and reflect at the beam axis', async (t) => {
  const { models } = await board(t, 'elf')
  const { face } = await import('../src/motion.ts')
  const { beamHeight } = await import('../src/vehicles.ts')
  const roles = ['source', 'core', 'mirror', 'prism', 'shield']
  const units = ['human', 'orc'].flatMap((side, row) =>
    roles.map((role, col) => ({ id: side + role, side, role, at: [col, row], facing: 0 })))
  models.sync(units)
  models.sync(units)
  models.update(0.1)
  const center = new Vector3(0, beamHeight, 0)
  for (const [model, unit] of models.byCell) {
    model.position.set(0, 0, 0)
    const pane = model.getObjectByName(unit.race === 'elf' ? 'Reflector' : 'Gateway')
    if (unit.role === 'mirror' || unit.role === 'prism') {
      assert.ok(pane)
      model.updateMatrixWorld(true)
      const { x, y: height, z } = new Box3().setFromObject(pane, true).getSize(new Vector3())
      if (unit.race === 'elf' && unit.role === 'prism') {
        assert.ok(Math.hypot(x, z) > 0.58 && height > 0.52)
      }
      if (unit.race === 'undead' && unit.role === 'prism') {
        assert.ok(Math.hypot(x, z) > 0.35)
        assert.ok(Math.abs(pane.material.uniforms.halfSize.value.x - 0.156) < 1e-6)
      }
      assert.ok(height > (unit.race === 'elf' ? 0.41 : 0.49), unit.id + ' height ' + height)
    }
    for (let step = 0; step <= (unit.role === 'core' ? 0 : 8); step++) {
      face(model, -step * Math.PI / 16)
      model.updateMatrixWorld(true)
      const box = new Box3()
      model.traverse((part) => {
        // Exclude contact shadows, indicators and the shader-projected vortex.
        if (part.isMesh && part.castShadow) box.expandByObject(part, true)
      })
      assert.ok(!box.isEmpty())
      if (unit.race === 'elf' && unit.role === 'shield') {
        assert.ok(box.max.y > 0.62 && box.min.y < 0.01)
      }
      if (unit.race === 'undead' && unit.role === 'prism') {
        assert.ok(box.max.x < 0.46 && box.min.x > -0.46)
        assert.ok(box.max.z < 0.46 && box.min.z > -0.46)
      }
      for (const axis of ['x', 'z']) {
        assert.ok(box.min[axis] > -0.5 && box.max[axis] < 0.5, unit.race + ' ' + unit.role + ' ' + axis)
      }
      if (!pane || step % 8) continue
      const normal = pane.getWorldDirection(new Vector3())
      for (const [x, z] of [[1, 0], [0, -1], [-1, 0], [0, 1]]) {
        const dir = new Vector3(x, 0, z)
        const hit = new Raycaster(center.clone().sub(dir), dir).intersectObject(model)[0]
        assert.ok(hit)
        assert.equal(hit.object === pane, unit.role === 'prism' || dir.dot(normal) < 0)
        if (hit.object === pane) assert.ok(hit.point.distanceTo(center) < 1e-6)
      }
    }
  }
})

test('the enlarged Reaper keeps its jaws clear of the beam through recoil', async (t) => {
  const { models } = await board(t)
  models.sync([{ id: 'gun', side: 'human', role: 'source', at: [4, 4], facing: 0 }])
  const gun = models.get('gun')
  const origin = gun.getObjectByName('BeamOrigin')
  const jaws = []
  for (const name of ['Cranium', 'Mandible']) {
    gun.getObjectByName(name).traverse((part) => {
      if (part.isMesh && part.castShadow) jaws.push(part)
    })
  }
  assert.ok(jaws.length >= 4)
  for (const time of [0, 1.1, 1.19, 2.28]) {
    gun.userData.reaperTime = time
    models.update(0.01)
    gun.updateMatrixWorld(true)
    const start = origin.getWorldPosition(new Vector3())
    assert.ok(Math.abs(start.y - 0.34) < 1e-6)
    const ray = new Raycaster(start, new Vector3(0, 0, -1))
    assert.equal(ray.intersectObjects(jaws, false).length, 0)
  }
})

test('the World Ash keeps its heart clear, regrows after travel and separates on impact', async (t) => {
  const { models } = await board(t, 'elf')
  const { fracture, variation } = await import('../src/fracture.ts')
  const unit = { id: 'ash', side: 'orc', role: 'core', at: [4, 4], facing: 2 }
  models.sync([unit])
  const tree = models.get(unit.id)
  const heart = tree.getObjectByName('Nucleus')
  const heartwood = tree.getObjectByName('WestHeartwood').material
  assert.equal(heartwood.name, 'AshTimber')
  for (const k of [0, 2, 4, 7, 9, 11]) {
    const root = tree.getObjectByName('Roots' + k + 'Bark')
    assert.equal(root.material, heartwood)
    assert.ok(root.geometry.boundingBox.min.y <= 0 && root.geometry.boundingBox.min.y > -.005)
  }
  for (const name of ['Palace', 'HighSpire', 'Spire0', 'Spire1']) {
    const section = tree.getObjectByName(name)
    assert.ok(section.getObjectByName(name + 'Gold').isMesh)
    assert.ok(section.getObjectByName(name + 'Windows').isMesh)
  }
  const bough = tree.getObjectByName('Bough0')
  const start = bough.quaternion.clone()
  const at = tree.position.clone().setY(0.34)
  for (let i = 0; i < 8; i++) {
    models.update(0.5)
    tree.updateMatrixWorld(true)
    assert.ok(heart.getWorldPosition(new Vector3()).distanceTo(at) < 1e-6)
    for (const z of [-1, 1]) {
      const ray = new Raycaster(at.clone().add(new Vector3(0, 0, z)), new Vector3(0, 0, -z))
      assert.equal(ray.intersectObject(tree)[0].object.name, 'Nucleus')
    }
  }
  assert.ok(bough.quaternion.angleTo(start) > 0.001)
  const move = models.move({ unit: unit.id, kind: 'step', to: 45 }, () => {})
  move(move.seconds / 2)
  assert.equal(tree.visible, false)
  move(move.seconds)
  assert.ok(tree.visible && tree.position.distanceTo(new Vector3(0.5, 0, 0.5)) < 1e-6)
  const hit = fracture(tree, new Vector3(0, 0, -1), variation('ash'))
  hit.update(1.4)
  for (const name of ['HighSpire', 'SunArc0', 'Trunk0', 'Bough0']) {
    const fragment = hit.root.getObjectByName(name)
    assert.ok(fragment.position.toArray().every(Number.isFinite))
    assert.ok(fragment.quaternion.angleTo(start) > 0.001)
  }
  hit.dispose()
})

test('elven flames stay planted on the tile as they grow from the roots', async (t) => {
  const { models, scene } = await board(t, 'elf')
  const { collision } = await import('../src/impactEffects.ts')
  for (const role of ['core', 'shield', 'mirror', 'prism']) {
    const unit = { id: 'burn-' + role, side: 'orc', role, at: [2, 7], facing: 1 }
    models.sync([unit])
    const tree = models.get(unit.id)
    const contact = tree.position.clone().setY(.34)
    const hit = collision(scene, tree, unit, false, contact, new Vector3(0, 0, 1), 'ash', false)
    const fire = scene.getObjectByName('GroveFire')
    assert.ok(fire)
    const initial = fire.instanceMatrix.array.slice()
    let active = 0
    for (const t of [0, .19, .32, .48, .7, 1.12, hit.duration]) {
      hit.update(t)
      const data = fire.instanceMatrix.array
      for (let i = 0; i < data.length; i += 16) {
        assert.ok(data[i + 13] >= 0 && data[i + 13] <= .005)
        assert.equal(data[i + 12], initial[i + 12])
        assert.equal(data[i + 14], initial[i + 14])
        if (t === 0 || t === hit.duration) assert.equal(data[i + 5], 0)
        if (t === .48 && data[i + 5] > .01) active++
      }
    }
    assert.ok(active > 0, role)
    hit.dispose()
    assert.equal(scene.getObjectByName('GroveFire'), undefined)
  }
})

test('undead replays use both armies through the final citadel hit', async (t) => {
  const { models, scene } = await board(t)
  const { strikes } = await import('../src/strike.ts')
  const undead = (race) => assert.equal(race, 'undead')
  const audio = {
    cancel() {}, follow() {}, arrive() {}, prepare: undead, charge: undead, fire: undead, reflect: undead,
    impact(beam, target) { undead(beam); undead(target) },
  }
  const pulse = strikes(scene, models, { shadowMap: {} }, audio)
  const { initial, turns, winner } = recordings[0]
  let state = { units: initial, side: 'human' }
  for (const { action } of turns) {
    models.sync(state.units)
    pulse.occupy(state.units)
    const { state: next, turn } = play(state, action)
    const gun = models.source(state.side)
    assert.equal(gun.userData.team, state.side)
    assert.ok(gun.userData.reaper)
    let hits = 0
    const move = models.move(action, () => pulse.start(turn.shot, gun, action.unit, () => hits++))
    move(move.seconds / 2)
    move(move.seconds)
    for (let frame = 0; pulse.update(.1); frame++) {
      models.update(.1)
      assert.ok(frame < 200)
    }
    assert.equal(hits, Number(turn.shot.end === 'hit'))
    state = next
  }
  assert.equal(state.winner, winner)
  pulse.cancel(true)
})

test('the transfer hand emerges inside its portal at board scale', async (t) => {
  const { models, scene } = await board(t)
  const point = new Vector3()
  for (const role of ['mirror', 'prism', 'shield']) {
    models.sync([{ id: role, role, side: 'human', at: [4, 4], facing: 0 }])
    const from = models.get(role).position.clone()
    const move = models.move({ unit: role, kind: 'step', to: 45 }, () => {})
    const palm = scene.getObjectByName('Grasp').parent.getObjectByName('Palm')
    let radius = 0
    for (let tick = 8; tick <= 43; tick++) {
      move.sample(tick / 100)
      scene.updateMatrixWorld(true)
      for (let i = 0; i < palm.geometry.attributes.position.count; i++) {
        palm.getVertexPosition(i, point).applyMatrix4(palm.matrixWorld).sub(from)
        if (Math.abs(point.y - .012) < .02) radius = Math.max(radius, Math.hypot(point.x, point.z))
      }
    }
    assert.ok(radius > 0 && radius <= .495, role + ' radius ' + radius)
    move(move.seconds)
  }
})

test('only the acting army supplies the transport for a cross-army swap', async (t) => {
  const { models, scene } = await board(t, 'orc')
  for (const side of ['human', 'orc']) {
    models.sync([
      { id: side + '1', role: 'prism', at: [4, 4], facing: 0, side },
      { id: side + '2', role: 'shield', at: [5, 4], facing: 2, side: side === 'human' ? 'orc' : 'human' },
    ])
    const move = models.move({ unit: side + '1', kind: 'swap', to: 45 }, () => {})
    assert.equal(models.get(side + '1').userData.team, undefined)
    move.sample(.5)
    assert.equal(!!scene.getObjectByName('Digit0'), side === 'human')
    assert.equal(models.get(side + '2').position.y < 0, side === 'human')
    move(move.seconds)
    assert.equal(scene.getObjectByName('Digit0'), undefined)
  }
  const core = { id: 'keep', side: 'human', role: 'core', facing: 0, at: [4, 4] }
  models.sync([core])
  const throne = models.get(core.id)
  const soul = throne.getObjectByName('Nucleus')
  const move = models.move({ unit: core.id, kind: 'step', to: 55 }, () => {})
  move.sample(.5)
  assert.ok(soul.scale.x > 1)
  models.sync([core])
  assert.equal(soul.scale.x, 1)
  assert.equal(throne.position.y, 0)
})

for (const opponent of ['human', 'elf', 'orc']) {
  test('the ' + opponent + ' army keeps its own models when facing undead in the second seat', async (t) => {
    const { models } = await board(t, opponent, true)
    models.sync(recordings[0].initial)
    assert.ok(models.source('orc').userData.reaper)
    assert.ok(!models.source('human').userData.reaper)
    for (const [model, unit] of models.byCell) {
      assert.equal(unit.race, unit.side === 'orc' ? 'undead' : opponent)
      assert.equal(model.userData.team, undefined)
    }
  })
}

test('both orc armies keep independent lacquer and share one atlas per piece', async (t) => {
  const { models } = await board(t, 'orc', false, 'orc')
  const roles = ['source', 'core', 'mirror', 'prism', 'shield']
  models.sync(['human', 'orc'].flatMap((side, row) =>
    roles.map((role, col) => ({ id: side + role, role, side, at: [col, row], facing: 0 }))))
  models.update(.1)
  const atlases = new Set()
  for (const role of roles) {
    const textures = new Set()
    for (const side of ['human', 'orc']) {
      let painted = 0
      models.get(side + role).traverse((mesh) => {
        if (!mesh.isMesh || mesh.material.name !== 'ScrapPaint') return
        painted++
        assert.equal(!!mesh.material.defines?.BLUE_PLATES, side === 'human', side + role)
        assert.ok(mesh.material.map?.isTexture)
        assert.equal(mesh.geometry.attributes.uv.count, mesh.geometry.attributes.position.count)
        textures.add(mesh.material.map)
        atlases.add(mesh.material.map)
      })
      assert.ok(painted > 0, side + role)
    }
    assert.equal(textures.size, 1, role)
  }
  assert.equal(atlases.size, roles.length)
})

test('undead share each painted atlas across poses and isolate the two teams', async (t) => {
  const { models } = await board(t)
  const roles = ['source', 'core', 'mirror', 'prism', 'shield']
  models.sync(['human', 'orc'].flatMap((side, row) =>
    roles.map((role, col) => ({ id: side + role, role, side, at: [col, row], facing: 0 }))))
  models.update(.1)
  const atlases = new Set()
  for (const role of roles) {
    const finishes = ['human', 'orc'].map((side) => {
      const paints = new Set()
      models.get(side + role).traverse((part) => {
        if (!part.isMesh || !part.material.map || !part.material.bumpMap) return
        assert.equal(part.material.map, part.material.bumpMap)
        assert.equal(part.geometry.attributes.uv.count, part.geometry.attributes.position.count)
        paints.add(part.material)
      })
      assert.equal(paints.size, 1, role)
      return [...paints][0]
    })
    assert.notEqual(finishes[0], finishes[1])
    assert.equal(finishes[0].map, finishes[1].map)
    atlases.add(finishes[0].map)
  }
  assert.equal(atlases.size, roles.length)
})

test('two packs use all five roles and exchange diagonally without changing either facing', async (t) => {
  const { models, scene } = await board(t, 'beast', false, 'beast')
  const roles = ['source', 'core', 'mirror', 'prism', 'shield']
  const units = ['human', 'orc'].flatMap((side, row) => roles.map((role, x) =>
    ({ id: side + role, side, role, at: [x, row], facing: row ? 2 : 1 })))
  models.sync(units)
  models.update(.016)
  for (const side of ['human', 'orc']) {
    for (const [i, tag] of ['howl', 'emberCrown', 'boarMoon', 'stagCrown', 'grizzly'].entries()) {
      const model = models.get(side + roles[i])
      assert.ok(model.userData[tag], tag)
      assert.equal(model.userData.team, side)
    }
    const glass = models.get(side + 'mirror').getObjectByName('Reflector')
    assert.equal(!!glass.material.defines.WINTER_PACK, side === 'human')
  }
  const prism = models.get('humanprism')
  const shield = models.get('orcshield')
  const a = prism.position.clone(), b = shield.position.clone()
  const qa = prism.quaternion.clone(), qb = shield.quaternion.clone()
  const bears = () => scene.children.filter(o => o.name === 'BearPush' && o.visible)
  const swap = models.move({ unit: 'humanprism', kind: 'swap', to: 14 }, () => {})
  assert.equal(swap.seconds, 2.78)
  swap.sample(.45)
  assert.equal(bears().length, 2)
  swap.sample(.57)
  assert.ok(prism.position.distanceTo(shield.position) >= .98)
  swap(3)
  assert.ok(prism.position.equals(b) && shield.position.equals(a))
  assert.ok(prism.quaternion.equals(qa) && shield.quaternion.equals(qb))
  assert.equal(bears().length, 0)
  models.sync(units)
  const step = models.move({ unit: 'orcshield', kind: 'step', to: 24 }, () => {})
  step.sample(.4)
  assert.equal(bears().length, 1)
  models.sync(units)
  assert.equal(bears().length, 0)
  const burn = models.move({ unit: 'humancore', kind: 'step', to: 11 }, () => {})
  burn.sample(.5)
  const wood = models.get('humancore').getObjectByName('Totems')
  assert.equal(wood.visible, false)
  burn(4)
  assert.equal(wood.visible, true)
})
