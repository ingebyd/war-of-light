import * as T from 'three'
import { salvage } from './crucible'
import { bake, box, cyl, group, mat } from './shapes'

// A link is centred on its pin. Build upwards from the clevis so no link
// changes size and the moving end always stays engaged with the hook.
function chain(parent: T.Group, link: T.Mesh) {
  const links = new T.InstancedMesh(link.geometry, link.material, 64)
  const { pitch } = link.userData
  links.name = 'HoistChain'
  links.castShadow = links.receiveShadow = true
  links.frustumCulled = false
  links.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(links)
  const pose = new T.Matrix4()
  return (bottom: number) => {
    links.count = Math.min(links.instanceMatrix.count, Math.max(0, Math.ceil(-bottom / pitch)))
    for (let i = 0; i < links.count; i++) {
      pose.makeRotationY(i * Math.PI / 2 + 0.22)
      pose.setPosition(0, bottom + i * pitch, 0)
      links.setMatrixAt(i, pose)
    }
    links.instanceMatrix.needsUpdate = true
  }
}

function spreader(parent: T.Group) {
  const iron = mat(0x756055, 0.29)
  const red = mat(0x972f22, 0.24)
  const brass = mat(0xb48659, 0.32)
  for (const metal of [iron, red, brass]) salvage(metal)
  const beam = group(parent)
  beam.name = 'SwapBeam'
  const rail = group(beam)
  box(rail, iron, 1, 0.073, 0.071)
  for (const sign of [-1, 1]) box(rail, red, 1, 0.019, 0.116, 0, sign * 0.043, 0, 0.005)
  bake(rail)
  const brackets = [-1, 0, 1].map((sign) => {
    const bracket = group(beam)
    box(bracket, iron, 0.135, 0.126, 0.13, 0, 0, 0, 0.014)
    box(bracket, red, 0.095, 0.104, 0.144, 0, 0, 0, 0.009)
    cyl(bracket, brass, 0.022, 0.022, 0.164, 0, 0, 0, 6).rotation.x = Math.PI / 2
    bake(bracket)
    return (length: number) => (bracket.position.x = length * sign * 0.5)
  })
  // Match the millimetre coordinates and cavity channel used by the orc steel shader.
  beam.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const geometry = part.geometry
    geometry.scale(1000, 1000, 1000)
    part.scale.setScalar(0.001)
    const light = new Float32Array(geometry.attributes.position.count).fill(0.83)
    geometry.setAttribute('_ao', new T.BufferAttribute(light, 1))
  })
  return {
    beam,
    span(length: number) {
      rail.scale.x = length
      for (const slide of brackets) slide(length)
    },
  }
}

export function orcHoist(root: T.Group, source: T.Group) {
  const link = source.getObjectByName('ChainLink') as T.Mesh
  const hook = source.getObjectByName('ForgedHook') as T.Mesh
  const feed = chain(root, link)
  const { beam, span } = spreader(root)
  root.add(hook)
  const ends = [1, -1].map((sign) => {
    const hanger = group(beam)
    const tip = hook.clone()
    hanger.add(tip)
    const run = chain(hanger, link)
    return (radius: number, drop: number) => {
      hanger.position.x = radius * sign
      hanger.rotation.y = -beam.rotation.y
      tip.position.y = drop
      run(drop + tip.userData.firstLink)
    }
  })
  return (model: T.Group, other: T.Group | undefined, heights: number[], cable: number) => {
    const top = model.position.y + heights[0] - root.position.y
    hook.visible = !other
    beam.visible = !!other
    if (!other) {
      hook.position.y = T.MathUtils.lerp(-0.62, top - 0.022, cable)
      feed(hook.position.y + hook.userData.firstLink)
      return
    }

    // Both hook tips meet their own socket while the spreader stays level.
    const next = other.position.y + heights[1] - root.position.y
    const dx = model.position.x - other.position.x
    const dz = model.position.z - other.position.z
    const length = Math.hypot(dx, dz) * T.MathUtils.lerp(0.44, 1, cable)
    beam.rotation.y = -Math.atan2(dz, dx) - root.rotation.y
    beam.position.y = T.MathUtils.lerp(-0.23, Math.max(top, next) + 0.57, cable)
    feed(beam.position.y + 0.068)
    span(length)
    ends[0](length / 2, T.MathUtils.lerp(-0.51, top - beam.position.y - 0.022, cable))
    ends[1](length / 2, T.MathUtils.lerp(-0.51, next - beam.position.y - 0.022, cable))
  }
}
