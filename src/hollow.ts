import * as T from 'three'
import { stoneSlabs } from './arenaRelief'
import { inscriptions } from './citadel'
import { noise } from './crucible'
import { size } from './optics'
import { cornerOffset, frieze, inlay, mountCorner, mountProp, type FrameParts } from './realmParts'
import { bake, box, cyl, group, half, halo, mat, mesh, pi } from './shapes'

function woods(scene: T.Scene, sky: T.Texture, time: T.IUniform<number>) {
  const backdrop = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms: { forest: { value: sky }, transform: { value: sky.matrix }, time },
    depthWrite: false,
    vertexShader: `
      varying vec2 coord;
      uniform mat3 transform;
      void main() {
        coord = (transform * vec3(uv,1.)).xy;
        gl_Position = vec4(position.xy,1.,1.);
      }`,
    fragmentShader: noise + `
      uniform sampler2D forest;
      uniform float time;
      varying vec2 coord;
      float eyes(vec2 at, float phase) {
        vec2 d=coord-at;
        d.x=abs(d.x)-.0042;
        d.y-=d.x*.46;
        float r=length(d*vec2(690.,1050.));
        float gaze=smoothstep(-.4,.42,sin(time*.51+phase));
        float blink=smoothstep(-1.,-.965,cos(2.3*time+phase));
        return (exp(-r*r)+.10*exp(-r*.31))*gaze*blink;
      }
      void main() {
        vec3 col=texture2D(forest,coord).rgb;
        float fog=grain(vec3(coord*vec2(6.,12.)-vec2(time*.042,0.),time*.047));
        col+=vec3(.023,.041,.05)*fog*fog*(1.-smoothstep(.34,.8,coord.y));
        float watch=eyes(vec2(.068,.81),1.)+eyes(vec2(.91,.826),4.)+eyes(vec2(.153,.89),.1);
        gl_FragColor=vec4(col+vec3(1.8,.51,.05)*watch,1.);
        #include <colorspace_fragment>
      }`,
  }))
  backdrop.frustumCulled = false
  backdrop.renderOrder = -1
  backdrop.onBeforeRender = () => sky.updateMatrix()
  scene.background = null
  scene.add(backdrop)
}

// Each quadrant contains a different end-grain cut. Keep a gutter around it for mip filtering.
function oakFloor(scene: T.Scene, atlas: T.Texture) {
  const g = stoneSlabs()
  const { uv, position } = g.attributes
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i) + half, z = position.getZ(i) + half
    const col = Math.floor(x), row = Math.floor(z)
    const hash = ((col + 19 * row + 1) * 2654435761) >>> 0
    const u = (x - col - .5) * .475
    const v = (z - row - .5) * .475
    const a = (hash >>> 28) % 4 * pi / 2
    uv.setXY(i, .25 + .5 * (hash >>> 31) + u * Math.cos(a) - v * Math.sin(a),
      .25 + .5 * ((hash >>> 24) & 1) + u * Math.sin(a) + v * Math.cos(a))
  }
  const oak = mat(0xe0e7ed, .05, .48, { map: atlas, bumpMap: atlas, bumpScale: .009, vertexColors: true })
  mesh(scene, g, oak)
  box(scene, mat(0x1b1717), 10.68, .74, 10.68, 0, -.48, 0, .038)
}

function smoke(time: T.IUniform<number>, phase: number) {
  return new T.ShaderMaterial({
    uniforms: { time, phase: { value: phase } },
    depthWrite: false,
    transparent: true,
    vertexShader: `
      varying vec2 st;
      void main() {
        st=uv;
        vec4 origin=modelViewMatrix*vec4(0.,0.,0.,1.);
        vec3 rise=mat3(modelViewMatrix)*vec3(0.,1.,0.);
        origin.xyz+=vec3(position.x,0.,0.)+uv.y*rise*1.1;
        gl_Position=projectionMatrix*origin;
      }`,
    fragmentShader: noise + `
      uniform float phase, time;
      varying vec2 st;
      void main() {
        float t=time*.58+phase;
        float y=st.y;
        vec3 p=vec3(st*vec2(6.,4.)-vec2(0.,t*1.6),t*.52);
        float n=grain(p)+.42*grain(p*2.7)+.2*grain(p*6.);
        float x=(st.x-.5-.14*y*sin(t+y*5.)-.09*(n-.7))/(.11+.19*y);
        float density=exp(-2.2*x*x)*smoothstep(.4,1.2,n);
        gl_FragColor=vec4(vec3(.41,.43,.47),.62*density*(1.-y)*smoothstep(.0,.13,y));
        #include <colorspace_fragment>
      }`,
  })
}

export function packHollow(scene: T.Scene, sky: T.Texture, oak: T.Texture, parts: FrameParts) {
  const time = { value: 0 }
  woods(scene, sky, time)
  oakFloor(scene, oak)
  const { crest, panel, corner } = parts
  if (crest) inlay(crest, time, 'eyes')
  if (corner) inlay(corner, time, 'coal')
  if (panel) {
    // The hide and the rail share a mesh. Only the loose tip catches the wind.
    panel.material.onBeforeCompile = (s) => {
      s.uniforms.windTime = time
      s.vertexShader = 'uniform float windTime;\n' + s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
          float tip=(1.-smoothstep(.04,.14,abs(position.x-.087)))
            *(1.-smoothstep(.05,.29,position.y))*smoothstep(.02,.058,position.z);
          float phase=windTime*1.86+dot(instanceMatrix[3].xz,vec2(1.1,.65));
          transformed.xz+=tip*vec2(.004*sin(phase), .006*cos(phase*.83));`,
      )
    }
    frieze(scene, panel, 'hollow')
  }
  const bark = mat(0x977556, .03, .74, { map: oak })
  const strap = mat(0x836143, .38, .56)
  const edge = cornerOffset
  const band = new T.Group()
  box(band, bark, 2 * edge, .86, .39, 0, -.424, half + .19, .025)
  cyl(band, bark, .076, .076, 10.32, 0, -.018, half + .327, 12).rotation.z = pi / 2
  for (const x of [-3.74, -2.5, -1.26, 1.26, 2.5, 3.74]) {
    for (let n = -1; n <= 1; n++)
      cyl(band, strap, .086, .086, .023, x + .025 * n, -.018, half + .327, 12).rotation.z = pi / 2
  }
  bake(band)
  const halos: T.Sprite[] = []
  for (let i = 0; i < 4; i++) {
    const side = group(scene)
    side.rotation.y = i * pi / 2
    side.add(i ? band.clone() : band)
    const labels = mesh(side, new T.PlaneGeometry(size, .24), inscriptions(i), 0, .026, half + .125)
    labels.rotation.x = -pi / 2
    labels.castShadow = false
    if (crest) mountProp(side, crest, [0, -.46, edge + .383], [2.38, 1.25, .70])
    const brazier = group(side)
    brazier.name = 'Hollow brazier ' + i
    if (corner) mountCorner(brazier, corner, 'hollow')
    else {
      cyl(brazier, bark, .41, .39, 1.12, edge, -.33, edge, 14)
      const coal = new T.MeshBasicMaterial({ color: 0xff4909 })
      cyl(brazier, coal, .225, .19, .02, edge, .23, edge, 15)
    }
    halos.push(halo(brazier, 0xff4204, 1.14, edge, .28, edge))
    const plume = mesh(brazier, new T.PlaneGeometry(1.22, 1), smoke(time, i * 2.7), edge, .21, edge)
    plume.castShadow = false
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return (t: number) => {
    time.value = reduced.matches ? 0 : t
    halos.forEach((h, i) => {
      h.material.opacity = .65 + .13 * Math.sin(time.value * 7 + i) + .055 * Math.sin(time.value * 19 + 3 * i)
    })
  }
}
