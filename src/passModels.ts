import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { size } from './optics.ts'

const half = size / 2
export const brazierOffset = half + 0.413
const sections = 8

// Each GLB is one indexed mesh, centred on X/Z with its facade facing +Z.
export async function loadPassModels() {
  const loader = new GLTFLoader()
  async function load(name: string) {
    const gltf = await loader.loadAsync('/art/pass-' + name + '.glb').catch(() => null)
    const part = gltf?.scene.children[0]
    if (!(part instanceof T.Mesh) || !part.material.map) return null
    part.material.map.anisotropy = 8
    return part
  }
  const [beacon, arcade] = await Promise.all([load('beacon'), load('arcade')])
  return { beacon, arcade }
}

export type PassModels = Awaited<ReturnType<typeof loadPassModels>>

// Keep repeated geometry out of the non-indexed static frame bake.
export function installPassModels(scene: T.Scene, { beacon, arcade }: PassModels) {
  function repeat(part: T.Mesh, count: number, width: number, height: number, depth: number, bottom: number) {
    const geo = part.geometry
    geo.computeBoundingBox()
    const bounds = geo.boundingBox!
    const center = bounds.getCenter(new T.Vector3())
    const scale = new T.Vector3(width, height, depth).divide(bounds.getSize(new T.Vector3()))
    const batch = new T.InstancedMesh(geo, part.material, 4 * count)
    batch.name = part.name
    batch.receiveShadow = true
    batch.castShadow = part === beacon
    const local = new T.Matrix4().makeScale(scale.x, scale.y, scale.z)
    // The two cleaner enamel faces of the pedestal point towards -X and -Z.
    if (part === beacon) local.makeRotationY(Math.PI).scale(scale)
    const origin = new T.Vector3(center.x, bounds.min.y, center.z).applyMatrix4(local)
    for (let i = 0; i < 4; i++) {
      const rotation = new T.Matrix4().makeRotationY(i * Math.PI / 2)
      for (let j = 0; j < count; j++) {
        const x = part === beacon ? brazierOffset : (j + 0.5) * size / count - half
        const z = part === beacon ? brazierOffset : half + 0.25
        local.setPosition(x - origin.x, bottom - origin.y, z - origin.z)
        batch.setMatrixAt(i * count + j, new T.Matrix4().multiplyMatrices(rotation, local))
      }
    }
    scene.add(batch)
  }
  if (beacon) repeat(beacon, 1, 0.89, 1.06, 0.89, -0.576)
  if (arcade) repeat(arcade, sections, size / sections + 0.05, 0.56, 0.46, -0.55)
}
