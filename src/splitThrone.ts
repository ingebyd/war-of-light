import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { noise } from './crucible'
import { halo } from './shapes'
import { finishUndead } from './undeadSurface'

// Integrate a twisting column of wisps inside an ellipsoid. The towers, chains
// and suspended shards can occlude the soul independently from either side.
function soul(clock: T.IUniform<number>) {
  const material = new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec3 surface;
      varying vec3 eye;
      void main(){
        surface = position;
        eye = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: noise + `
      varying vec3 surface;
      varying vec3 eye;
      uniform float clock;
      void main(){
        vec3 ray = normalize(surface-eye);
        float span = max(0., -2.*dot(surface,ray));
        vec3 light = vec3(0.);
        for(int i=0;i<24;i++){
          vec3 p = surface+ray*(span*(float(i)+.5)/24.);
          float y = p.y;
          float height = abs(y);
          float t = clock*1.6;
          p.xz += .34*sin(vec2(y*7.-t,y*6.-t+1.9))*smoothstep(.0,.47,height);
          float r = length(p.xz);
          float phase = atan(p.z,p.x)+y*5.+t;
          float density = grain(vec3(p.x*4.,y*6.-t,p.z*4.));
          float strand = sin(phase*4.+density*6.+r*3.);
          float width = .16+.41*exp(-y*y*26.)-.12*height;
          float mist = exp(-pow(r/width,2.))*(1.-smoothstep(.56,.99,height));
          float wave = pow(.5+.5*strand,8.)*density;
          light += mist*(vec3(.4,.016,1.)*(.013+.43*wave)+vec3(.34,.075,.47)*wave*wave);
          vec3 core = p*vec3(1.,2.,1.);
          light += vec3(.62,.27,.91)*exp(-dot(core,core)*47.);
        }
        // Twisted filaments around the white-hot centre, viewed through the mist.
        vec3 view = normalize(eye*vec3(1.,2.,1.));
        vec3 axis = abs(view.y)>.99 ? vec3(1.,0.,0.) : vec3(0.,1.,0.);
        vec3 right = normalize(cross(view,axis));
        vec3 q = surface*vec3(1.,2.,1.);
        vec2 uv = vec2(dot(q,right),dot(q,cross(right,view)));
        float radius = length(uv);
        float swirl = atan(uv.y,uv.x)+radius*3.8-clock*1.6;
        float thread = grain(vec3(uv*8.,clock));
        float arc = pow(.5+.5*sin(swirl*4.+thread*3.),7.);
        float falloff = 1.-smoothstep(.09,.69,radius);
        vec3 plasma = vec3(.58,.13,.96)*arc*falloff;
        float alpha = clamp(1.45*falloff+light.b*span*1.9,0.,1.);
        gl_FragColor = vec4(light * span + plasma,alpha);
        #include <colorspace_fragment>
      }`,
  })
  const fire = new T.Mesh(new T.SphereGeometry(1, 32, 24), material)
  fire.scale.set(0.102, 0.205, 0.102)
  return fire
}

export async function loadThrone() {
  const { scene } = await new GLTFLoader().loadAsync('/art/split-throne.glb')
  scene.userData.splitThrone = true
  return scene
}

export function animateThrone(model: T.Group) {
  const dissolve = { value: -300 }
  const clock = { value: 0 }
  const copies = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
  model.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const original = mesh.material as T.MeshStandardMaterial
    let mat = copies.get(original)
    if (!mat) {
      mat = original.clone()
      if (mat.name === 'Captive') mat.emissive.setRGB(2, 1.4, 3)
      else finishUndead(mat, dissolve)
      copies.set(original, mat)
    }
    mesh.material = mat
    mesh.castShadow = mesh.receiveShadow = mat.name !== 'Captive'
  })
  const nucleus = model.getObjectByName('Nucleus')!
  const flame = soul(clock)
  const light = new T.PointLight(0xbd3bff, 0.16, 0.53)
  const glow = halo(nucleus, 0x9c1fff, 0.34, 0, 0, 0)
  nucleus.add(flame, light)
  const shards = Array.from({ length: 13 }, (_, i) => {
    const shard = new T.Mesh(
      new T.OctahedronGeometry(0.005 + (i % 4) * 0.0016),
      new T.MeshStandardMaterial({ color: 0x392342, metalness: 0.36, roughness: 0.39 }),
    )
    shard.scale.y = 1.75
    nucleus.add(shard)
    return shard
  })
  const glass = Array.from(copies.values()).find((m) => m.name === 'Cathedral')!
  const walls = model.getObjectByName('SplitThrone')!.children.filter((part) => part.name !== 'Soul')
  const casters: T.Mesh[] = []
  for (const wall of walls) wall.traverse((part) => {
    if (part instanceof T.Mesh) casters.push(part)
  })
  return {
    update(dt: number) {
      clock.value += dt
      const t = clock.value
      const pulse = 0.86 + 0.14 * Math.sin(3.1 * t)
      glass.emissive.setRGB(0.25, 0.015, 0.58).multiplyScalar(pulse)
      glow.material.opacity = pulse * 0.56
      light.intensity = 0.086 * pulse
      shards.forEach((part, i) => {
        const a = i * 2.4 + t * 0.69
        const y = 0.06 + i * 0.01 + Math.sin(a * 3) * 0.016
        part.position.set(0.085 * Math.sin(a), i % 2 ? y : -y, 0.075 * Math.cos(a))
        part.rotation.set(0.31 * Math.cos(a), a, 0.53 * Math.sin(a))
      })
    },
    // The glowing cut travels up from the floor, then down at the destination.
    // During the handover only the soul moves through the intervening space.
    transfer(from: T.Vector3, to: T.Vector3, progress: number) {
      const curve = T.MathUtils.smootherstep
      const travel = curve(progress, 0.33, 0.67)
      const vanish = curve(progress, 0, 0.35) - curve(progress, 0.65, 1)
      dissolve.value = -300 + vanish * 1220
      model.position.lerpVectors(from, to, travel)
      model.position.y += 0.17 * Math.sin(Math.PI * travel)
      nucleus.scale.setScalar(1 + vanish * 0.37)
      for (const wall of walls) wall.visible = vanish < 0.99
      for (const mesh of casters) mesh.castShadow = vanish < 0.3
    },
  }
}
