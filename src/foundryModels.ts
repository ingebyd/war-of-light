import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { size } from './optics.ts'

const edge = size / 2 + 0.4

export async function loadFoundryModels() {
  const loader = new GLTFLoader()
  async function load(name: string) {
    const gltf = await loader.loadAsync('/art/foundry-' + name + '.glb').catch(() => null)
    const part = gltf?.scene.children[0]
    if (!(part instanceof T.Mesh) || !part.material.map) return null
    part.material.map.anisotropy = 8
    return part
  }
  const [jaw, winch, armour] = await Promise.all([load('jaw'), load('winch'), load('armour')])
  return { jaw, winch, armour }
}

export type FoundryModels = Awaited<ReturnType<typeof loadFoundryModels>>

// Only the orange furnace slots should glow. Leave the painted steel unlit by the coals.
function stoke(material: T.MeshStandardMaterial, heat: { value: number }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.coals = heat
    shader.fragmentShader = 'uniform float coals;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 c = diffuseColor.rgb;
       float openSlot = smoothstep(.17,.58,c.r) * smoothstep(.017,.085,c.g) * (1.-smoothstep(.01,.06,c.b));
       totalEmissiveRadiance += vec3(1.,.22,.008)*openSlot*coals;`,
    )
  }
}

export function installFoundryModels(scene: T.Scene, { jaw, winch, armour }: FoundryModels) {
  // Repeated panels retain their original indexed UVs outside the static frame bake.
  type Mount = [x: number, z: number, width: number, roll?: number]
  function repeat(part: T.Mesh, mounts: Mount[], centerY: number, height: number, depth: number) {
    const geo = part.geometry
    geo.computeBoundingBox()
    const bounds = geo.boundingBox!
    const extent = bounds.getSize(new T.Vector3())
    const origin = bounds.getCenter(new T.Vector3()).negate()
    const batch = new T.InstancedMesh(geo, part.material, mounts.length * 4)
    batch.name = part.name
    batch.receiveShadow = true
    for (let i = 0; i < 4; i++) {
      const turn = new T.Matrix4().makeRotationY(i * Math.PI / 2)
      for (const [j, [x, z, width, roll = 0]] of mounts.entries()) {
        const local = new T.Matrix4().makeRotationZ(roll)
          .scale(new T.Vector3(width, height, depth).divide(extent))
          .setPosition(x, centerY, z)
          .multiply(new T.Matrix4().makeTranslation(origin))
        batch.setMatrixAt(i * mounts.length + j, local.premultiply(turn))
      }
    }
    scene.add(batch)
  }
  if (jaw) repeat(jaw, [[0, edge + .045, 2.04]], -.414, .874, .54)
  if (armour) {
    const panels: Mount[] = []
    for (const d of [-1, 1]) {
      panels.push([d * 1.84, edge + .07, 1.62, d < 0 ? Math.PI : 0])
      panels.push([d * (winch ? 4.36 : 4.56), edge + .07, winch ? 1.34 : 1.66, d > 0 ? Math.PI : 0])
    }
    repeat(armour, panels, -.42, .735, .218)
  }
  const heat = { value: 1 }
  const gears: T.Mesh[] = []
  if (winch) {
    const cog = winch.parent?.getObjectByName('cog')
    stoke(winch.material, heat)
    for (let i = 0; i < 4; i++) {
      const corner = new T.Group()
      corner.rotation.y = i * Math.PI / 2
      scene.add(corner)
      const drum = winch.clone()
      drum.position.set(edge, -.863, edge)
      drum.scale.setScalar(1.09)
      drum.rotation.y = Math.PI / 4
      corner.add(drum)
      if (cog instanceof T.Mesh) {
        const gear = cog.clone()
        drum.add(gear)
        gears.push(gear)
      }
    }
  }
  return (time: number) => {
    heat.value = 1.35 + .26 * Math.sin(time * 7) + .09 * Math.sin(time * 23)
    for (const gear of gears) gear.rotation.y = time * .34
  }
}
