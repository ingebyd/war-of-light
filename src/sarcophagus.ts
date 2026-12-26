import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { finishUndead } from './undeadSurface'

export async function loadSarcophagus() {
  const { scene } = await new GLTFLoader().loadAsync('/art/sarcophagus.glb')
  scene.userData.sarcophagus = true
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    if (part.name === 'Amethyst' || part.name === 'Embers') return
    finishUndead(part.material)
  })
  return scene
}
