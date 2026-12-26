import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { noise } from './crucible'
import { halo } from './shapes'
import { finishUndead } from './undeadSurface'

export async function loadReaper() {
  const { scene } = await new GLTFLoader().loadAsync('/art/reaper.glb')
  scene.userData.reaper = true
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    part.castShadow = part.receiveShadow = true
    finishUndead(part.material)
  })
  return scene
}

// A shallow funnel leading from the fangs back into the throat. The vortex
// twists in polar coordinates, so there is no billboarding at grazing angles.
function soulFire(origin: T.Object3D) {
  const uniforms = { time: { value: 0 }, power: { value: 0 } }
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy;
        vec3 q = vec3(p * .116, -.018*dot(p,p));
        gl_Position = projectionMatrix*modelViewMatrix*vec4(q,1.);
      }`,
    fragmentShader: noise + `
      varying vec2 p;
      uniform float time, power;
      void main() {
        float r = length(p);
        float a = atan(p.y,p.x) + 3.8*sqrt(r) - time*1.65;
        vec3 flow = vec3(cos(a),sin(a),r+time*.38);
        float n = grain(flow*3.) + .38*grain(flow*9.);
        float f = sin(6.*a+6.*n)*.5+.5;
        float threads = pow(f,9.)*.72 + pow(f,2.)*.24;
        float core = exp(-r*13.) * (3.+power*6.);
        float mist = (threads+.26)*max(n,.1)*(1.-smoothstep(.05,1.,r));
        vec3 fire = vec3(.52,.04,1.)*mist*(.86+power*1.4)+vec3(.98,.57,1.)*core;
        fire += vec3(.017,.002,.026) * n;
        gl_FragColor = vec4(fire,1.);
        #include <colorspace_fragment>
      }`,
  })
  const funnel = new T.Mesh(new T.RingGeometry(0, 1, 96, 12), material)
  origin.add(funnel)
  return uniforms
}

export function animateReaper(model: T.Group) {
  const skull = model.getObjectByName('Cranium')!
  const jaw = model.getObjectByName('Mandible')!
  const origin = model.getObjectByName('BeamOrigin')!
  const fire = soulFire(origin)
  const light = new T.PointLight(0xab39ff, 0, 0.41)
  origin.add(light)
  const glow = halo(origin, 0xb34aff, 0.32, 0, 0, -0.003)
  const eyes = ['LeftEye', 'RightEye'].map((name) =>
    halo(model.getObjectByName(name)!, 0xd05aff, 0.165, 0, 0, 0),
  )
  const smooth = T.MathUtils.smootherstep
  return (dt: number) => {
    const t = model.userData.reaperTime ?? 0
    const absorb = model.userData.absorb ?? 0
    const open = smooth(t, 0, 0.94) * (1 - smooth(t, 1.48, 2.28))
    const charge = smooth(t, 0.14, 1.1) * (1 - smooth(t, 1.13, 1.72))
    const recoil = smooth(t, 1.1, 1.19) * (1 - smooth(t, 1.19, 1.57))
    const power = Math.max(charge, absorb)
    const gape = Math.max(open, absorb)
    skull.rotation.x = -0.055 + 0.125 * gape + recoil * 0.046
    jaw.rotation.x = 0.121 * (1 - gape) - recoil * 0.028
    fire.time.value += dt * (1 + power * 1.8)
    fire.power.value = power
    glow.material.opacity = 0.31 + power * 0.58
    light.intensity = 0.009 + power * 0.038 + 0.002 * Math.sin(fire.time.value * 4)
    for (const eye of eyes) eye.material.opacity = power * 1.6
  }
}
