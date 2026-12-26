import * as T from 'three'

function light(model: T.Group, name: string) {
  const mesh = model.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  // The gem and eyes can flare independently on two adjacent shields.
  if (!mesh.material.userData.personal) {
    mesh.material = mesh.material.clone()
    mesh.material.userData.personal = true
  }
  return mesh.material.emissive
}

export function sealImpact(model: T.Group) {
  const lock = model.getObjectByName('Seal')!
  const skull = model.getObjectByName('Skull')!
  const gem = light(model, 'Amethyst')
  const eyes = light(model, 'Embers')
  const chains = Array.from({ length: 4 }, (_, i) => model.getObjectByName('Chain' + i)!)
  const smooth = T.MathUtils.smootherstep
  return (t: number) => {
    const surge = smooth(t, 0, 0.11) * (1 - smooth(t, 0.16, 0.7))
    const wake = smooth(t, 0.1, 0.28) * (1 - smooth(t, 0.43, 0.86))
    gem.setRGB(surge * 1.5, surge * 0.29, surge * 3)
    eyes.setRGB(wake * 2, wake * 0.32, wake * 4)
    skull.rotation.x = -0.16 * wake
    lock.position.z = -0.022 * surge
    // Scale along the depth of the lid, leaving the outside anchors seated.
    for (const [i, chain] of chains.entries()) {
      chain.scale.z = 1 - 0.11 * surge + 0.034 * Math.sin(40 * t + i) * wake
      chain.position.z = 0.057 * (1 - chain.scale.z)
    }
  }
}
