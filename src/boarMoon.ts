import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beamHeight } from './vehicles'

// The round mirror samples the backdrop. The prism carries its own fir skyline.
// Both use the beam height for the centre of the expanding pulse.
function moonGlass(grove: T.Texture, impact: number, prism = false) {
  return new T.ShaderMaterial({
    side: prism ? T.DoubleSide : T.FrontSide,
    defines: prism ? { FIR_GLASS: 1 } : {},
    uniforms: {
      grove: { value: grove }, impact: { value: impact },
      clock: { value: 0 }, lastHit: { value: -10 },
    },
    vertexShader: `
      varying vec2 pane;
      varying vec3 ray;
      varying float angle;
      void main() {
        vec4 point = modelMatrix * vec4(position, 1.);
        vec3 view = normalize(point.xyz - cameraPosition);
        ray = reflect(view, normalize(modelMatrix[2].xyz));
        angle = dot(view, normalize(modelMatrix[0].xyz));
        pane = 2. * uv - 1.;
        #ifdef FIR_GLASS
          pane.y = -pane.y;
        #endif
        gl_Position = projectionMatrix * viewMatrix * point;
      }`,
    fragmentShader: `
      varying vec2 pane;
      varying vec3 ray;
      varying float angle;
      uniform sampler2D grove;
      uniform float impact, clock, lastHit;
      void main() {
        float t = clock - lastHit;
        float r = length(pane - vec2(0.,impact));
        float ripple = r - 2.42*t;
        float pulse = exp(-82.*ripple*ripple) * (1. - smoothstep(.04,.72,t));
        #ifdef FIR_GLASS
        // Keep the trees upright and the highlight climbing to the right
        // when looking through the opposite face of the diamond.
        float face = gl_FrontFacing ? 1. : -1.;
        vec2 coord = vec2(face*pane.x,pane.y);
        vec2 uv = vec2(.43,.55) + vec2(.4,-.395)*coord
                + vec2(.105*face*angle,-.105*ray.y);
        vec3 forest = textureLod(grove,uv + .035*pulse*coord,3.1).rgb;
        float luminance = dot(forest,vec3(.25,.66,.09));
        vec3 silver = mix(vec3(luminance),forest,.52)*.84 + vec3(.013,.019,.022);
        float stripe = coord.x - 1.14*coord.y + .55*face*angle + .25;
        float glint = .62*exp(-69.*stripe*stripe) + .27*exp(-9.*stripe*stripe);
        glint += .12*exp(-35.*pow(abs(stripe-.61),2.));
        glint *= smoothstep(-.55,.24,coord.y);
        #else
        vec2 uv = vec2(.46,.56) + .24*ray.xy + vec2(-.165,.32)*pane;
        vec3 forest = textureLod(grove,uv + .042*pulse*pane,3.4).rgb;
        float luminance = dot(forest,vec3(.25,.66,.09));
        vec3 sky = mix(vec3(.075,.11,.135),vec3(.63,.71,.805),smoothstep(-.86,.84,pane.y));
        vec3 silver = sky * .76 + mix(vec3(luminance),forest,.22)*.64;
        float stripe = pane.x - .92*pane.y + .84*angle - .04;
        float glint = .54*exp(-53.*stripe*stripe) + .32*exp(-6.*stripe*stripe);
        #endif
        silver = mix(silver,vec3(.99,1.,1.),glint);
        silver += vec3(.32,.83,1.) * (pulse + 2.*exp(-6.*r-8.*t));
        #ifdef WINTER_PACK
          silver*=vec3(.54,.96,1.34);
        #endif
        gl_FragColor = vec4(silver,1.);
        #include <colorspace_fragment>
      }`,
  })
}

type Oak = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

function prepareOak(oak: Oak) {
  oak.castShadow = oak.receiveShadow = true
  oak.material.roughness = .82
  oak.material.color.multiplyScalar(1.36)
  oak.material.map!.anisotropy = 8
  oak.material.bumpMap = oak.material.map
  oak.material.bumpScale = 1.12
}

export async function loadStagCrown() {
  const { scene } = await new GLTFLoader().loadAsync('/art/stag-crown.glb')
  const frame = new T.Group()
  frame.rotation.y = .75 * Math.PI
  frame.add(...scene.children)
  scene.add(frame)
  scene.userData.stagCrown = true
  prepareOak(frame.getObjectByName('Antlers') as Oak)
  const pane = frame.getObjectByName('Reflector') as T.Mesh<T.BufferGeometry, T.Material>
  const fir = (pane.material as T.MeshStandardMaterial).map!
  const { center, radius } = pane.userData
  pane.material.dispose()
  pane.material = moonGlass(fir, (beamHeight - center) / radius, true)
  pane.castShadow = true
  return scene
}

export async function loadBoarMoon(grove: T.Texture) {
  const { scene } = await new GLTFLoader().loadAsync('/art/boar-moon.glb')
  const oak = scene.getObjectByName('BoarOak') as Oak
  prepareOak(oak)

  const mount = new T.Group()
  mount.name = 'MoonMount'
  const frame = new T.Group()
  frame.rotation.y = .75 * Math.PI
  frame.add(oak)
  mount.add(frame)
  scene.add(mount)
  scene.userData.boarMoon = true
  const { center, radius } = oak.userData.pane
  // Use millimetres for the outline and shard thickness, like the other mirrors.
  const pane = new T.Mesh(new T.CircleGeometry(1000 * radius, 96), moonGlass(grove, (beamHeight - center) / radius))
  pane.name = 'Reflector'
  pane.position.y = center
  pane.scale.setScalar(.001)
  pane.userData.outline = Array.from({ length: 24 }, (_, i) => {
    const a = (i + .18 * Math.sin(17*i)) * Math.PI / 12
    return [1000 * radius * Math.cos(a), 1000 * radius * Math.sin(a)]
  })
  frame.add(pane)
  return scene
}
