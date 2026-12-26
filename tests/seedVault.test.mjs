import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { AnimationMixer, Box3, Raycaster, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { face, turnAround } from '../src/motion.ts'

const bytes = await readFile(new URL('../public/art/seed-vault.glb', import.meta.url))
const loader = new GLTFLoader()
// Use the embedded PNG bytes directly in Node, which has no bitmap decoder.
loader.register((parser) => ({
  name: 'SeedVaultAtlas',
  async loadTexture(id) {
    const doc = parser.json
    const data = doc.images[doc.textures[id].source]
    assert.equal(data.mimeType, 'image/png')
    return new Texture(Buffer.from(await parser.getDependency('bufferView', data.bufferView)))
  },
}))
const { scene, animations } = await loader.parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  '',
)
turnAround(scene)
test('Seed Vault shares oak at runtime and embeds just the painted amber and gate', () => {
  // Hash the PNG without GLB padding so tests do not need the source artwork.
  const digest = 'adcb77c651be275b1d8986507f90d51b8dc1bd982843f2b10838ecd6b5bbcf37'
  for (const name of ['Nucleus', 'Arcades']) {
    const png = scene.getObjectByName(name).material.map.image
    assert.equal(createHash('sha256').update(png.subarray(0, 3413039)).digest('hex'), digest, name)
  }
  for (const name of ['Roots', 'Ramparts']) {
    const part = scene.getObjectByName(name)
    assert.equal(part.material.name, 'OakRoots')
    assert.notEqual(part.material, scene.getObjectByName('Vines').material)
  }
  const offsets = new Set()
  for (const name of ['West', 'East', 'Cowl']) {
    const part = scene.getObjectByName(name)
    assert.equal(part.material.name, 'OakHusk')
    assert.equal(part.material.map, null)
    const { uv } = part.geometry.attributes
    offsets.add(uv.getX(36))
    // Along each meridian the oak must run from the base to the tip.
    for (let row = 1; row <= 85; row++) {
      const n = row * 73 + 36
      assert.ok(uv.getY(n) > uv.getY(n - 73) && uv.getY(n) < 1)
    }
  }
  assert.equal(offsets.size, 3)
  scene.traverse((part) => {
    if (part.isMesh)
      for (const attr of Object.values(part.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite))
  })
})

test('Seed Vault opens its gate to the enemy on both sides of the board', () => {
  const model = scene.clone()
  for (const [facing, north] of [
    [0, 1],
    [2, -1],
  ]) {
    face(model, (-facing * Math.PI) / 2)
    model.updateMatrixWorld()
    const look = (z) =>
      new Raycaster(new Vector3(0.009 * -z, 0.35, -z), new Vector3(0, 0, z)).intersectObject(model)[0].object
        .name
    assert.equal(look(north), 'Nucleus')
    assert.notEqual(look(-north), 'Nucleus')
  }
})

test('Seed Vault dome clears the gallery and keeps the seed visible throughout the pulse', () => {
  const model = scene.clone()
  const dome = model.getObjectByName('Dome')
  const heart = model.getObjectByName('Heart')
  const mixer = new AnimationMixer(model)
  mixer.clipAction(animations.find((c) => c.name === 'Pulse')).play()
  const eye = new Raycaster(new Vector3(-0.009, 0.35, -1), new Vector3(0, 0, 1))
  const p = new Vector3()
  for (const time of [0, 1, 2, 3, 4]) {
    mixer.setTime(time)
    model.updateMatrixWorld()
    assert.equal(eye.intersectObject(model)[0].object.name, 'Nucleus')
    const bounds = new Box3().setFromObject(model, true)
    for (const axis of ['x', 'z']) assert.ok(bounds.min[axis] > -0.5 && bounds.max[axis] < 0.5)
    // The top rail sits at height 0.215 around the central drum of radius 0.298.
    let radius = 0
    dome.traverse((part) => {
      if (!part.isMesh) return
      const positions = part.geometry.attributes.position
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld)
        if (p.y < 0.216) radius = Math.max(radius, Math.hypot(p.x, p.z))
      }
    })
    assert.ok(radius > 0 && radius < 0.298, 'Dome foot radius ' + radius)
    if (time === 1) assert.ok(heart.scale.x > 1.01)
    if (time === 3) assert.ok(heart.scale.x < 0.99)
    assert.ok(
      Math.abs(
        model.getObjectByName('WestHinge').rotation.z + model.getObjectByName('EastHinge').rotation.z,
      ) < 1e-6,
    )
  }
})
