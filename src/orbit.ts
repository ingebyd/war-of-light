import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// The plasma is shaded on the sphere itself so the rings can pass in front of it.
export function nucleus() {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 surface;
      varying vec3 eye;
      varying vec3 axis;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        surface = normal;
        axis = normalMatrix * normal;
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 surface;
      varying vec3 eye;
      varying vec3 axis;
      uniform float time;

      float plasma(vec3 p) {
        for (int i = 0; i < 3; i++) {
          p += 0.54 * sin(p.zxy * 1.9 + time * 0.67) + 0.23 * cos(p.yzx * 3.1 - time * 0.4);
        }
        return abs(sin(p.x + p.z) + sin(p.y * 1.6) * 0.65);
      }

      void main() {
        vec3 n = normalize(axis);
        float face = clamp(dot(n, normalize(eye)), 0., 1.);
        float d = sqrt(max(0., 1. - face * face));
        float pulse = 0.85 + 0.15 * sin(2.1 * time);
        float veins = plasma(normalize(surface) * 6.);
        vec3 rgb = mix(vec3(0.0,0.042,0.16),vec3(0.0,0.32,0.7),exp(-veins * 4.));
        rgb += vec3(0.14,0.7,1.) * exp(-veins * 24.) * pulse;
        rgb += vec3(0.55,1.,1.4) * pow(1. - face, 3.);
        float rays = pow(abs(cos(atan(n.y,n.x + 0.0001)*4.)),36.);
        float glow = 3. * exp(-d*10.) + (0.28 + rays * 1.3) * exp(-d*3.8);
        rgb += vec3(1.,3.,4.) * glow * pulse;
        #ifdef RED_PLASMA
          rgb=rgb.bgr*vec3(1.,.34,.5);
        #endif
        rgb += vec3(1.) * pow(max(0., dot(n,normalize(vec3(-0.47,0.67,0.6)))),100.);
        gl_FragColor = vec4(rgb, 1.);
        #include <colorspace_fragment>
      }`,
  })
}

export async function orbit() {
  const { scene, animations } = await new GLTFLoader().loadAsync('/art/orbit.glb')
  const core = scene.getObjectByName('Nucleus')
  if (!(core instanceof T.Mesh) || !animations.length) throw new Error('Incomplete Orbit asset')
  core.material.dispose()
  const light = nucleus()
  core.material = light
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh) || part === core) return
    part.castShadow = true
    // The board caches its shadow map between moves. Don't bake shadows on rotating parts.
    part.receiveShadow = part.parent?.name === 'Chassis'
  })
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return {
    scene,
    animate(model: T.Group) {
      const mixer = new T.AnimationMixer(model)
      mixer.clipAction(animations[0]).play()
      return (dt: number) => {
        if (!model.visible || reduced.matches) return
        mixer.update(dt)
        light.uniforms.time.value = mixer.time
      }
    },
  }
}
