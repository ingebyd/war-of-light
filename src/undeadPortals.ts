import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { noise } from './crucible'
import { finishUndead } from './undeadSurface'

function gateway(city: T.Texture) {
  return new T.ShaderMaterial({
    uniforms: { city: { value: city }, clock: { value: 0 }, lastHit: { value: -10 } },
    vertexShader: `
      varying vec2 pane;
      varying vec2 view;
      void main() {
        pane = position.xy / .214;
        view = normalize((inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz).xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: noise + `
      uniform sampler2D city;
      uniform float clock, lastHit;
      varying vec2 pane;
      varying vec2 view;

      // Coordinates along the left arc. Each soul trails a pair of streaming sleeves.
      float procession(float angle, float radius) {
        float offset = angle - clock*.32;
        float index = floor(offset/.52 + .76);
        float y = offset - index*.52;
        float seed = index*3.1;
        float x = radius - .818 + .046*sin(seed + clock*.68 + y*5.);
        x += .014*sin(clock*2.+y*33.+seed)*smoothstep(.02,.26,-y);
        float head = length(vec2(x,y*.79));
        float hood = 1.-smoothstep(.018,.028,head);
        float eyes = 1.-smoothstep(.003,.007,length(vec2(abs(x)-.008,y-.002)));
        float tail = smoothstep(-.35,-.05,y)*(1.-smoothstep(-.04,-.009,y));
        float width = .014 + .017*smoothstep(-.02,.06,-y);
        float sleeve = abs(abs(x) - .033 + .08*(y+.08));
        float cloth = .52*exp(-x*x/(width*width))+.59*exp(-sleeve*sleeve*4700.);
        float ripple = .63+.37*sin(x*280.+8.*y+seed);
        return (hood*(.94-.9*eyes)+tail*cloth*ripple+.13*exp(-head*21.)) *
          (1.-smoothstep(1.04,1.54,abs(angle)));
      }
      void main() {
        float r = length(pane);
        float a = atan(pane.y,-pane.x);
        float age = clock - lastHit;
        float hit = 1.-smoothstep(.02,.76,age);
        float mist = grain(vec3(pane*6.,clock*.35));
        float flame = grain(vec3(pane*24.,clock*.9));
        float edge = 1.-r;
        float rim = abs(edge - .019 - .021*(mist-.5) - .012*(flame-.5));
        float spark = exp(-rim*186.)*(.77+.55*flame);
        vec2 impact = pane - vec2(0.,-.15/.214);
        float wave = exp(-18.*abs(length(impact)-age*3.3))*hit;
        vec2 uv = .5 + pane*.49 - view*.049*(1.-r*r);
        uv += pane*(.02*(mist-.5)*pow(r,4.) + .038*wave);
        vec3 col = texture2D(city,uv).rgb * (.83-.45*r*r);
        col += vec3(.093,.026,.19)*mist*mist;
        col += vec3(.72,.57,1.)*procession(a,r);
        col += vec3(.43,.10,.91)*exp(-edge*16.)*(.49+mist);
        col += vec3(.91,.52,1.)*spark;
        col += vec3(.72,.35,1.)*(wave+hit*(.19+exp(-edge*10.)));
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}

export async function loadGrasp() {
  const { scene } = await new GLTFLoader().loadAsync('/art/grasp.glb')
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    part.castShadow = part.receiveShadow = true
    finishUndead(part.material)
  })
  return scene
}

function rift(city: T.Texture, pane: T.BufferGeometry) {
  pane.computeBoundingBox()
  const { x, y } = pane.boundingBox!.max
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      city: { value: city },
      clock: { value: 0 },
      lastHit: { value: -10 },
      halfSize: { value: new T.Vector2(x, y) },
    },
    vertexShader: `
      uniform vec2 halfSize;
      varying vec2 pane;
      varying vec2 view;
      varying vec2 impact;
      void main() {
        pane = position.xy / halfSize;
        vec3 world = (modelMatrix*vec4(position,1.)).xyz;
        impact = vec2(position.x*length(modelMatrix[0].xyz), world.y-.34)/halfSize.y;
        view = normalize((inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz).xy;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: noise + `
      uniform sampler2D city;
      uniform float clock, lastHit;
      varying vec2 pane;
      varying vec2 view;
      varying vec2 impact;
      void main() {
        vec2 p = pane;
        float edge = 1. - abs(p.x) - abs(p.y);
        float age = clock - lastHit;
        float hit = 1.-smoothstep(.035,.75,age);
        float wave = exp(-19.*abs(length(impact)-age*2.1))*hit;
        float fog = grain(vec3(p*vec2(6.,11.),clock*.45));
        float flame = grain(vec3(p*vec2(14.,41.),clock*1.5));
        float spark = exp(-125.*abs(edge-.028-.044*(fog-.5)-.024*(flame-.5)));
        vec2 uv = .5 + p*vec2(.342,.493) - .044*view*edge;
        uv += vec2(.008,.004)*(fog-.5) + p*.041*wave;
        vec3 col = texture2D(city,uv).rgb;
        for(int i=0;i<2;i++){
          float signY = i==0 ? 1. : -1.;
          float y = p.y*signY;
          float x = p.x-.39*sin(5.8*y+.07*sin(clock+y*6.))*(1.-abs(y));
          float souls = grain(vec3(x*63.,y*57.-clock*7.,float(i)));
          col += vec3(.61,.41,1.)*exp(-abs(x)*29.)*smoothstep(.39,.81,souls);
        }
        col += vec3(.39,.045,.82)*exp(-edge*11.)*(.47+flame);
        col += vec3(.95,.66,1.)*spark+vec3(.64,.39,1.)*(wave+hit*(.22+exp(-edge*7.)));
        gl_FragColor = vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
}

export async function loadPortal(kind: 'bat' | 'hand') {
  const bat = kind === 'bat'
  const [{ scene }, city] = await Promise.all([
    new GLTFLoader().loadAsync(bat ? '/art/night-bat.glb' : '/art/dead-hand.glb'),
    new T.TextureLoader().loadAsync(bat ? '/art/abyss.webp' : '/art/necropolis.webp'),
  ])
  city.colorSpace = T.SRGBColorSpace
  city.anisotropy = 8
  scene.userData.portal = kind
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    if (part.name === 'Gateway') {
      part.material.dispose()
      part.material = bat ? rift(city, part.geometry) : gateway(city)
      return
    }
    part.castShadow = part.receiveShadow = true
    if (part.material.name !== 'Amethyst') finishUndead(part.material)
  })
  return scene
}
