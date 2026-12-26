import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { heliodor } from './equinox'
import { noise } from './crucible'

function sunstone(energy: T.IUniform<number>, clock: T.IUniform<number>) {
  return new T.ShaderMaterial({
    uniforms: { energy, clock },
    vertexShader: `
 varying vec3 pos,n,eye;
 void main(){
   pos=normalize(normalMatrix*(position+vec3(0.,9.6,0.)));
   n=normalMatrix*normal;
   vec4 mv=modelViewMatrix*vec4(position,1.);
   eye=-mv.xyz;
   gl_Position=projectionMatrix*mv;
 }`,
    fragmentShader: `
 varying vec3 pos,n,eye;
 uniform float energy,clock;
 void main(){
   vec3 e=normalize(eye), f=normalize(n);
   vec3 r=reflect(-e,f);
   float light=dot(r,normalize(vec3(-.45,.7,.42)));
   float glint=pow(max(0.,light),18.);
   float edge=1.-abs(dot(e,f));
   float shine=.5+.5*sin(13.*r.x+6.*r.y+clock*.45);
   vec3 color=mix(vec3(.013,.052,.002),vec3(.48,.79,.015),shine*shine);
   color+=vec3(.95,1.,.18)*pow(edge,2.)+glint*vec3(1.,1.,.86);
   vec2 q=pos.xy + vec2(0.,.096);
   float d=length(q);
   float star=exp(-124.*abs(q.x*q.y))*.29+exp(-118.*abs(q.x*q.x-q.y*q.y))*.14;
   float power=.5+.08*sin(clock*2.)+energy*.9;
   vec3 inside=refract(-e,f,.67);
   float caustic=abs(sin(inside.x*9.+q.y*4.+r.x*7.)*cos(inside.y*8.+q.x*8.-r.z*7.));
   color*=.27+.71*caustic;
   color+=vec3(.89,1.,.19)*pow(caustic,13.)*.67;
   color+=vec3(1.,.94,.51)*smoothstep(.945,.996,abs(sin(18.*inside.y+13.*inside.x+q.x*5.))) * pow(edge,.8);
   color+=vec3(1.,.81,.023)*(star+1.64*exp(-d*d*8.))*power;
   color+=vec3(1.,1.,.7)*pow(max(0.,1.-d),6.)*power*4.;
   color+=vec3(.48,.57,.006)*energy*(.08+shine*.38);
   gl_FragColor=vec4(color,1.);
   #include <colorspace_fragment>
 }`,
  })
}

export async function loadOak() {
  const oak = await new T.TextureLoader().loadAsync('/art/ridge-oak.webp')
  oak.colorSpace = T.SRGBColorSpace
  oak.anisotropy = 4
  oak.wrapS = oak.wrapT = T.RepeatWrapping
  return oak
}

export function oakMaterial(mat: T.MeshStandardMaterial, sap: T.IUniform<number>, oak?: T.Texture) {
  if (oak) mat.map = oak
  if (mat.name === 'RidgeBark' || mat.name === 'OakHusk') {
    mat.defines = { ...mat.defines, OAK_PANEL: 1 }
    if (!oak) mat.color.setHex(0x805737)
  } else mat.roughness = 0.81
  grove(mat, sap)
}

// Follow each branch's grain instead of projecting the bark in world space.
export function grove(mat: T.MeshStandardMaterial, energy: T.IUniform<number>, ridgeOak?: T.Texture) {
  if (mat.name === 'GrovePaint' && mat.map) {
    // Preserve the bark and gilding while bringing out the living foliage.
    mat.map.anisotropy = 8
    mat.bumpMap = mat.map
    mat.bumpScale = .45
    mat.color.setScalar(1.38)
    if (ridgeOak) mat.defines = { ...mat.defines, RIDGE_GRAIN: 1 }
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.sap = energy
      if (ridgeOak) {
        shader.uniforms.ridgeOak = { value: ridgeOak }
        const point = 'varying vec3 shieldPoint;\n'
        shader.vertexShader = point + shader.vertexShader.replace(
          '#include <begin_vertex>', '#include <begin_vertex>\nshieldPoint = position*.001;',
        )
        shader.fragmentShader = point + 'uniform sampler2D ridgeOak;\n' + shader.fragmentShader
      }
      shader.fragmentShader = 'uniform float sap;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
        #include <map_fragment>
        vec3 paint = diffuseColor.rgb;
        float green = smoothstep(.01,.13,paint.g - max(.82*paint.r,paint.b));
        float gold = smoothstep(.18,.63,paint.r) * smoothstep(.04,.23,paint.g-paint.b) * (1.-green);
        #ifdef RIDGE_GRAIN
          vec3 p = shieldPoint;
          vec2 surface = vec2(p.x+.23*p.z+.008*sin(31.*p.y+17.*p.x),p.y+.41*p.z);
          vec2 grainUV = surface*vec2(1.4,.87);
          float grain = texture2D(ridgeOak,grainUV).g;
          float mean = texture2D(ridgeOak,grainUV,3.5).g;
          float closeUp = 1.-smoothstep(.002,.008,length(fwidth(p)));
          float bark = (1.-green)*(1.-gold)*smoothstep(.018,.13,paint.r);
          vec3 broad = texture2D(map,vMapUv,2.5).rgb*diffuse;
          vec3 relief = clamp(paint-broad,-paint*.48,paint*.48);
          paint += relief*.58*bark*closeUp;
          paint *= 1.+clamp((grain-mean)*4.6,-.50,.56)*bark*closeUp;
          diffuseColor.rgb = paint;
        #endif
        #ifdef GROVE_TURQUOISE
          // A cool wash on exposed bark, with stronger colour in the canopy.
          float lightness = dot(paint, vec3(.30,.60,.10));
          vec3 patina = vec3(.18,1.31,1.22) * lightness;
          vec3 coolBark = mix(paint, patina, .68 * smoothstep(.025,.32,lightness));
          diffuseColor.rgb = mix(coolBark, vec3(.19,1.09,.93)*paint.g, green);
        #else
          diffuseColor.rgb *= mix(vec3(1.), vec3(.53,1.28,.67), green);
        #endif
        vec3 sapColor = vec3(1.,.61,.08);
        totalEmissiveRadiance += sapColor * (.052*green + .45*gold) * sap;
        `,
      )
    }
    return
  }
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.sap = energy
    const header = 'varying vec2 grainUV;\nvarying vec3 branchPoint;\nvarying float access;\n'
    shader.vertexShader =
      header +
      'attribute float _ao;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
 #include <begin_vertex>
 grainUV=uv;
 access=_ao;
 branchPoint=position;
 `,
      )
    shader.fragmentShader =
      header +
      noise +
      'uniform float sap;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
 #ifdef USE_MAP
   #ifdef OAK_PANEL
     vec3 oak=texture2D(map,vMapUv).rgb;
   #else
     vec3 oak=texture2D(map,grainUV*vec2(.28,.142)).rgb;
   #endif
   float ridge=dot(oak,vec3(.35,.55,.1));
 #endif
 `,
        )
        .replace(
          '#include <color_fragment>',
          `
 #include <color_fragment>
 float inlay=1.-step(-1.5,grainUV.x);
 float leaf=1.-step(-.5,grainUV.x)-inlay;
 float wood=1.-inlay-leaf;
 float w=abs(grainUV.x+1.)/.36;
 float veinPhase=grainUV.y-.10*w-.052*w*w;
 float vein=abs(fract((veinPhase-.12)/.114+.5)-.5);
 float network=(1.-smoothstep(.004,.025+fwidth(veinPhase)*3.,vein))*leaf*
   smoothstep(.06,.23,w)*(1.-smoothstep(.72,.94,w))*smoothstep(.04,.2,grainUV.y)*(1.-smoothstep(.74,.9,grainUV.y));
 vec3 q=branchPoint*.044;
 float wave=grain(q*.45);
 vec3 fiber=vec3(grainUV*vec2(17.,2.32),1.);
 fiber.x+=wave*4.4;
 float furrow=grain(fiber);
 float fine=grain(fiber*3.2);
 float grainLevel=.55*furrow+.28*fine+.17*grain(q*5.);
 float detail=1.-smoothstep(.24,1.3,length(fwidth(q)));
 float bark=mix(1.,.015+1.94*grainLevel+1.88*(wave-.5),detail);
 diffuseColor.rgb*=mix(1.,max(.09,bark),wood);
 diffuseColor.rgb*=1.+(grain(q*4.)-.5)*detail*.76;
 diffuseColor.rgb*=1.+leaf*(wave-.5)*.85;
 float fissure=1.-smoothstep(.235,.44,grainLevel);
 diffuseColor.rgb*=1.-fissure*wood*.82*detail;
 #ifdef USE_MAP
   #ifdef OAK_PANEL
     diffuseColor.rgb=vColor.rgb*oak*.84;
   #else
     diffuseColor.rgb=mix(diffuseColor.rgb,(.4*diffuseColor.rgb+.6*oak)*(.42+.68*grainLevel),wood);
   #endif
 #endif
 float top=transformDirectionByInverseViewMatrix(normalize(vNormal),viewMatrix).y;
 float patchiness=.45*wave+.27*grain(q*1.68)+.19*grain(q*4.)+.09*grain(q*9.);
 float moss=wood*smoothstep(.48,.62,patchiness)*smoothstep(.0,.68,top);
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.086,.124,.009)*(.25+fine),moss);
 #ifdef RIDGE_STUMP
   float snow=0.;
 #elif defined(OAK_PANEL)
   float snow=smoothstep(.45,.62,patchiness+.08*top)*smoothstep(.47,.9,top);
 #else
   float snow=wood*smoothstep(.65,.71,patchiness+.12*top)*smoothstep(.39,.91,top);
 #endif
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.89,.905,.94),snow);
 `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
 #include <normal_fragment_maps>
 vec3 dx=dFdx(vViewPosition),dy=dFdy(vViewPosition);
 vec3 sx=cross(dy,normal),sy=cross(normal,dx);
 float det=dot(dx,sx);
 float depth=((grainLevel-.5)*.0038-.0011*fissure+.002*snow)*wood*detail;
 #ifdef USE_MAP
   depth=wood*(.0048*sqrt(ridge)+.0014*snow+.0008*moss);
 #endif
 vec3 slope=sx*dFdx(depth)+sy*dFdy(depth);
 normal=normalize(normal+sign(det)*slope/max(abs(det),.00000002));
 `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
 vec3 e=normalize(vViewPosition);
 vec3 r=reflect(-e,normal);
 float rim=pow(1.-max(0.,dot(e,normal)),3.);
 float gloss=pow(max(0.,dot(r,normalize(vec3(-.4,.75,.41)))),33.);
 float sky=smoothstep(.14,.7,r.y);
 vec3 gilt=vec3(1.,.57,.093);
 vec3 reflection=gilt*(.05+.63*sky+rim)+vec3(1.,.98,.59)*(gloss+pow(abs(r.y),18.));
 outgoingLight=mix(outgoingLight,outgoingLight*.4+reflection,inlay+.54*network);
 outgoingLight+=leaf*vec3(.008,.021,.001)*(.4+rim+wave);
 outgoingLight*=.21+.84*smoothstep(.04,.91,access);
 outgoingLight+=gilt*wood*.17*rim*access;
 #ifndef USE_MAP
 outgoingLight+=wood*vec3(.64,.46,.34)*smoothstep(.67,.91,grainLevel)*detail*access;
 #endif
 outgoingLight+=sap*(inlay*gilt*.44+leaf*vec3(.039,.085,.002));
 #include <opaque_fragment>
 `,
        )
  }
}

export type GroveSource = 'equinox' | 'bloom'
export async function groveSource(type: GroveSource, radial: T.Texture, sky: T.Texture) {
  const dial = type === 'equinox'
  const { scene, animations } = await new GLTFLoader().loadAsync(
    dial ? '/art/equinox.glb' : '/art/sun-bloom.glb',
  )
  const clip = T.AnimationClip.findByName(animations, dial ? 'Alignment' : 'Blossom')
  if (!clip) throw new Error('Missing animation for ' + type)
  const name = dial ? 'Helios' : 'Sunstone'
  const lens = scene.getObjectByName(name)
  if (!(lens instanceof T.Mesh)) throw new Error('Missing ' + name)
  lens.material.dispose()
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    o.castShadow = o.receiveShadow = true
  })
  // Ground the roots even between updates of the board's cached shadow map.
  const roots = scene.getObjectByName('Bearing')!
  const shadow = new T.MeshBasicMaterial({
    color: 0x0c0a07,
    map: radial,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  })
  const patch = new T.PlaneGeometry(780, dial ? 780 : 540).rotateX(-Math.PI / 2)
  for (const z of dial ? [0] : [-170, 235]) {
    const contact = new T.Mesh(patch, shadow)
    contact.position.set(0, 7, z)
    contact.raycast = () => {}
    roots.add(contact)
  }
  return {
    scene,
    animate(model: T.Group) {
      // One cannon can be charging while the other is idle.
      const energy = { value: 0 },
        charge = { value: 0 },
        clock = { value: 0 }
      const crystal = model.getObjectByName(name) as T.Mesh
      crystal.material = dial ? heliodor(crystal.geometry, sky, charge, clock) : sunstone(energy, clock)
      const skins = new Map<T.MeshStandardMaterial, T.MeshStandardMaterial>()
      model.traverse((o) => {
        if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return
        let skin = skins.get(o.material)
        if (!skin) {
          skin = o.material.clone()
          grove(skin, energy)
          skins.set(o.material, skin)
        }
        o.material = skin
      })
      const mixer = new T.AnimationMixer(model)
      const gimbal = dial ? model.getObjectByName('Gimbal') : undefined
      model.userData.solar = true
      const sprouts = dial ? [] : [0, 1, 2].map((i) => model.getObjectByName('Spray' + i)!)
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
      mixer.clipAction(clip).play()
      let last = 0
      return (dt: number) => {
        if (!model.visible) return
        const t = reduced.matches ? 0 : (model.userData.solarTime ?? 0)
        if (last !== t) mixer.setTime(t)
        charge.value = t
        last = t
        energy.value = T.MathUtils.smoothstep(t, 0, 1.1) * (1 - T.MathUtils.smoothstep(t, 1.1, 1.86))
        clock.value = reduced.matches ? 0 : clock.value + dt
        if (gimbal) gimbal.rotation.y = 0.078 * Math.sin(clock.value * 0.95) * (1 - energy.value)
        sprouts.forEach((twig, i) => {
          twig.rotation.z = reduced.matches ? 0 : 0.072 * Math.sin(clock.value * 1.85 + 1.7 * i)
          twig.rotation.x = energy.value * 0.15
        })
      }
    },
  }
}
