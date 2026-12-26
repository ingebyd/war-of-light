import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { emberVortex } from './beastfolk'
import { halo } from './shapes'
import { noise } from './crucible'

// Socket centres in the local coordinates of the Tripo mesh, ordered
// from the two lower masks to the high one. The last value tilts the slit.
const sockets = [
  [-0.279, 0.396, -0.178, -0.29], [-0.24, 0.407, -0.163, 0.53],
  [0.234, 0.429, -0.155, -0.5], [0.269, 0.418, -0.176, 0.33],
  [-0.219, 0.549, 0.056, -0.39], [-0.151, 0.545, 0.075, 0.47],
  [0.155, 0.602, 0.124, -0.44], [0.212, 0.604, 0.082, 0.39],
  [-0.036, 0.708, 0.198, -0.46], [0.037, 0.708, 0.198, 0.46],
].map(([x, y, z, tilt]) => new T.Vector4(x, y, z, tilt))

export async function loadCrown() {
  const { scene } = await new GLTFLoader().loadAsync('/art/ember-crown.glb')
  scene.name = 'EmberCrown'
  scene.userData.emberCrown = true
  const wood = scene.getObjectByName('Totems') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  wood.castShadow = wood.receiveShadow = true
  wood.material.roughness = 0.79
  wood.material.map!.anisotropy = 8
  wood.material.bumpMap = wood.material.map
  wood.material.bumpScale = 1.95
  return scene
}

export function animateCrown(model: T.Group) {
  const wood = model.getObjectByName('Totems') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  const heart = new T.Group()
  model.add(heart)
  const vortex = emberVortex(heart, 1.58)
  vortex.swirl.name = 'Nucleus'
  const light = new T.PointLight(0xff3208, 0.12, 0.58)
  const glow = halo(heart, 0xff3e08, 0.43, 0, 0, 0)
  heart.add(light)
  const sparks = new T.BufferAttribute(new Float32Array(54 * 3), 3)
  const motes = new T.Points(new T.BufferGeometry().setAttribute('position', sparks),
    new T.PointsMaterial({ size: 0.005, color: 0xff9b38, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending }))
  motes.frustumCulled = false
  heart.add(motes)
  const smooth = T.MathUtils.smootherstep
  const edge = { value: 1.2 }
  const charge = { value: 0 }
  wood.material = wood.material.clone()
  wood.material.onBeforeCompile = (shader) => {
    shader.uniforms.edge = edge
    shader.uniforms.charge = charge
    shader.uniforms.sockets = { value: sockets }
    shader.vertexShader = 'varying vec3 oak;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\noak = position;',
    )
    shader.fragmentShader = 'varying vec3 oak; uniform float edge, charge; uniform vec4 sockets[10];\n' + noise +
      shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        float cut = edge - oak.y + .07*(grain(oak*16.)-.5) + .018*(grain(oak*81.)-.5);
        if (cut < 0.) discard;
        float hot = exp(-cut*72.)*2.6 + exp(-cut*16.)*.26;
        if (charge > 0.) {
          vec3 p = oak * vec3(29., 4., 31.);
          float seam = abs(grain(p + .15*grain(p*4.)) - .49);
          float cracks = 1.-smoothstep(.003,.024,seam);
          float spread = smoothstep(0.,.38,charge-oak.y*.85);
          hot += cracks * spread * (1.25 + grain(p*2.));
          diffuseColor.rgb *= 1.-.55*spread;
          for (int i=0; i<10; i++) {
            vec3 q = oak - sockets[i].xyz;
            q.y -= sockets[i].w*q.x;
            q *= vec3(47.,153.,54.);
            float delay = float(i/2)*.155;
            hot += 5.*exp(-dot(q,q))*smoothstep(delay,delay+.18,charge);
          }
        }
        totalEmissiveRadiance += vec3(1.,.085,.003)*hot;
      `)
  }
  let clock = 0
  let lift = 0
  function update(dt: number) {
    clock += dt
    const impact = model.userData.crownImpact ?? 0
    charge.value = impact * (1 - smooth(impact, 1.34, 2.18))
    const strength = Math.max(lift, smooth(impact, 0, 1.25))
    heart.position.set(0, 0.357 + Math.sin(clock * 2.6) * 0.009 + 0.31 * lift, -0.078)
    vortex.size.value = 1.58 * (1 - smooth(impact, 1.12, 1.34))
    for (let i = 0; i < sparks.count; i++) {
      const t = (clock * 0.6 + i * 0.618) % 1
      const angle = i * 2.39 - 5 * t
      const radius = (0.035 + (i % 9) * 0.013) * Math.sin(Math.PI * t)
      sparks.setXYZ(i, Math.cos(angle) * radius, 0.32 * t - 0.151, Math.sin(angle) * radius)
    }
    sparks.needsUpdate = true
    vortex.time.value += dt * (1.12 + 3.2 * strength)
    vortex.heat.value = 0.03 + strength * 0.75
    glow.material.opacity = 0.36 + 0.37 * strength
    light.intensity = 0.135 + 0.014 * Math.sin(clock * 8) + 0.23 * strength
  }
  return {
    update,
    // The fire carries the shrine across the board. Burn the posts down
    // before moving the roots and regrow them at the landing point.
    transfer(from: T.Vector3, to: T.Vector3, progress: number) {
      const travel = smooth(progress, 0.34, 0.66)
      const vanish = smooth(progress, 0.04, 0.34) - smooth(progress, 0.66, 0.96)
      lift = smooth(progress, 0.1, 0.49) - smooth(progress, 0.51, 0.9)
      edge.value = 1.03 - 1.12 * vanish
      wood.visible = vanish < 1
      wood.castShadow = vanish === 0
      model.position.lerpVectors(from, to, travel)
      update(0)
    },
  }
}
