import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { loadMiniature } from './loadMiniature.mjs'
import { armyRaces } from '../src/armyRaces.ts'
import { applyTeamColors } from '../src/teamColors.ts'
import { seasonalSkin } from '../src/groveMotion.ts'

test('seats select both armies independently, including mirror matches and legacy rooms', () => {
  assert.deepEqual(armyRaces(), { human: 'human', orc: 'orc' })
  assert.deepEqual(armyRaces({ orc: { race: 'elf' } }), { human: 'human', orc: 'elf' })
  for (const human of ['human', 'orc', 'elf', 'undead', 'beast']) {
    for (const orc of ['human', 'orc', 'elf', 'undead', 'beast']) {
      assert.deepEqual(armyRaces({ human: { race: human }, orc: { race: orc } }), { human, orc })
    }
  }
})

test('team shaders isolate both finishes without rotating models or recoloring the template', () => {
  for (const race of ['human', 'orc', 'elf', 'undead']) {
    const root = new T.Group()
    root.rotation.y = Math.PI / 2
    const material = new T.MeshStandardMaterial({ vertexColors: true })
    material.name = race === 'undead' ? 'Antique' : 'Grove'
    const mesh = new T.Mesh(new T.BoxGeometry(), material)
    mesh.geometry.setAttribute('_wear', new T.Float32BufferAttribute([1], 1))
    root.add(mesh)
    const [left, right] = ['human', 'orc'].map((side) => {
      const model = root.clone()
      applyTeamColors(model, { side, role: 'mirror' }, race)
      assert.equal(model.userData.team, side)
      assert.equal(model.rotation.y, root.rotation.y)
      assert.equal(model.children[0].geometry, mesh.geometry)
      return model
    })
    const a = left.children[0].material
    const b = right.children[0].material
    if (race !== 'elf') assert.notEqual(a, b)
    if (race === 'human') {
      assert.equal(a, material)
      assert.match(b.customProgramCacheKey(), /^crimson-/)
    } else if (race === 'orc') {
      assert.equal(a.defines.BLUE_PLATES, 1)
      assert.equal(b, material)
    } else if (race === 'undead') {
      assert.equal(b, material)
      const shader = { fragmentShader: '#include <roughnessmap_fragment>' }
      a.onBeforeCompile(shader)
      assert.match(shader.fragmentShader, /blued/)
    } else {
      assert.equal(a, material)
      assert.equal(b, material)
    }
    assert.equal(material.defines.SEASON, undefined)
    assert.equal(material.defines.BLUE_PLATES, undefined)
  }
})

test('elves share an atlas while turquoise leaves and silvering survive the move', () => {
  const base = new T.Group()
  const bark = new T.MeshStandardMaterial({ map: new T.Texture() })
  bark.name = 'GrovePaint'
  const silvering = { value: new T.Color(1, 1, 1) }
  const clock = { value: 0 }
  const glass = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({ uniforms: { silvering } }))
  const rim = new T.Mesh(new T.BoxGeometry(), new T.ShaderMaterial({ uniforms: { clock, tint: { value: new T.Color() } } }))
  glass.name = 'Reflector'
  rim.name = 'HousingLights'
  base.add(new T.Mesh(new T.BoxGeometry(), bark), glass, rim)
  const finishes = ['human', 'orc'].map(side => {
    const piece = base.clone()
    applyTeamColors(piece, { side, role: 'mirror' }, 'elf')
    const finish = piece.children[0].material
    assert.equal(finish.map, bark.map)
    assert.equal(finish.defines.GROVE_TURQUOISE, side === 'human' ? 1 : undefined)
    assert.equal(bark.defines.GROVE_TURQUOISE, undefined)
    assert.equal(piece.getObjectByName('HousingLights').material.uniforms.clock, clock)
    const tint = piece.getObjectByName('Reflector').material.uniforms.silvering
    assert.ok(tint.value.toArray().every(channel => Math.abs(channel - 1) < .25))
    assert.ok(tint.value.g >= Math.max(tint.value.r, tint.value.b))
    const motion = seasonalSkin(piece)
    assert.equal(piece.getObjectByName('Reflector').material.uniforms.silvering, tint)
    motion.dispose()
    assert.equal(piece.children[0].material, finish)
    return tint.value.getHex()
  })
  assert.notEqual(finishes[0], finishes[1])
  assert.equal(silvering.value.getHex(), 0xffffff)
})

test('all five elven models use the cool finish only on the turquoise side', async () => {
  for (const [role, asset] of Object.entries({
    source: 'equinox', core: 'world-ash', shield: 'ridge', mirror: 'moon-dew', prism: 'twin-leaf',
  })) {
    const template = await loadMiniature(asset)
    const cool = template.clone()
    const green = template.clone()
    applyTeamColors(cool, { role, side: 'human' }, 'elf')
    applyTeamColors(green, { role, side: 'orc' }, 'elf')
    const painted = new Set()
    cool.traverse(part => {
      if (part.material?.name !== 'GrovePaint') return
      const natural = green.getObjectByName(part.name).material
      assert.equal(natural, template.getObjectByName(part.name).material)
      assert.equal(natural.defines.GROVE_TURQUOISE, undefined)
      assert.equal(part.material.defines.GROVE_TURQUOISE, 1)
      assert.equal(natural.map, part.material.map)
      painted.add(part.material)
    })
    assert.equal(painted.size, 1, asset)
    if (role === 'mirror' || role === 'prism') {
      const rim = role === 'mirror' ? 'Goldwork' : 'Filigree'
      assert.notEqual(cool.getObjectByName(rim).material, green.getObjectByName(rim).material)
    }
  }
})

test('undead keep ivory on both sides and the original violet portal on the right', () => {
  const model = new T.Group()
  const ivory = new T.MeshStandardMaterial()
  ivory.name = 'Fossil'
  const pane = new T.ShaderMaterial({ uniforms: { clock: { value: 0 } } })
  model.add(new T.Mesh(new T.BoxGeometry(), ivory), new T.Mesh(new T.PlaneGeometry(), pane))
  for (const side of ['human', 'orc']) {
    const piece = model.clone()
    applyTeamColors(piece, { side, role: 'mirror' }, 'undead')
    assert.equal(piece.children[0].material, ivory)
    const magic = piece.children[1].material
    assert.equal(magic.uniforms.clock, pane.uniforms.clock)
    assert.equal(magic === pane, side === 'orc')
    const shader = { fragmentShader: '#include <colorspace_fragment>' }
    magic.onBeforeCompile(shader)
    assert.equal(shader.fragmentShader.includes('violet'), side === 'human')
  }
})
