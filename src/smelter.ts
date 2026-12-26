import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { chimneySmoke, noise } from './crucible'
import { foundryMetal } from './forge'
import { halo } from './shapes'

function firebox(clock: T.IUniform<number>) {
  return new T.ShaderMaterial({
    uniforms: { clock },
    vertexShader: `
      varying vec2 face;
      void main(){
        face=position.xy/109.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:
      noise +
      `
      varying vec2 face;
      uniform float clock;
      void main(){
        vec3 p=vec3(face*vec2(4.,2.),clock*.7);
        p.y-=2.7*clock;
        p.x+=.84*grain(p*.77);
        float f=.59*grain(p)+.26*grain(2.31*p)+.15*grain(5.73*p);
        float hot=1.-smoothstep(.42,.99,abs(face.x));
        float a=.18+.24*hot-.34*face.y+1.43*(f-.4);
        vec3 c=mix(vec3(.12,.004,.001),vec3(1.,.056,.001),smoothstep(-.13,.45,a));
        c=mix(c,vec3(1.,.45,.006),smoothstep(.47,.85,a));
        c=mix(c,vec3(1.,.93,.41),smoothstep(.85,1.18,a));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })
}

function slits(material: T.MeshBasicMaterial, clock: T.IUniform<number>) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      'varying vec3 slit;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n slit=position;')
    shader.fragmentShader =
      'varying vec3 slit;uniform float clock;\n' +
      noise +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 q=slit*vec3(.1,.038,.1)-vec3(0.,clock*2.,0.);
      float burn=grain(q)*.76+grain(q*3.)*.24;
      outgoingLight=mix(vec3(.64,.021,.001),outgoingLight,smoothstep(.21,.54,burn));
      outgoingLight=mix(outgoingLight,vec3(1.,.78,.18),smoothstep(.53,.86,burn));
      #include <opaque_fragment>
    `,
      )
  }
}

function bannerCloth(material: T.MeshStandardMaterial, clock: T.IUniform<number>) {
  material.roughness = 1
  material.onBeforeCompile = (shader) => {
    shader.uniforms.clock = clock
    shader.vertexShader =
      'uniform float clock; varying vec2 cloth;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      cloth=position.xy;
      float t=-position.x/241.;
      float wave=t*10.-clock*3.7+position.y*.016;
      transformed.z+=t*(22.*sin(wave)+6.*sin(2.12*wave-clock));
      transformed.y+=t*(12.*cos(wave)+4.*sin(clock*2.1));
    `,
      )
    shader.fragmentShader =
      'varying vec2 cloth;\n' +
      noise +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float fleck=grain(vec3(cloth*.24,1.));
      float mark=abs(cloth.x-.59*cloth.y+82.);
      float ink=1.-smoothstep(8.,15.,mark+fleck*6.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.59,.32),ink*smoothstep(.21,.47,fleck));
      diffuseColor.rgb*=.32+.7*fleck+.29*grain(vec3(cloth*.05,2.));
    `,
      )
  }
}

export async function smelter() {
  const { scene, animations } = await new GLTFLoader().loadAsync('/art/smelter.glb')
  const windowLight = scene.getObjectByName('FortressLights')
  const mill = animations.find((a) => a.name === 'Mill')
  if (
    !(windowLight instanceof T.Mesh) ||
    !mill ||
    !scene.getObjectByName('Banner') ||
    !scene.getObjectByName('Firebox') ||
    [0, 1, 2].some((i) => !scene.getObjectByName('Exhaust' + i))
  )
    throw new Error('Incomplete Smelter asset')

  const clock = { value: 0 },
    heat = { value: 0.4 }
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (node.name === 'Firebox') node.material = firebox(clock)
    else if (node.name === 'Banner') bannerCloth(node.material, clock)
    else if (node === windowLight) slits(node.material, clock)
    else if (node.material instanceof T.MeshStandardMaterial) foundryMetal(node.material, heat)
    node.castShadow = node.receiveShadow = true
  })
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return {
    scene,
    animate(model: T.Group) {
      const mixer = new T.AnimationMixer(model)
      mixer.clipAction(mill).play()
      const plume = chimneySmoke(model, clock, heat, 3)
      const glow = halo(model, 0xff5805, 0.41, 0.039, 0.126, -0.307)
      glow.raycast = () => {}
      const orange = new T.Color(0xff5205),
        gold = new T.Color(0xffc540)
      return (dt: number) => {
        if (!model.visible) return
        plume.visible = !reduced.matches
        if (!reduced.matches) {
          mixer.update(dt)
          clock.value = mixer.time
        }
        const t = clock.value
        heat.value = 0.38 + 0.18 * Math.sin(3 * t) + 0.09 * Math.sin(8.1 * t) + 0.04 * Math.sin(21 * t)
        windowLight.material.color.copy(orange).lerp(gold, heat.value)
        glow.material.opacity = 0.34 + 0.48 * heat.value
      }
    },
  }
}
