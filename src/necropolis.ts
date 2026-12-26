import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { inscriptions } from './citadel'
import { stoneSlabs } from './arenaRelief'
import { noise } from './crucible'
import { cryptSeal } from './cryptSeal'
import { box, group, half, halo, mat, mesh, pi } from './shapes'
import { finishUndead } from './undeadSurface'
import { cornerOffset, inlay, mountCorner, mountProp, type FrameParts } from './realmParts'

function cryptStone(clock: T.IUniform<number>) {
  const material = mat(0x505761, 0.07, 0.56, { vertexColors: true, map: cryptSeal() })
  material.customProgramCacheKey = () => 'veil-crypt'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.sealTime = clock
    const header = 'varying vec2 stone;\n'
    shader.vertexShader = header + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n stone = position.xz;',
    )
    shader.fragmentShader = header + 'uniform float sealTime;\n' + noise + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 carving = texture2D(map, stone / ${2 * half}.0 + .5).rgb;
      `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        // Each stone cuts a different section through the same block.
        vec2 tile = floor(stone);
        vec2 p = fract(stone) - .5;
        vec3 q = vec3(p.x + .84*p.y, p.y - .31*p.x, 0.2) + 11.*vec3(tile, tile.y-tile.x);
        float footprint = length(fwidth(stone));
        float fine = 1.-smoothstep(.003,.024,footprint);
        float grain1 = grain(q*6.);
        float grain2 = grain(q*21.);
        float dust = grain(q*93.);
        float cloud = grain(q*2.8 + .61*grain1 + .21*grain2 + .054*dust);
        float warp = .117*grain1+.045*grain2+.018*dust;
        float fault = abs(grain(q*.93+warp)-.52);
        float seam = (1.-smoothstep(.0007,.003+fwidth(fault)*.46,fault))*smoothstep(.46,.77,cloud);
        float slate = .27 + .46*cloud + .29*grain1 + .36*grain2 + .46*grain(q*49.);
        float fleck = grain(q*245.);
        float edge = .5-max(abs(p.x),abs(p.y));
        float face = smoothstep(.017,.04,edge);
        float chips = (1.-smoothstep(.025,.075,edge))*smoothstep(.46,.8,grain2+.36*(dust-.5));
        // Keep both grades of stone distinct under the shared cool skylight.
        float checker = mix(.56, 1.46, mod(tile.x+tile.y, 2.));
        diffuseColor.rgb *= checker*(slate + fine*(.26*fleck-.13)
                          + .42*(dust-.5)*(1.-smoothstep(.014,.039,footprint)));
        diffuseColor.rgb += vec3(.29,.22,.18)*(seam+.42*chips)*face;
        diffuseColor.rgb += vec3(.054,.056,.07)*smoothstep(.6,.84,cloud)*grain2;

        // Loose soil collects along the outer edge and in the corners.
        vec2 margin = vec2(${half}.0)-abs(stone);
        float border = min(margin.x, margin.y);
        float soil = 0.;
        if (border < .65) {
          float drift = grain(vec3(stone*1.74,3.2));
          float corner = 1.-smoothstep(.14,.52,max(margin.x,margin.y));
          float spread = .44*drift+.16*grain2+.13*dust+.16*corner-.18;
          soil = smoothstep(-.09,.06,spread-border)*(1.-smoothstep(.38,.61,border));
          vec3 earth = mix(vec3(.012,.008,.012),vec3(.146,.084,.044),
                           smoothstep(.29,.81,.5*dust+.3*grain2+.2*fleck));
          diffuseColor.rgb = mix(diffuseColor.rgb,earth*(.32+.68*face),.94*soil);
        }

        // The cut stops at the bevel of each slab. Worn lips catch the light
        // while only scattered stretches of the recessed line glow.
        carving *= face * (.38+.62*smoothstep(.19,.63,.55*grain2+.45*cloud));
        diffuseColor.rgb *= 1.-.68*carving.g;
        diffuseColor.rgb += vec3(.49,.34,.25)*carving.r;
        float breath = .66+.34*sin(1.13*sealTime+stone.x*.61-stone.y*.46);
        float soul = smoothstep(.46,.77,.65*cloud+.35*grain1)*breath;
        totalEmissiveRadiance += vec3(.52,.075,1.)*carving.b*(.063+1.04*soul);
        float fire = exp(-3.1*length(abs(stone)-vec2(5.21)));
        totalEmissiveRadiance += vec3(.48,.036,1.)*fire*(.56+cloud);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = .64-.13*grain1+.06*fine*(fleck-.5)-.14*seam-.23*carving.r+.28*soil;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        float relief = fine*(cloud*.00082+.00024*dust+.000085*fleck-.00048*seam)
                     - .0014*chips-.002*carving.r-.008*carving.g + soil*(.004+.003*dust);
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 u = cross(dy,normal), v = cross(normal,dx);
        float det = dot(dx,u);
        vec3 slope = (u*dFdx(relief)+v*dFdy(relief))*sign(det)/max(.0000001,abs(det));
        normal = normalize(normal - slope);
      `)
  }
  return material
}

// Ribbons of light rise from a fixed point on the cup. Project a little of
// their height toward the camera so that the embers still read from above.
function soulFire(clock: T.IUniform<number>, phase: number) {
  return new T.ShaderMaterial({
    uniforms: { clock, phase: { value: phase } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 flame;
      void main(){
        flame = uv;
        vec4 origin = modelViewMatrix*vec4(0.,0.,0.,1.);
        vec3 up = mat3(modelViewMatrix)*vec3(0.,1.,0.);
        vec3 rise = mix(up,vec3(0.,.57,0.),smoothstep(.68,.98,abs(up.z)));
        origin.xyz += vec3(position.x,0.,0.) + uv.y*rise*1.18;
        gl_Position = projectionMatrix*origin;
      }`,
    fragmentShader: noise + `
      uniform float clock, phase;
      varying vec2 flame;
      void main(){
        float t = clock*2.25+phase;
        float y = flame.y;
        float flow = grain(vec3(flame*vec2(7.,5.),t));
        float x = flame.x-.5 - .087*sin(11.*y-t)*smoothstep(.0,.35,y) - .095*(flow-.5);
        float w = .35*pow(1.-y,2.)+.016;
        float f = exp(-abs(x)/w*4.);
        float fire = 0.;
        for(int i=0;i<4;i++){
          float k=float(i);
          float wave=.21*sin(y*(9.+k)-t*1.5+k*1.84)*(.33+.56*y);
          float width=.006+.037*pow(1.-y,3.);
          fire+=exp(-abs(x-wave)/width)*(.68+.28*sin(18.*y-t+k));
        }
        float fade = (1.-smoothstep(.53+.19*flow,1.,y))*smoothstep(.0,.078,y)
                   * (1.-smoothstep(.36,.49,abs(flame.x-.5)));
        vec3 col = vec3(.39,.017,.97)*(fire*1.19+1.3*f)+vec3(1.,.71,1.)*pow(f,2.)*1.92;
        gl_FragColor=vec4(col,fade);
        #include <colorspace_fragment>
      }`,
  })
}

export async function necropolis(scene: T.Scene, { corner, crest }: FrameParts) {
  const { scene: side } = await new GLTFLoader().loadAsync('/art/veil-rim.glb')
  const board = group(scene)
  board.name = 'Necropolis Veil'
  box(board, mat(0x181622), 10.74, 0.73, 10.74, 0, -0.478, 0, 0.032)
  const clock = { value: 0 }
  mesh(board, stoneSlabs(), cryptStone(clock))
  side.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    obj.castShadow = obj.receiveShadow = true
    if (obj.material.name !== 'Amethyst') finishUndead(obj.material)
  })
  const lights: T.Sprite[] = []
  const offset = corner ? cornerOffset : half + .28
  if (corner) inlay(corner, clock, 'violet')
  if (crest) {
    inlay(crest, clock, 'violet')
    for (const name of ['Skull', 'LeftWing', 'RightWing', 'Bezel', 'Amethyst']) {
      const old = side.getObjectByName(name)
      if (old) old.visible = false
    }
  }
  for (let i = 0; i < 4; i++) {
    const mount = group(board)
    mount.rotation.y = i * pi / 2
    const rim = i === 3 ? side : side.clone()
    mount.add(rim)
    if (crest) mountProp(mount, crest, [0, -.45, half + .61], [3.07, 1.12, .43])
    const brazier = group(mount)
    brazier.name = 'Veil brazier ' + i
    if (corner) {
      rim.getObjectByName('Reliquary')!.visible = false
      rim.getObjectByName('Talons')!.visible = false
      mountCorner(brazier, corner, 'veil')
    } else brazier.add(rim.getObjectByName('Reliquary')!, rim.getObjectByName('Talons')!)
    const row = mesh(mount, new T.PlaneGeometry(2 * half, 0.23), inscriptions(i), 0, 0.037, half + 0.132)
    row.rotation.x = -pi / 2
    row.castShadow = false
    const fire = mesh(brazier, new T.PlaneGeometry(1, 1), soulFire(clock, i * 1.95), offset, 0.31, offset)
    fire.castShadow = fire.receiveShadow = false
    lights.push(halo(brazier, 0xa841ff, 1.43, offset, 0.42, offset))
    halo(brazier, 0xce77ff, 0.44, offset, 0.36, offset).material.opacity = 0.65
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  return (time: number) => {
    clock.value = reduced.matches ? 0 : time
    lights.forEach((sprite, i) => {
      sprite.material.opacity = 0.63 + 0.09 * Math.sin(clock.value * 5 + i)
    })
  }
}
