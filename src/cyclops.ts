import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cyl, group, ink, mesh, pi, radial } from './shapes'
import { separatePlatform } from './turntable'

// Tripo baked every finish into one atlas. Match the blue enamel to Orbit
// in linear space, retaining the shading baked into the blue channel.
export function matchEnamel(material: T.MeshStandardMaterial) {
  if (material.map) material.map.anisotropy = 8
  const source = new T.Color(0x142998)
  const enamelTint = new T.Color(0x0c69d2).multiplyScalar(1 / source.b)
  material.onBeforeCompile = (shader) => {
    shader.uniforms.enamelTint = { value: enamelTint }
    shader.fragmentShader =
      'uniform vec3 enamelTint;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
        #include <map_fragment>
        vec3 base = diffuseColor.rgb;
        // Exclude cyan lights, neutral panels and metal from the paint mask.
        float enamelMask = smoothstep(0.005, 0.10, base.b - 2.6 * max(base.r, base.g));
        diffuseColor.rgb = mix(base, base.b * enamelTint, enamelMask);
      `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `
        #include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.18, enamelMask);
        roughnessFactor = mix(roughnessFactor, 0.37, enamelMask);
      `,
        )
  }
}

export async function cyclops() {
  const { scene: body } = await new GLTFLoader().loadAsync('/art/cyclops-smart-p2.glb')
  const root = new T.Group()
  root.name = 'Cyclops'
  // The unmodified Smart Mesh export is one unit long and faces +Z.
  body.rotation.y = pi
  body.scale.setScalar(0.78)
  const part = body.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  part.castShadow = part.receiveShadow = true
  matchEnamel(part.material)
  const joint = 0.141
  const { base, upper } = separatePlatform(part.geometry, joint)
  part.geometry.dispose()
  part.geometry = upper
  const platform = group(body)
  platform.name = 'Bearing'
  mesh(platform, base, part.material)
  cyl(platform, ink, 0.309, 0.309, 0.012, 0, joint, 0, 64)
  root.add(body)
  const lens = group(body, 0, 0.492, 0.493)
  lens.name = 'BeamOrigin'
  // Keep the glow on the lens plane, including at oblique camera angles.
  const light = new T.MeshBasicMaterial({
    map: radial,
    color: 0xbbffff,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    opacity: 0.44,
  })
  mesh(lens, new T.PlaneGeometry(0.42, 0.42), light).castShadow = false
  return root
}
