import * as T from 'three'
import type { ArmyRace } from './armyRaces'
import type { Unit } from './match'

// Keep the original shader hooks and animation clocks when isolating a finish.
// Only materials are copied. All meshes still use the original GLB geometry.
function copyMaterial(source: T.Material) {
  const material = source.clone()
  material.onBeforeCompile = source.onBeforeCompile
  if (source instanceof T.ShaderMaterial && material instanceof T.ShaderMaterial) {
    material.uniforms = { ...source.uniforms }
  }
  return material
}

function crimson(material: T.MeshStandardMaterial) {
  const compile = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec3 paint=diffuseColor.rgb;
      float blue=smoothstep(.009,.105,paint.b-1.56*max(paint.r,paint.g));
      diffuseColor.rgb=mix(paint,paint.b*vec3(1.,.035,.021),blue);
    `,
    )
  }
  material.customProgramCacheKey = () => 'crimson-' + compile.toString()
}

// Shift violet towards cornflower blue without losing the painted scene
// inside the portals. Neutral highlights stay neutral.
const moonlight = `
  vec3 violet = gl_FragColor.rgb;
  gl_FragColor.rgb = vec3(mix(violet.r, violet.g, .83),
                         mix(violet.g, violet.b, .24), violet.b);
  #include <colorspace_fragment>
`

function moonlitUndead(model: T.Group) {
  const copies = new Map<T.Material, T.Material>()
  model.traverse((node) => {
    if (node instanceof T.PointLight || node instanceof T.Sprite) {
      const color = node instanceof T.Sprite ? node.material.color : node.color
      color.setHex(0x718aff)
    }
    if (!(node instanceof T.Mesh) || !node.layers.isEnabled(0)) return
    const source: T.Material = node.material
    if (copies.has(source)) {
      node.material = copies.get(source)
      return
    }
    const magic = source instanceof T.ShaderMaterial || ['SoulGlass', 'Amethyst', 'Sockets', 'Captive'].includes(source.name)
    const painted = source instanceof T.MeshStandardMaterial && !!source.map
    const patina = painted || ['Antique', 'Basalt', 'Tombstone', 'Horn', 'Membrane'].includes(source.name)
    if (!magic && !patina) return

    // The throne and bracelet keep their animated material references.
    const material = model.userData.splitThrone || node.name === 'Jewel' ? source : copyMaterial(source)
    node.material = material
    copies.set(source, material)
    if (model.userData.sarcophagus && magic) material.userData.personal = true
    const key = source.customProgramCacheKey()
    const compile = source.onBeforeCompile
    material.customProgramCacheKey = () => key + (magic ? '-moonlight' : '-blued')
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer)
      if (magic) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <colorspace_fragment>', moonlight)
      } else {
        // Blue the dark metal and stone only. Preserve bronze inlays and gold wear.
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
          float iron = 1. - smoothstep(.035, .105, diffuseColor.r - diffuseColor.g);
          ${painted ? 'iron *= 1. - smoothstep(.16,.42,diffuseColor.g);' : ''}
          vec3 blued = diffuseColor.rgb * vec3(.72, .96, 1.55) + vec3(.009,.024,.087);
          diffuseColor.rgb = mix(diffuseColor.rgb, blued, iron);
          #include <roughnessmap_fragment>
        `)
      }
    }
  })
}

export function applyTeamColors(model: T.Group, unit: Unit, race: ArmyRace) {
  model.userData.team = unit.side
  const cool = unit.side === 'human'
  if (race === 'beast') {
    if (cool) model.traverse((part) => {
      if (part instanceof T.PointLight) part.color.setHex(0x62dbff)
      if (part instanceof T.Sprite) part.material.color.setHex(0x62dbff)
      if (!(part instanceof T.Mesh) || !part.layers.isEnabled(0)) return
      const base = part.material
      if (base instanceof T.ShaderMaterial) {
        // Each pane and vortex already owns its animation uniforms.
        base.defines = { ...base.defines, WINTER_PACK: 1 }
      }
      if (!(base instanceof T.MeshStandardMaterial) || !base.map) return
      const paint = copyMaterial(base) as T.MeshStandardMaterial
      part.material = paint
      const compile = base.onBeforeCompile
      paint.customProgramCacheKey = () => 'winter-pack-' + base.customProgramCacheKey()
      paint.onBeforeCompile = (s, renderer) => {
        compile.call(paint, s, renderer)
        s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
          float redMark=smoothstep(.01,.105,outgoingLight.r-1.85*outgoingLight.g);
          vec3 frostPaint=vec3(.085,.72,1.45)*outgoingLight.r;
          outgoingLight=mix(outgoingLight*vec3(.62,1.23,1.86),frostPaint,redMark);
          #include <opaque_fragment>`)
      }
    })
    return
  }
  if (race === 'undead') {
    if (cool) moonlitUndead(model)
    return
  }
  if (race === 'elf') {
    // Keep one atlas per tree, including its per-piece sap animation.
    if (cool) {
      const rim = model.getObjectByName(unit.role === 'prism' ? 'Filigree' : 'Goldwork')
      if ((unit.role === 'mirror' || unit.role === 'prism') && rim instanceof T.Mesh) {
        const metal = copyMaterial(rim.material)
        metal.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
            #include <color_fragment>
            float luster = dot(diffuseColor.rgb, vec3(.3,.6,.1));
            diffuseColor.rgb = vec3(.34,1.25,1.17) * luster;
            `,
          )
        }
        rim.material = metal
      }
      const finishes = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
      model.traverse((part) => {
        if (!(part instanceof T.Mesh) || !['GrovePaint', 'AshTimber'].includes(part.material.name)) return
        const original = part.material as T.MeshStandardMaterial
        let finish = finishes.get(original)
        if (!finish) {
          finish = copyMaterial(original) as T.MeshStandardMaterial
          finish.defines = { ...original.defines, GROVE_TURQUOISE: 1 }
          finishes.set(original, finish)
        }
        part.material = finish
      })
    }
    for (const name of ['Reflector', 'HousingLights']) {
      const part = model.getObjectByName(name)
      if (!(part instanceof T.Mesh) || !(part.material instanceof T.ShaderMaterial)) continue
      const glass = copyMaterial(part.material) as T.ShaderMaterial
      if (name === 'Reflector') {
        glass.uniforms.silvering = { value: cool ? new T.Color(.77, 1.18, 1.11) : new T.Color(.94, 1.12, .78) }
      } else if (glass.uniforms.tint) {
        glass.uniforms.tint = { value: new T.Color(cool ? 0x6ecebc : 0xb5d983) }
      }
      part.material = glass
    }
    return
  }
  const accent = cool ? 0x22f4ed : 0xff4914
  if ((race === 'human' && cool) || (race === 'orc' && (!cool || unit.role === 'source'))) return

  const copies = new Map<T.Material, T.Material>()
  model.traverse((node) => {
    if (!(node instanceof T.Mesh) || node.name === 'Reflector' || Array.isArray(node.material)) return
    const original: T.Material = node.material
    if (
      original instanceof T.MeshBasicMaterial &&
      original.name !== 'LanternGlass' &&
      !(race === 'human' && (original.name === 'Lights' || node.parent?.name === 'BeamOrigin'))
    )
      return
    if (copies.has(original)) {
      node.material = copies.get(original)
      return
    }
    const material = copyMaterial(original)
    copies.set(original, material)
    node.material = material
    if (material instanceof T.ShaderMaterial) {
      if (material.uniforms.tint) material.uniforms.tint = { value: new T.Color(accent) }
      if (node.name === 'Nucleus') material.defines.RED_PLASMA = 1
      return
    }
    if (material instanceof T.MeshBasicMaterial) {
      material.color.setHex(accent)
      return
    }
    if (!(material instanceof T.MeshStandardMaterial)) return
    if (race === 'human') {
      if (material.vertexColors || material.map) crimson(material)
    } else if (race === 'orc') {
      if (node.name === 'Banner') material.color.setHex(0x134eac)
      else if (material.name === 'ScrapPaint' || node.geometry.hasAttribute('_wear'))
        material.defines = { ...material.defines, BLUE_PLATES: 1 }
    }
  })
}
