import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Keep the actual scene, meshes, material bindings and UVs. Only skip browser
// image decoding, which needs blob URLs and an HTMLImageElement.
export async function loadMiniature(name) {
  return (await loadAsset(name)).scene
}

export async function loadAsset(name) {
  const bytes = await readFile(new URL('../public/art/' + name + '.glb', import.meta.url))
  const loader = new GLTFLoader()
  loader.register((parser) => ({
    name: 'EmbeddedAtlas',
    async loadTexture(id) {
      const doc = parser.json
      const image = doc.images[doc.textures[id].source]
      const data = Buffer.from(await parser.getDependency('bufferView', image.bufferView))
      assert.equal(image.mimeType, 'image/jpeg')
      assert.equal(data.readUInt16BE(0), 0xffd8)
      assert.equal(data.readUInt16BE(data.length - 2), 0xffd9)
      return new Texture(data)
    },
  }))
  return loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '',
  )
}
