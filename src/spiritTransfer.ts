import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { undeadTiming } from './undeadTiming.ts'

const smooth = T.MathUtils.smootherstep

function grasp(scene: T.Scene, template: T.Group, model: T.Group) {
  // Each carrier needs its own joint matrices, including both sides of a swap.
  const arm = clone(template)
  const palm = arm.getObjectByName('Palm') as T.SkinnedMesh
  palm.frustumCulled = false
  const shield = model.userData.sarcophagus
  arm.rotation.y = model.rotation.y + Math.PI * (shield ? 1 : 0.75)
  if (shield) arm.scale.z = 1.32
  const wide = model.userData.portal === 'bat'
  if (wide) arm.scale.x = 1.38
  // Match the enlarged cargo without scaling the floor portal or its travel.
  if (model.userData.graspScale) arm.scale.multiply(new T.Vector3().fromArray(model.userData.graspScale))
  const size = arm.scale.clone()
  scene.add(arm)
  const joints = Array.from({ length: 5 }, (_, i) => ({
    base: arm.getObjectByName('Digit' + i)!,
    tip: arm.getObjectByName('Digit' + i + 'Curl')!,
    nail: arm.getObjectByName('Digit' + i + 'Hook')!,
  }))
  return {
    pose(t: number) {
      const stage = Math.min(t, 1 - t)
      const rise = smooth(stage, 0.045, 0.186)
      const close = smooth(stage, 0.17, 0.26)
      // Unfurl only once the thumb has cleared the rim of the floor portal.
      const spread = smooth(stage, 0.125, 0.193)
      arm.scale.x = size.x * (0.69 + 0.31 * spread)
      arm.scale.z = size.z * (0.76 + 0.24 * close)
      arm.position.copy(model.position)
      arm.position.y += -1.13 * arm.scale.y * (1 - rise) + 0.062 * (rise - close)
      arm.translateZ(-0.108 * (1 - close))
      joints.forEach(({ base, tip, nail }, i) => {
        const time = stage - i * 0.004
        const flex = smooth(time, 0.154, 0.213)
        const curl = smooth(time, 0.178, 0.24)
        const hook = smooth(time, 0.202, 0.254)
        if (i === 4) {
          base.rotation.y = 0.12 + 0.22 * flex
          tip.rotation.y = 0.75 + 0.41 * curl
          nail.rotation.y = 0.44 + 0.99 * hook
        } else {
          base.rotation.x = 0.18 + 0.65 * flex
          tip.rotation.x = 0.23 + 0.98 * curl
          nail.rotation.x = 0.08 + 0.71 * hook
        }
      })
    },
    dispose() {
      arm.removeFromParent()
      palm.skeleton.dispose()
    },
  }
}

// A pair of mouths opens in the board. Both partners of a swap are fully
// submerged before crossing, even for a diagonal exchange.
export function spiritTransfer(scene: T.Scene, template: T.Group, model: T.Group, to: T.Vector3, other?: T.Group) {
  const from = model.position.clone()
  const hands = [grasp(scene, template, model)]
  if (other) hands.push(grasp(scene, template, other))
  for (const hand of hands) hand.pose(0)
  const gates = [from, to].map((point) => {
    const gate = new T.Mesh(
      new T.CircleGeometry(0.495, 80),
      new T.ShaderMaterial({
        uniforms: {
          phase: { value: 0 },
          tint: { value: new T.Color(model.userData.team === 'human' ? 0x6685ff : 0xab41ff) },
        },
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec2 p;
          void main(){
            p = uv*2.-1.;
            gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
          }`,
        fragmentShader: `
          varying vec2 p;
          uniform float phase;
          uniform vec3 tint;
          void main(){
            float r = length(p);
            float a = atan(p.y,p.x);
            float stream = pow(.5+.5*sin(7.*a+phase*25.+30.*r),5.);
            float edge = exp(-abs(.86-r+.013*sin(6.*a+phase*33.))*75.);
            vec3 color = tint * (.056+stream*r*r);
            color += mix(tint,vec3(1.),.5)*edge;
            gl_FragColor = vec4(color,1.-smoothstep(.9,1.,r));
            #include <colorspace_fragment>
          }`,
      }),
    )
    gate.rotation.x = -Math.PI / 2
    gate.position.copy(point)
    gate.position.y += 0.012
    gate.scale.setScalar(0)
    scene.add(gate)
    return gate
  })
  return {
    seconds: other ? undeadTiming.swap : undeadTiming.step,
    sample(t: number) {
      const depth = smooth(t, 0.304, 0.434) - smooth(t, 0.566, 0.696)
      const travel = smooth(t, 0.44, 0.56)
      model.position.lerpVectors(from, to, travel)
      model.position.y -= depth * 1.05
      if (other) {
        other.position.lerpVectors(to, from, travel)
        other.position.y -= depth * 1.05
      }
      for (const hand of hands) hand.pose(t)
      gates.forEach((gate, i) => {
        const delay = other ? 0 : 0.425
        const open = smooth(t, i * delay, i * delay + 0.095)
        const close = smooth(t, 0.905 - (1 - i) * delay, 1 - (1 - i) * delay)
        gate.scale.setScalar(open - close)
        gate.material.uniforms.phase.value = t
      })
    },
    dispose() {
      for (const hand of hands) hand.dispose()
      for (const gate of gates) {
        gate.removeFromParent()
        gate.geometry.dispose()
        gate.material.dispose()
      }
    },
  }
}
