import * as T from 'three'
import { foundryMetal } from './forge.ts'

// Only the moving teeth and lower jaw need individual materials.
// The rest of the shield can share the same weathered iron across the army.
export function prepareMaw(model: T.Group) {
  model.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    mesh.castShadow = mesh.receiveShadow = true
    if (mesh.name === 'TusksCeramic' || mesh.name === 'JawCeramic') mesh.material = mesh.material.clone()
    if (mesh.material instanceof T.MeshStandardMaterial) foundryMetal(mesh.material)
  })
}

export function mawImpact(model: T.Group) {
  const jaw = model.getObjectByName('Mandible')
  const teeth = model.getObjectByName('TusksCeramic')
  const chin = model.getObjectByName('JawCeramic')
  if (!jaw || !(teeth instanceof T.Mesh) || !(chin instanceof T.Mesh)) return
  const enamel: T.MeshStandardMaterial = teeth.material
  const iron: T.MeshStandardMaterial = chin.material
  const orange = new T.Color(0xff4b08)
  const smooth = T.MathUtils.smootherstep
  return (t: number) => {
    const close = smooth(t, 0, 0.17) * (1 - smooth(t, 0.25, 0.73))
    jaw.rotation.x = 0.202 * close
    const heat = smooth(t, 0, 0.095) * (1 - smooth(t, 0.16, 0.88))
    enamel.emissive.copy(orange).multiplyScalar(heat * 1.6)
    iron.emissive.copy(orange).multiplyScalar(heat * 0.24)
  }
}
