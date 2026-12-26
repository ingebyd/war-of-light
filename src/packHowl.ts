import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { emberVortex } from './beastfolk'
import { halo, radial } from './shapes'

// The Tripo export is split along connected components before import. The
// pelt hangs below the lashings, so a flat cut would leave its ends behind.
export async function loadHowl() {
  const { scene } = await new GLTFLoader().loadAsync('/art/pack-howl.glb')
  scene.name = 'PackHowl'
  scene.userData.howl = true
  const head = scene.getObjectByName('Wolf') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  const eyes = scene.getObjectByName('Eyes') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  head.material.map!.anisotropy = 8
  head.material.roughness = 0.78
  head.material.bumpMap = head.material.map
  head.material.bumpScale = 2.3
  eyes.material = head.material.clone()
  eyes.material.bumpMap = null
  eyes.material.roughness = 0.34
  eyes.material.emissiveMap = eyes.material.map
  eyes.material.emissive.setHex(0xffa034)
  head.add(eyes)
  scene.traverse((part) => {
    if (part instanceof T.Mesh) part.castShadow = part.receiveShadow = true
  })
  // Contact shade stays under each of the four timbers as the yoke turns.
  const base = scene.getObjectByName('Bearing')!
  const shade = new T.MeshBasicMaterial({ map: radial, color: 0x100a06, transparent: true, depthWrite: false })
  const footprint = new T.PlaneGeometry(0.39, 0.39).rotateX(-Math.PI / 2)
  for (const x of [-0.21, 0.21]) {
    for (const z of [-0.216, 0.216]) {
      const contact = new T.Mesh(footprint, shade)
      contact.position.set(x, 0.001, z)
      base.add(contact)
    }
  }

  // The two fangs almost meet at y=.498. Rotate the lower teeth with
  // their jaw and feather the hinge into the carved cheeks.
  const geo = head.geometry
  const pos = geo.getAttribute('position')
  const jaw = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const mane = new T.BufferAttribute(new Float32Array(pos.count * 3), 3)
  const smooth = T.MathUtils.smoothstep
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const angle = -0.146 * smooth(-z, 0.102, 0.194) * (1 - smooth(y, 0.494, 0.502))
    const dy = y - 0.494, dz = z + 0.116
    jaw.setXYZ(i, 0, dy * (Math.cos(angle) - 1) - dz * Math.sin(angle),
      dz * (Math.cos(angle) - 1) + dy * Math.sin(angle))
    const sweep = smooth(z, 0.1, 0.23) * (1 - smooth(y, 0.1, 0.66))
    mane.setXYZ(i, x * 0.09 * sweep, 0.018 * sweep, 0.061 * sweep)
  }
  geo.morphTargetsRelative = true
  geo.morphAttributes.position = [jaw, mane]
  head.updateMorphTargets()
  // As on Cyclops, the first segment descends to the board's beam height.
  const origin = new T.Group()
  origin.name = 'BeamOrigin'
  origin.position.set(0, 0.498, -0.143)
  scene.add(origin)
  return scene
}

export function animateHowl(model: T.Group) {
  const head = model.getObjectByName('Wolf') as T.Mesh
  const eyes = model.getObjectByName('Eyes') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  eyes.material = eyes.material.clone()
  const origin = model.getObjectByName('BeamOrigin')!
  const fire = emberVortex(origin)
  const light = new T.PointLight(0xff3109, 0, 0.28)
  light.position.z = -0.035
  origin.add(light)
  const glow = halo(origin, 0xff3d0a, 0.235, 0, 0, -0.023)
  const smooth = T.MathUtils.smootherstep
  return (dt: number) => {
    const t = model.userData.howlTime ?? 0
    const absorb = model.userData.absorb ?? 0
    const open = smooth(t, 0.06, 1.04) * (1 - smooth(t, 1.46, 2.28))
    const heat = Math.max(absorb, smooth(t, 0.12, 1.1) * (1 - smooth(t, 1.14, 1.69)))
    const kick = smooth(t, 1.1, 1.19) * (1 - smooth(t, 1.19, 1.56))
    const tilt = 0.037 * open + 0.025 * kick - 0.01 * absorb
    head.rotation.x = tilt
    head.position.z = -0.47 * Math.sin(tilt) + 0.016 * kick
    head.morphTargetInfluences![0] = open + 0.1 * kick - 0.21 * absorb
    head.morphTargetInfluences![1] = 0.23 * heat + 0.77 * kick
    eyes.material.emissiveIntensity = 0.86 + 5 * heat
    fire.time.value += dt * (1.38 + 3 * heat)
    fire.heat.value = heat
    glow.material.opacity = 0.32 + heat * 0.48
    light.intensity = 0.038 + 0.064 * heat + 0.004 * Math.sin(fire.time.value * 5)
  }
}
