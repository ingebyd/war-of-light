import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { grove, oakMaterial } from './groveSource'
import { turnAround } from './motion'
import { halo, radial } from './shapes'

export async function seedVault(oakTexture?: Promise<T.Texture | undefined>) {
  const [{ scene, animations }, oak] = await Promise.all([
    new GLTFLoader().loadAsync('/art/seed-vault.glb'),
    oakTexture,
  ])
  const seed = scene.getObjectByName('Nucleus')
  const clip = T.AnimationClip.findByName(animations, 'Pulse')
  if (!(seed instanceof T.Mesh) || !clip) throw new Error('Incomplete Seed Vault')
  const sap = { value: 0.22 }
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    part.castShadow = part.receiveShadow = part !== seed
    const mat = part.material
    if (mat.isMeshBasicMaterial) {
      part.castShadow = part.receiveShadow = false
      return
    }
    if (mat.name === 'OakHusk' || mat.name === 'OakRoots') {
      oakMaterial(mat, sap, oak)
      return
    }
    if (!mat.map) {
      grove(mat, sap)
      return
    }
    mat.map.anisotropy = 4
    mat.emissiveMap = mat.map
    mat.color.setScalar(part === seed ? 0.19 : 0.57)
    mat.emissive.setRGB(0.48, 0.4, 0.28)
    mat.roughness = part === seed ? 0.29 : 0.74
  })
  // The model was built with its gate to the south, away from the enemy.
  turnAround(scene)
  const shade = new T.Mesh(
    new T.PlaneGeometry(1.09, 1.09).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      map: radial,
      transparent: true,
      depthWrite: false,
      opacity: 0.95,
      color: 0x100904,
    }),
  )
  shade.position.y = 0.008
  shade.raycast = () => {}
  scene.add(shade)
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return {
    scene,
    animate(model: T.Group) {
      const nucleus = model.getObjectByName('Nucleus') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
      const mixer = new T.AnimationMixer(model)
      mixer.clipAction(clip).play()
      const gate = halo(model.getObjectByName('Turned')!, 0xffb52a, 0.23, 0, 0.049, 0.33)
      gate.raycast = () => {}
      return (dt: number) => {
        if (!model.visible) return
        if (!reduced.matches) mixer.update(dt)
        const p = 0.5 + 0.5 * Math.sin((mixer.time * Math.PI) / 2)
        sap.value = 0.13 + 0.2 * p
        nucleus.material.emissive.setRGB(0.79 + 0.35 * p, 0.76 + 0.27 * p, 0.45 + 0.22 * p)
        gate.material.opacity = 0.25 + 0.14 * p
      }
    },
  }
}
