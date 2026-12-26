import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { scrapPaint } from './scrapPaint.ts'

export const noise = `
  float hash(vec3 p) {
    p = fract(p*vec3(.1031,.1030,.0973));
    p += dot(p,p.yxz+33.33);
    return fract((p.x+p.y)*p.z);
  }
  float grain(vec3 p) {
    vec3 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(
      mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
          mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
      mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),
          mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
  }
`

// Patina is evaluated in each rotating part's own space, in authoring units.
export function salvage(material: T.MeshStandardMaterial, enamel?: T.Color) {
  if (material.name === 'ScrapPaint') {
    if (enamel) material.defines = { ...material.defines, BLUE_PLATES: 1 }
    return scrapPaint(material)
  }
  material.metalness = 0.33
  material.roughness = 0.5
  material.onBeforeCompile = (shader) => {
    const header = 'varying vec3 scrap; varying float cavity; varying float bevel;\n'
    shader.vertexShader =
      header +
      'attribute float _ao;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        scrap = position;
        cavity = _ao;
        bevel = smoothstep(.09,.43,abs(normal.z)) * (1.-smoothstep(.9,.99,abs(normal.z)));
      `,
      )
    shader.uniforms.scrapEnamel = { value: enamel ?? new T.Color(0) }
    shader.fragmentShader =
      header +
      'uniform vec3 scrapEnamel;\n' +
      noise +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      float stain=grain(scrap*.022);
      float chip=grain(scrap*.094);
      float dust=grain(scrap*.35);
      float scratch=grain(vec3(scrap.x+scrap.z,scrap.y+.21*scrap.x,scrap.z)*vec3(.38,.025,.19));
      float detail=1.-smoothstep(2.5,12.,length(fwidth(scrap)));
      float paint=smoothstep(.09,.29,diffuseColor.r-diffuseColor.g*2.6);
      float pits=.31*stain+.34*chip+.23*dust+.12*scratch;
      float worn=smoothstep(.623,.707,pits+.078*bevel);
      float oxide=smoothstep(.575,.649,pits+.05*bevel)*(1.-worn*.7);
      float grit=detail*(dust-.5);
      float access=.13+.91*smoothstep(.06,.93,cavity);
      float brass=smoothstep(.12,.28,diffuseColor.r)*smoothstep(.064,.15,diffuseColor.g);
      // The painted plates have much less green than the rust and copper.
      // Preserve the original shade per plate before applying wear and oxide.
      if (dot(scrapEnamel,scrapEnamel)>0.) {
        float red=diffuseColor.r;
        float enamel=smoothstep(.1,.22,red)*(1.-smoothstep(.07,.14,diffuseColor.g/max(red,.001)));
        diffuseColor.rgb=mix(diffuseColor.rgb,scrapEnamel*red,enamel);
      }
      vec3 base=diffuseColor.rgb*vec3(1.12,1.,.97);
      base=mix(base,vec3(.26,.061,.012)*(.56+chip),oxide*.92);
      base=mix(base,vec3(.158,.124,.098)*(.4+stain),worn*(.38+.53*paint));
      base*=.51+.87*stain+.2*chip+.5*grit;
      base+=vec3(.39,.3,.24)*smoothstep(.745,.857,chip*.32+dust*.53+scratch*.15)*detail;
      float exposed=max(worn,1.-paint);
      diffuseColor.rgb=mix(diffuseColor.rgb,base,.44+.56*detail);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.55+.29*oxide-.23*exposed+.21*grit,.21,.87);
    `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
      vec3 n1=cross(dy,normal),n2=cross(normal,dx);
      float det=dot(dx,n1);
      float h=(.34*chip+.16*dust+.13*scratch-.23*worn)*.00083*detail;
      vec3 grad=n1*dFdx(h)+n2*dFdy(h);
      normal=normalize(normal+sign(det)*grad/max(abs(det),.00000004));
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      // Cool reflected snow at grazing angles, a warm sky rim and polished nicks.
      vec3 v=normalize(vViewPosition);
      vec3 r=transformDirectionByInverseViewMatrix(reflect(-v,normal),viewMatrix);
      float glancing=pow(1.-max(0.,dot(v,normal)),3.);
      float sky=smoothstep(-.17,.16,r.y);
      float sun=pow(max(0.,dot(r,normalize(vec3(.47,.69,.53)))),mix(66.,13.,roughnessFactor));
      vec3 spec=mix(vec3(.03,.022,.019),vec3(.17,.18,.21),sky);
      spec+=vec3(2.4,1.6,.83)*sun;
      spec+=vec3(.47,.49,.52)*exp(-abs(r.y+.22)*16.);
      float sheen=(.026+.19*exposed+.46*glancing)*(1.-.67*oxide);
      spec*=mix(vec3(1.),vec3(1.22,.74,.35),brass);
      outgoingLight=(outgoingLight*vec3(1.25,1.04,.91)+spec*sheen)*access;
      #include <opaque_fragment>
    `,
        )
  }
}

function furnace(heat: T.IUniform<number>, clock: T.IUniform<number>) {
  return new T.ShaderMaterial({
    uniforms: { heat, clock },
    vertexShader: `
      varying vec3 local;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        local=position/185.;
        n=normalMatrix*normal;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        eye=-mv.xyz;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 local;
      varying vec3 n;
      varying vec3 eye;
      uniform float heat,clock;
      void main(){
        float d=length(local.xy);
        float time=clock*.46;
        float theta=2.7*d+time+.34*sin(time+d*8.);
        vec2 p=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*local.xy;
        vec3 q=vec3(p*4.,time*.53);
        float lava=grain(q)*.52+grain(q*2.7)*.27+grain(q*7.)*.14+grain(q*16.)*.07;
        float streams=abs(sin(24.*d+lava*13.-time*4.));
        float ember=1.-smoothstep(.04,.39,streams);
        float value=clamp(1.-d*1.24+(lava-.5)*.93+ember*.24+.49*heat,0.,1.);
        vec3 color=mix(vec3(.044,.001,.003),vec3(.84,.023,.001),smoothstep(.08,.58,value));
        color=mix(color,vec3(1.,.38,.008),smoothstep(.56,.84,value));
        color=mix(color,vec3(1.,.98,.53),smoothstep(.83,1.,value));
        color+=vec3(1.,.18,.006)*exp(-abs(d-.963)*61.)*.85;
        vec3 refl=reflect(-normalize(eye),normalize(n));
        float sky=smoothstep(.53,.64,refl.y)*(1.-smoothstep(.78,.92,refl.y));
        color+=vec3(.28,.21,.29)*sky*(.3+.7*smoothstep(.21,.52,d));
        color+=vec3(.28,.22,.25)*smoothstep(.68,.88,local.y)*smoothstep(.13,.44,-local.z);
        color+=vec3(.95,.79,.64)*pow(max(0.,dot(refl,normalize(vec3(.43,.68,.59)))),125.);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  })
}

export function chimneySmoke(model: T.Group, clock: T.IUniform<number>, heat: T.IUniform<number>, count = 2) {
  const data = new T.BufferGeometry()
  const position: number[] = [],
    cycles: number[] = []
  for (let i = 0; i < count; i++) {
    const p = model.worldToLocal(model.getObjectByName('Exhaust' + i)!.getWorldPosition(new T.Vector3()))
    for (let j = 0; j < 13; j++) {
      position.push(p.x, p.y, p.z)
      cycles.push((j + 0.4 * i) / 13, count === 3 ? -0.24 - i * 0.025 : i ? -0.1 : 0.025)
    }
  }
  data.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  data.setAttribute('cycle', new T.Float32BufferAttribute(cycles, 2))
  const height = { value: 1 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { clock, heat, height },
    vertexShader: `
      attribute vec2 cycle;
      uniform float heat,clock,height;
      varying float age;
      varying float seed;
      void main(){
        age=fract(clock*.68+cycle.x);
        seed=cycle.x*41.;
        vec3 offset=vec3(cycle.y*age + .11*age*age+.046*sin(seed+clock*2.)*age,
          (.42+heat*.185)*age,age*.043*cos(seed+clock));
        vec4 p=modelViewMatrix*vec4(position+offset,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp((.099+age*.23+heat*.04)*height*projectionMatrix[1][1]/(-2.*p.z),1.,230.);
      }`,
    fragmentShader:
      noise +
      `
      varying float age,seed;
      uniform float heat;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float s=grain(vec3(p*3.,seed+age*2.));
        float alpha=(1.-smoothstep(.16,1.,length(p)+.44*(s-.5)))*(1.-age)*smoothstep(0.,.13,age);
        gl_FragColor=vec4(mix(vec3(.021,.018,.018),vec3(.49,.52,.57),age*.82+s*.16),alpha*(.44+.25*heat));
        #include <colorspace_fragment>
      }`,
  })
  const plume = new T.Points(data, material)
  plume.name = 'Soot'
  plume.raycast = () => {}
  const size = new T.Vector2()
  plume.onBeforeRender = (r) => {
    height.value = r.getDrawingBufferSize(size).y
  }
  model.add(plume)
  return plume
}

export async function crucible() {
  const { scene, animations } = await new GLTFLoader().loadAsync('/art/crucible.glb')
  const lens = scene.getObjectByName('CrucibleLens')
  const rim = scene.getObjectByName('VesselLights')
  if (
    !(lens instanceof T.Mesh) ||
    !(rim instanceof T.Mesh) ||
    !animations.length ||
    !scene.getObjectByName('Exhaust0') ||
    !scene.getObjectByName('Exhaust1')
  )
    throw new Error('Incomplete Crucible asset')
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    if (node.material instanceof T.MeshStandardMaterial && node !== lens) salvage(node.material)
    node.castShadow = node.receiveShadow = true
  })
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return {
    scene,
    animate(model: T.Group, enamel?: number) {
      // Mesh clones share geometry, but each cannon has its own firing cycle.
      const heat = { value: 0 },
        clock = { value: 0 }
      const firebox = model.getObjectByName('CrucibleLens') as T.Mesh
      firebox.material = furnace(heat, clock)
      const lights = rim.material.clone()
      lights.color.setHex(0xff6b0a)
      const painted = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
      model.traverse((node) => {
        if (!(node instanceof T.Mesh)) return
        if (node.material === rim.material) node.material = lights
        if (enamel === undefined || !(node.material instanceof T.MeshStandardMaterial)) return
        const source = node.material
        if (!painted.has(source)) {
          const copy = source.clone()
          salvage(copy, new T.Color(enamel))
          painted.set(source, copy)
        }
        node.material = painted.get(source)!
      })
      const mixer = new T.AnimationMixer(model)
      mixer.clipAction(animations[0]).play()
      const body = model.getObjectByName('Crucible')!
      const plume = chimneySmoke(model, clock, heat)
      const hot = new T.Color(0xffce48),
        dim = new T.Color(0xff4c04)
      return (dt: number) => {
        if (!model.visible) return
        plume.visible = !reduced.matches
        heat.value = reduced.matches ? 0 : (body.userData.heat ?? 0)
        if (!reduced.matches) {
          mixer.update(dt * (1 + heat.value * 6))
          clock.value += dt * (1 + heat.value * 1.2)
        }
        lights.color
          .copy(dim)
          .lerp(hot, Math.min(1, 0.12 + 0.1 * Math.sin(clock.value * 4) + 0.79 * heat.value))
      }
    },
  }
}
