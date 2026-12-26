import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { grove, oakMaterial } from './groveSource'
import { noise } from './crucible'

// A sprout suspended in faceted amber. The inner stem is visible through
// either face of the crystal, including from the player's own side.
function amber() {
  return new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Color(0xff9f0d) }, pulse: { value: 0 } },
    vertexShader: `
      varying vec3 seed, eye, n;
      void main() {
        seed = position / vec3(.095,.123,.095);
        vec4 mv = modelViewMatrix * vec4(position,1.);
        eye = -mv.xyz;
        // Match the profile on both sides of the duplicated longitude seam.
        float t = clamp(.5+.5*seed.y,.001,.999);
        float s = sin(3.141593*t);
        float slope = .083/.246 * pow(s,-.26) *
          (.74*3.141593*cos(3.141593*t)*(.81+.44*t)+.44*s);
        vec2 axis = seed.xz / max(length(seed.xz),.001);
        n = normalMatrix * normalize(vec3(axis.x,-slope,axis.y));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: noise + `
      varying vec3 seed, eye, n;
      uniform vec3 tint;
      uniform float pulse;
      float leaf(vec2 p, vec2 d) {
        float t = clamp(dot(p,d)/dot(d,d),0.,1.);
        float w = .122*sin(3.14159*t);
        float distanceToMidrib = length(p-d*t);
        float midrib = 1.-smoothstep(.002,.012,distanceToMidrib);
        float ribs = abs(fract(7.*(t-distanceToMidrib*1.3))-.5);
        return (1.-smoothstep(w,w+.014,distanceToMidrib))*
          (1.-.24*midrib-.13*(1.-smoothstep(.01,.09,ribs)));
      }
      void main() {
        vec3 v = normalize(eye), f = normalize(n);
        vec3 r = reflect(-v,f);
        float edge = 1.-max(0.,dot(v,f));
        float fire = grain(seed*5.+r*1.7);
        float glint = pow(max(0.,dot(r,normalize(vec3(-.45,.7,.6)))),42.);
        vec2 p = seed.xy;
        float core = exp(-2.8*dot(p,p));
        vec3 col = tint*(.08+.66*fire+.14*pulse+.88*core)+vec3(1.,.68,.19)*core*core;
        float stem = 1.-smoothstep(.012,.035,abs(p.x-.047*sin(p.y*7.)));
        stem *= smoothstep(-.73,-.63,p.y)*(1.-smoothstep(.12,.17,p.y));
        float sprout = max(leaf(p-vec2(.02,.07),vec2(.39,.4)),
                           leaf(p-vec2(-.03,-.22),vec2(-.43,.26)));
        col = mix(col,vec3(.13,.21,.008)*(.32+fire),max(stem,sprout)*.96);
        col += tint*pow(edge,2.)*1.5+vec3(1.,.91,.7)*(glint+pow(edge,5.));
        col += tint*.66*pow(abs(sin(24.*fire+seed.y*5.)),28.)*edge;
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}

// A cylindrical UV seam runs down each limb. The second coordinate is arc
// length, so the grain follows the same bend as the underlying growth rings.
function ashTimber(mat: T.MeshStandardMaterial, oak?: T.Texture) {
  if (!oak) {
    mat.color.setHex(0x856142)
    return
  }
  mat.map = mat.bumpMap = oak
  mat.bumpScale = .0023
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec2 growth = vMapUv;
      float detail = 1.-smoothstep(.009,.055,length(fwidth(growth)));
      float rill = growth.x*5.+.058*sin(growth.y*16.+growth.x*6.283);
      float channel = abs(fract(rill+.5)-.5);
      float fissure = 1.-smoothstep(.02,.16,channel);
      vec3 grain = diffuseColor.rgb * vec3(1.73,1.51,1.23) * (1.-.32*fissure*detail);
      float moss = smoothstep(.23,.50,texture2D(map,growth*vec2(2.,1.5)).r) *
                   smoothstep(.15,.72,transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix).y);
      #ifdef GROVE_TURQUOISE
        grain = mix(grain,vec3(.28,1.27,1.21)*dot(grain,vec3(.30,.60,.10)),.46);
        vec3 lichen = vec3(.018,.23,.19);
      #else
        vec3 lichen = vec3(.114,.18,.019);
      #endif
      diffuseColor.rgb = mix(grain,lichen,moss*.72);
      float line = abs(fract(2.*growth.x+.065*sin(growth.y*9.)+.5)-.5);
      float inlay = (1.-smoothstep(.004,.012+fwidth(line),line))*detail;
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.84,.46,.11),.76*inlay);
      totalEmissiveRadiance += vec3(.22,.10,.018)*inlay;
      `,
    )
  }
}

export async function worldAsh(oakTexture?: Promise<T.Texture | undefined>) {
  const [{ scene }, oak] = await Promise.all([
    new GLTFLoader().loadAsync('/art/world-ash.glb'),
    oakTexture,
  ])
  const sap = { value: 0.2 }
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    part.castShadow = part.receiveShadow = true
    const material = part.material
    if (part.name === 'PalaceBark') {
      // The gallery needs a dark wood backing between the arched windows.
      const wall = material.clone()
      wall.vertexColors = false
      wall.color.setHex(oak ? 0xcab8a8 : 0x482819)
      if (oak) {
        wall.map = oak
        wall.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
          shader.vertexShader = shader.vertexShader.replace(
            '#include <uv_vertex>',
            `#include <uv_vertex>
             vMapUv = vec2(atan(position.z,position.x)*.63662, position.y*.002);`,
          )
        }
      }
      part.material = wall
    } else if (material.name === 'AshTimber') {
      ashTimber(material, oak)
    } else if (material.name === 'OakRoots') {
      oakMaterial(material, sap, oak)
      material.color.setRGB(1.38, 1.22, 1.05)
    }
    if (material.name === 'Grove' || material.name === 'GrovePaint') {
      grove(material, sap)
    }
    if (material.name === 'Filigree') {
      // The sky is a backdrop, so give the thin gold ribs a reflected sky band.
      material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 reflected = reflect(-normalize(vViewPosition),normal);
          float sky = smoothstep(-.14,.68,reflected.y);
          float shine = pow(abs(reflected.y),14.) + .32*sky;
          outgoingLight += diffuseColor.rgb*(.12+shine);
          #include <opaque_fragment>
        `)
      }
    }
    if (part.name === 'Nucleus') {
      material.dispose()
      part.material = amber()
    }
  })
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return {
    scene,
    animate(model: T.Group) {
      const tree = model.getObjectByName('WorldAsh')!
      const branches = tree.children.filter((part) => part.name.startsWith('Bough'))
      const seed = tree.getObjectByName('Nucleus') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>
      let time = 0
      return (dt: number) => {
        if (!model.visible) return
        time = reduced.matches ? 0 : time + dt
        const wave = 0.5 + 0.5 * Math.sin(time * 1.57)
        sap.value = 0.13 + 0.2 * wave
        seed.scale.setScalar(1 + wave * 0.036)
        seed.material.uniforms.pulse.value = wave
        branches.forEach((branch, i) => {
          branch.rotation.z = 0.023 * Math.sin(time * 1.4 + i * 1.7)
          branch.rotation.x = 0.018 * Math.sin(time * 1.8 + i * 0.82)
        })
      }
    },
  }
}
