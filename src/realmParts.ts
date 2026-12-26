import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { size } from './optics.ts'

type Prop = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
type Extent = [number, number, number]
export const cornerOffset = size / 2 + 0.42

export const frameAssets = {
  hollow: ['hollow-coals', 'hollow-wolf', 'hollow-braid'],
  grove: ['grove-bud', 'grove-bough'],
  veil: ['veil-censer', 'veil-crown'],
} as const

const corners: Record<keyof typeof frameAssets, { y: number, extent: Extent }> = {
  grove: { y: -.17, extent: [.79, 1.4, .73] },
  hollow: { y: -.296, extent: [.93, 1.19, .93] },
  veil: { y: -.19, extent: [.95, 1.36, .95] },
}

export function mountCorner(parent: T.Object3D, prop: Prop, theme: keyof typeof frameAssets) {
  const { y, extent } = corners[theme]
  return mountProp(parent, prop, [cornerOffset, y, cornerOffset], extent, Math.PI / 4)
}

export async function loadFrameParts(theme: keyof typeof frameAssets) {
  const loader = new GLTFLoader()
  const [corner, crest, panel] = await Promise.all(frameAssets[theme].map(async (name) => {
    const gltf = await loader.loadAsync('/art/' + name + '.glb').catch(() => null)
    const part = gltf?.scene.children[0]
    if (!(part instanceof T.Mesh) || !part.material.map) return null
    part.material.map.anisotropy = 8
    return part as Prop
  }))
  return { corner, crest, panel }
}
export type FrameParts = Awaited<ReturnType<typeof loadFrameParts>>

// The source meshes all face +Z. Mount relative to the centre of the measured bounds.
function fit(prop: Prop, dimensions: Extent) {
  const g = prop.geometry
  if (!g.boundingBox) g.computeBoundingBox()
  return new T.Vector3(...dimensions).divide(g.boundingBox!.getSize(new T.Vector3()))
}

export function mountProp(parent: T.Object3D, prop: Prop, at: Extent, dimensions: Extent, yaw = 0) {
  const obj = prop.clone()
  obj.scale.copy(fit(prop, dimensions))
  obj.rotation.y = yaw
  const center = prop.geometry.boundingBox!.getCenter(new T.Vector3())
  obj.position.set(...at).sub(center.multiply(obj.scale).applyQuaternion(obj.quaternion))
  obj.receiveShadow = true
  parent.add(obj)
  return obj
}

// One draw call for all sides. Panels meet under the straps at the centre of each side.
export function frieze(scene: T.Scene, prop: Prop, theme: 'grove' | 'hollow') {
  const scale = fit(prop, theme === 'grove' ? [2.51, .93, .30] : [2.523, .89, .38])
  const y = theme === 'grove' ? -.38 : -.425
  const center = prop.geometry.boundingBox!.getCenter(new T.Vector3()).multiply(scale)
  const panels = new T.InstancedMesh(prop.geometry, prop.material, 16)
  panels.name = prop.name
  panels.receiveShadow = true
  for (let side = 0; side < 4; side++) {
    const turn = new T.Matrix4().makeRotationY(side * Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const at = new T.Vector3((i - 1.5) * size / 4, y, cornerOffset + .017)
      const local = new T.Matrix4().makeScale(scale.x, scale.y, scale.z).setPosition(at.sub(center))
      panels.setMatrixAt(4 * side + i, local.premultiply(turn))
    }
  }
  scene.add(panels)
  return panels
}

// Masks are in the unscaled model coordinates. Only the inlays emit light.
const emission = {
  violet: 'vec3(.46,.035,1.3)*smoothstep(.045,.35,c.b-max(c.r*.56,c.g))',
  seed: `vec3(.73,.28,.015)*smoothstep(.006,.19,c.r-c.b)
    *(1.-smoothstep(.75,1.,length((local.xy-vec2(.029,.145))/vec2(.068,.11))))`,
  bud: `vec3(.65,.31,.028)*smoothstep(.03,.45,c.r-c.b)
    *(1.-smoothstep(.71,1.,length((local.xy-vec2(0.,.74))/vec2(.152,.233))))`,
  eyes: `vec3(2.5,.1,.003)*smoothstep(.018,.09,c.r-3.*c.g)
    *step(abs(abs(local.x)-.115),.046)*step(abs(local.y-.305),.022)`,
  coal: `vec3(2.,.18,.008)*smoothstep(.80,.89,local.y)
    *(1.-smoothstep(.185,.26,length(local.xz)))*smoothstep(.004,.04,c.r-c.g*1.6)`,
}

export function inlay(prop: Prop, time: T.IUniform<number>, kind: keyof typeof emission) {
  const m = prop.material
  m.customProgramCacheKey = () => 'arena-' + kind
  m.onBeforeCompile = (s) => {
    s.uniforms.pulseTime = time
    const glow = emission[kind]
    s.vertexShader = 'varying vec3 local;\n' + s.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n local=position;',
    )
    s.fragmentShader = 'varying vec3 local; uniform float pulseTime;\n' + s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 c=diffuseColor.rgb;
       totalEmissiveRadiance += (${glow}) * (.82 + .18*sin(pulseTime*2.4+local.y*7.));`,
    )
  }
}
