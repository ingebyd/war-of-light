import * as T from 'three'
import { bronze, box, cyl, gem, gold, group, halo, mat, mesh, pi, radial } from './shapes'
import { brazierOffset as offset } from './passModels'
import { noise } from './crucible'
import type { passMaterials } from './parapet'

function firelight(clock: T.IUniform<number>) {
  // Integrate through a small upright plume in world space. Looking straight
  // down still reveals the coals, without any camera-facing flame cards.
  return new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    side: T.FrontSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:
      noise +
      `
      uniform mat4 modelMatrix;
      uniform float clock;
      varying vec3 world;
      void main(){
        vec3 center=vec3(modelMatrix[3]);
        vec3 dir=normalize(world-cameraPosition);
        vec3 p=world-center;
        float time=clock+dot(center,vec3(1.6,0.,.67));
        float depth=dot(p,dir);
        float span=sqrt(max(0.,.39*.39-dot(p,p)+depth*depth));
        vec3 start=p-dir*(depth+span);
        float stepSize=2.*span/16.;
        float fire=0.;
        for(int i=0;i<16;i++){
          vec3 q=start+dir*((float(i)+.5)*stepSize);
          float h=q.y+.264;
          if(h<-.045 || h>.59)continue;
          vec3 f=vec3(q.x*10.5,q.y*4.5-time*2.84,q.z*10.5);
          float billow=grain(f+vec3(time*.44,0.,0.));
          float detail=grain(f*2.32-vec3(0.,time*.87,0.));
          q.x-=h*(.16+.17*sin(12.*h-time*4.));
          q.z+=.066*sin(time*3.3+11.*h)*h;
          q.x+=.085*(detail-.5)+.041*sin(14.*h-time*5.)*billow;
          float width=.133-.245*h+.29*(billow-.5)+.11*(detail-.5);
          float tongues=.055-.19*h+.16*(detail-.5)-length(vec2(abs(q.x)-.104,q.z));
          float fuel=smoothstep(-.022,.052,max(width-length(q.xz),tongues));
          fire+=fuel*stepSize*5.6*smoothstep(-.046,.014,h)*(1.-smoothstep(.33,.577,h));
        }
        vec3 color=mix(vec3(1.,.062,.004),vec3(1.,.43,.018),smoothstep(.04,.51,fire));
        color=mix(color,vec3(1.,.975,.66),smoothstep(.42,1.11,fire));
        gl_FragColor=vec4(color,smoothstep(.006,.29,fire));
        #include <colorspace_fragment>
      }`,
  })
}

function bowl(base: T.Group, m: ReturnType<typeof passMaterials>, iron: T.Material, ember: T.Material) {
  // Keep the bowl's mounting flush with the underside of the board.
  for (const [y, r, h] of [
    [-0.41, 0.31, 0.104],
    [-0.207, 0.371, 0.123],
  ]) {
    cyl(base, m.coping, r, r * 0.95, h, 0, y, 0, 8)
    cyl(base, bronze, r * 0.96, r * 0.97, 0.022, 0, y + h * 0.55, 0, 8)
  }
  cyl(base, m.stone, 0.35, 0.273, 0.31, 0, -0.237, 0, 8)
  cyl(base, m.stone, 0.414, 0.368, 0.174, 0, -0.047, 0, 8)
  cyl(base, m.coping, 0.391, 0.414, 0.042, 0, 0.061, 0, 8)
  cyl(base, iron, 0.243, 0.29, 0.047, 0, 0.103, 0, 12)
  cyl(base, bronze, 0.155, 0.196, 0.069, 0, 0.152, 0, 12)
  cyl(base, iron, 0.246, 0.122, 0.124, 0, 0.217, 0, 24)
  cyl(base, bronze, 0.283, 0.219, 0.063, 0, 0.285, 0, 24)
  cyl(base, iron, 0.282, 0.282, 0.069, 0, 0.337, 0, 24)
  for (const [y, r, w] of [
    [0.173, 0.155, 0.014],
    [0.281, 0.278, 0.014],
    [0.371, 0.292, 0.018],
    [0.394, 0.282, 0.009],
  ]) {
    mesh(base, new T.TorusGeometry(r, w, 7, 32), y > 0.3 ? m.silver : bronze, 0, y, 0).rotation.x = pi / 2
  }
  for (let i = 0; i < 12; i++) {
    const rib = group(base)
    rib.rotation.y = ((i + 0.5) * pi) / 6
    box(rib, bronze, 0.026, 0.184, 0.031, 0, 0.287, 0.247, 0.004).rotation.x = 0.55
    box(rib, iron, 0.04, 0.108, 0.032, 0, 0.342, 0.285, 0.006)
    gem(rib, gold, 0.018, 0, 0.341, 0.303)
    for (const d of [-1, 1]) {
      box(rib, ember, 0.011, 0.034, 0.008, d * 0.044, 0.331, 0.279).rotation.z = -d * 0.38
      gem(rib, bronze, 0.014, d * 0.022, 0.29, 0.279)
    }
    if (i % 3 === 0) {
      box(rib, iron, 0.058, 0.216, 0.053, 0, 0.192, 0.225, 0.009).rotation.x = -0.37
      box(rib, bronze, 0.095, 0.039, 0.096, 0, 0.111, 0.258, 0.007)
      gem(rib, m.silver, 0.029, 0, 0.398, 0.29).scale.y = 2.26
    }
    const fleck = mesh(rib, new T.IcosahedronGeometry(0.07, 1), m.snowcap, 0, 0.066, 0.347)
    fleck.scale.set(1.92, 0.37 + 0.27 * Math.cos(i * 11), 0.86)
  }
}

// Raised metalwork keeps the two outward-facing enamel badges crisp at close range.
function fittings(base: T.Group, m: ReturnType<typeof passMaterials>) {
  // Back the open ribs with a continuous enamel lining below the coals.
  const profile = [[0.11, 0.145], [0.146, 0.17], [0.204, 0.213], [0.242, 0.268], [0.257, 0.331]]
  const cup = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 40)
  mesh(base, cup, m.cobalt)
  for (const angle of [0, pi / 2]) {
    const side = group(base)
    side.rotation.y = angle
    box(side, bronze, 0.211, 0.477, 0.066, 0, -0.213, 0.396, 0.012)
    box(side, m.gilt, 0.201, 0.464, 0.018, 0, -0.213, 0.425, 0.006)
    box(side, m.cobalt, 0.176, 0.438, 0.012, 0, -0.213, 0.435, 0.004)
    gem(side, bronze, 0.081, 0, -0.218, 0.441).scale.set(0.85, 1.22, 0.29)
    gem(side, m.gilt, 0.076, 0, -0.213, 0.448).scale.set(0.85, 1.22, 0.58)
    for (const d of [-1, 1]) gem(side, m.gilt, 0.013, 0, -0.213 + d * 0.185, 0.441)
  }
  mesh(base, new T.TorusGeometry(0.312, 0.011, 6, 40), gold, 0, 0.365, 0).rotation.x = pi / 2
}

function fuel(base: T.Group, coal: T.Material, ember: T.Material) {
  cyl(base, ember, 0.225, 0.225, 0.009, 0, 0.377, 0, 24)
  for (let i = 0; i < 12; i++) {
    const rib = group(base)
    rib.rotation.y = ((i + 0.5) * pi) / 6
    const stone = mesh(rib, new T.DodecahedronGeometry(0.052, 1), coal, 0, 0.384, 0.193)
    stone.scale.set(0.7 + Math.sin(i * 4) * 0.23, 0.63, 1.28)
    stone.rotation.x = i * 2.33
    if (i % 2 === 0) gem(rib, ember, 0.034, 0.048, 0.396, 0.195).scale.set(0.43, 0.73, 1.1)
  }
  for (let i = 0; i < 6; i++) {
    const log = group(base)
    log.rotation.y = i * 1.82
    cyl(log, coal, 0.023, 0.032, 0.337, 0, 0.395, 0.046, 7).rotation.z = 1.27
    box(log, ember, 0.179, 0.006, 0.011, 0.018, 0.421, 0.04).rotation.z = -0.3
  }
}

function sparks(parent: T.Group, clock: T.IUniform<number>) {
  const seeds = new Float32Array(4 * 30 * 3)
  for (let i = 0; i < seeds.length; i += 3) {
    seeds[i] = Math.floor(i / 90)
    seeds[i + 1] = i / 3
    seeds[i + 2] = (i * 0.61803) % 1
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(seeds, 3))
  const ash = new T.Points(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { clock, offset: { value: offset }, disc: { value: radial } },
      vertexShader: `
      uniform float clock,offset;
      varying float fade;
      void main(){
        float i=position.y;
        float u=fract(clock*(.47+.34*position.z)+i*.42915);
        float a=position.x*1.5707963+.78539816;
        vec3 origin=vec3(cos(a)*offset*1.41421356,.41,sin(a)*offset*1.41421356);
        float phase=i*33.6+u*1.67;
        vec3 at=origin+vec3(.167*cos(phase)+u*u*.184,u*(.36+.51*position.z),.168*sin(phase));
        fade=(1.-u)*(.64+.36*sin(clock*16.+i));
        gl_Position=projectionMatrix*viewMatrix*vec4(at,1.);
        gl_PointSize=clamp(46./gl_Position.w,1.4,15.);
      }`,
      fragmentShader: `
      uniform sampler2D disc;
      varying float fade;
      void main(){
        gl_FragColor=vec4(1.,.53,.092,texture2D(disc,gl_PointCoord).a*fade);
      }`,
    }),
  )
  ash.frustumCulled = false
  parent.add(ash)
}

export function braziers(scene: T.Scene, frame: T.Group, m: ReturnType<typeof passMaterials>, hasBeacon: boolean) {
  const clock = { value: 0 }
  const iron = mat(0x69625f, 0.44, 0.51, { bumpMap: m.stone.map, bumpScale: 0.003 })
  const coal = mat(0x291b16, 0.13, 0.83, { emissive: 0x490700 })
  for (const material of [iron, coal]) {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        'varying vec3 surface;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        surface=position;
      `,
        )
      shader.fragmentShader =
        'varying vec3 surface;\n' +
        noise +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
        float flake=grain(surface*168.);
        float soot=grain(surface*38.);
        float corrosion=smoothstep(.46,.7,soot*.62+flake*.38);
        outgoingLight*=.51+.47*soot+.63*flake;
        outgoingLight+=vec3(.1,.04,.011)*corrosion;
        outgoingLight+=vec3(1.,.15,.012)*smoothstep(.58,.84,.6*soot+.4*flake)*smoothstep(.344,.39,surface.y);
        #include <opaque_fragment>
      `,
        )
    }
  }
  const ember = new T.MeshBasicMaterial({ color: 0xff6611 })
  const flames = firelight(clock)
  const fires = group(scene)
  fires.name = 'White Pass braziers'
  const glows: T.Sprite[] = []
  const lights: T.PointLight[] = []
  for (let i = 0; i < 4; i++) {
    const corner = group(frame)
    corner.rotation.y = (i * pi) / 2
    const base = group(corner, offset, 0, offset)
    if (hasBeacon) fittings(base, m)
    else bowl(base, m, iron, ember)
    fuel(base, coal, ember)
    const pos = new T.Vector3(offset, 0, offset).applyAxisAngle(new T.Vector3(0, 1, 0), (i * pi) / 2)
    const flame = mesh(fires, new T.SphereGeometry(0.39, 20, 12), flames, pos.x, 0.656, pos.z)
    flame.castShadow = flame.receiveShadow = false
    glows.push(halo(fires, 0xff7010, 1.12, pos.x, 0.521, pos.z))
    const light = new T.PointLight(0xff7220, 0.29, 1.18, 1.7)
    light.position.set(pos.x, 0.57, pos.z)
    lights.push(light)
    fires.add(light)
  }
  sparks(fires, clock)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  return (time: number) => {
    clock.value = reduced.matches ? 0 : time
    for (const [i, glow] of glows.entries()) {
      const t = clock.value + i * 15
      glow.material.opacity = 0.61 + 0.088 * Math.sin(8 * t) + 0.049 * Math.cos(18 * t)
      lights[i].intensity = 0.55 * glow.material.opacity
    }
  }
}
