import * as T from 'three'
import { seasonalSkin } from './groveMotion'
import { noise } from './crucible'

// Sample the intact footprint before the fragments start moving. The effect
// group carries the piece's translation but not its rotation.
function footprint(parts: T.Group) {
  const rim = Array.from({ length: 24 }, () => new T.Vector3())
  const p = new T.Vector3()
  parts.updateMatrixWorld(true)
  parts.traverse((part) => {
    if (!(part instanceof T.Mesh)) return
    const position = part.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).sub(parts.position)
      if (p.y > .04) continue
      p.y = 0
      const sector = Math.floor((Math.atan2(p.z, p.x) / (2 * Math.PI) + .5) * rim.length) % rim.length
      if (p.lengthSq() > rim[sector].lengthSq()) rim[sector].copy(p)
    }
  })
  return rim.filter(p => p.lengthSq() > .0025)
}

// The beam determines which roots ignite first. Only the tips of the flames rise.
export function groveFire(
  fx: T.Group,
  parts: T.Group,
  at: T.Vector3,
  citadel: boolean,
  random: () => number,
) {
  const skin = seasonalSkin(parts)
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { time },
    vertexShader: `
      varying vec2 vUv;
      varying float seed;
      uniform float time;
      void main(){
        vUv=uv;
        seed=float(gl_InstanceID)*13.77;
        float phase=seed+time*9.;
        vec3 foot=instanceMatrix[3].xyz;
        float y=uv.y*instanceMatrix[1].y*(1.+.15*sin(phase));
        vec3 point=vec3(foot.x,foot.y+y,foot.z);
        point.xz*=1.-.33*smoothstep(.0,.64,y);
        vec4 anchor=modelViewMatrix*vec4(point,1.);
        float sway=.18*sin(phase+uv.y*5.)+.11*cos(phase*1.81+uv.y*7.);
        anchor.x+=(position.x+uv.y*(sway+.11))*instanceMatrix[0].x;
        gl_Position=projectionMatrix*anchor;
      }`,
    fragmentShader: noise + `
      varying vec2 vUv;
      varying float seed;
      uniform float time;
      void main(){
        float h=vUv.y;
        float w=vUv.x*2.-1.;
        float curl=sin(h*12.-time*14.+seed+w*4.)*.1+sin(h*27.-time*19.-w*8.)*.05;
        float billow=grain(vec3(w*2.,h*6.-time*5.,seed+time))-.5;
        float flame=1.-h-abs(w+curl)*1.15+curl+billow*.48;
        float opacity=smoothstep(.0,.31,flame)*smoothstep(0.,.025+.022*billow,h);
        vec3 heat=mix(vec3(1.,.058,.005),vec3(1.,.55,.025),smoothstep(.1,.6,flame));
        heat+=vec3(.0,.38,.41)*smoothstep(.58,.97,flame);
        gl_FragColor=vec4(heat,opacity*.81);
      }`,
  })
  const flames = new T.InstancedMesh(new T.PlaneGeometry(1, 1, 1, 10), material, 36)
  flames.name = 'GroveFire'
  flames.frustumCulled = false
  fx.add(flames)
  const pose = new T.Object3D()
  const smooth = T.MathUtils.smoothstep
  const rim = footprint(parts)
  const contact = at.clone().setY(0)
  const roots = Array.from({ length: flames.count }, (_, i) => {
    const a = i * 2.4
    const outer = i < rim.length
    const base = outer ? rim[i] : new T.Vector3(Math.cos(a) * .26, 0, Math.sin(a) * .26)
    const spread = random()
    base.multiplyScalar(outer ? .81 + spread * .14 : Math.sqrt(spread))
    base.y = .002
    const delay = base.distanceTo(contact) * (citadel ? .32 : .16) + (outer ? .16 * spread : .17)
    return { base, delay, height: (citadel ? .53 : .29) + random() * .43 }
  })
  const blast = citadel ? 1.27 : 0
  return {
    update(t: number) {
      const age = t - blast
      time.value = t
      skin.edge.set(1.45 - 1.57 * smooth(age, 0.08, 1.27), smooth(t, 0, 0.26), smooth(age, -0.17, 0.63))
      for (const [i, { base, delay, height }] of roots.entries()) {
        const rise = smooth(t, delay, delay + (citadel ? .72 : .32))
        const fade = 1 - smooth(age, 0.53 + delay, 1.53)
        pose.position.copy(base)
        const size = rise * fade * (0.85 + 0.15 * Math.sin(t * 14 + i * 7))
        pose.scale.set(.215 * Math.sqrt(size), height * size, 1)
        pose.updateMatrix()
        flames.setMatrixAt(i, pose.matrix)
      }
      flames.instanceMatrix.needsUpdate = true
    },
    dispose: skin.dispose,
  }
}
