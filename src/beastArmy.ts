import * as T from 'three'
import { animateHowl, loadHowl } from './packHowl'
import { animateCrown, loadCrown } from './emberCrown'
import { animateGrizzly, loadBear, loadGrizzly } from './grizzly'
import { loadBoarMoon, loadStagCrown } from './boarMoon'
import { pushRig, exchangePath, pushDistance, pushPhase } from './bearPush'
import { beastTiming } from './beastTiming'

export async function loadBeasts(scene: T.Scene, sky: T.Texture) {
  const [source, core, shield, mirror, prism, bear] = await Promise.all([
    loadHowl(), loadCrown(), loadGrizzly(), loadBoarMoon(sky), loadStagCrown(), loadBear(),
  ])
  // Pick out dark timber against the oak floor, especially at board scale.
  const skins = new Set<T.MeshStandardMaterial>()
  for (const piece of [source, core, shield, mirror, prism]) {
    piece.traverse((part) => {
      if (part instanceof T.Mesh && part.material instanceof T.MeshStandardMaterial && part.material.map)
        skins.add(part.material)
    })
  }
  for (const skin of skins) skin.color.multiplyScalar(1.52)

  // The rig deforms the mesh in place. Keep two independent rigs for all moves in this match.
  function rig() {
    const actor = bear.clone()
    actor.geometry = bear.geometry.clone()
    actor.material = bear.material.clone()
    const tilt = new T.Group()
    const pose = pushRig(scene, tilt, actor, true, true)
    return { tilt, pose }
  }
  const lead = rig()
  const partner = rig()
  function transfer(model: T.Group, to: T.Vector3, other?: T.Group) {
    const start = model.position.clone()
    const forward = to.clone().sub(start).normalize()
    const right = new T.Vector3(forward.z, 0, -forward.x)
    const yaw = Math.atan2(forward.x, forward.z)
    const first = model.quaternion.clone()
    const second = other?.quaternion.clone()
    function sample(progress: number) {
      const t = pushPhase(progress, !!other)
      const arc = other ? exchangePath(t) : undefined
      const travel = arc?.travel ?? pushDistance(t)
      const offset = arc?.across ?? 0
      lead.pose(t, start, 1, arc, yaw)
      model.position.lerpVectors(start, to, travel).addScaledVector(right, offset)
      model.position.y += lead.tilt.position.y
      model.quaternion.copy(first)
      model.rotateOnWorldAxis(right, -lead.tilt.rotation.z)
      if (other && second) {
        partner.pose(t, to, -1, arc, yaw + Math.PI)
        other.position.lerpVectors(to, start, travel).addScaledVector(right, -offset)
        other.position.y += partner.tilt.position.y
        other.quaternion.copy(second)
        other.rotateOnWorldAxis(right, -partner.tilt.rotation.z)
      }
    }
    return { seconds: other ? beastTiming.swap : beastTiming.step, sample, dispose: () => sample(1) }
  }
  return { source, core, shield, mirror, prism, animateHowl, animateCrown, animateGrizzly, transfer }
}
