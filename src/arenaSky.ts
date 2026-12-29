import * as T from 'three'
import type { ArenaMap } from './arenaMap'

// The paintings look down a valley. Project each onto a shallow 3D valley,
// with the horizon furthest away and the flanking cliffs closest to the eye.
// xy / z recovers the original composition at the centre of the orbit.
function depthAt(map: ArenaMap, u: number, v: number) {
  const side = T.MathUtils.smoothstep(Math.abs(u - .5), .12, .49)
  const low = T.MathUtils.smoothstep(1 - v, 0, .94)
  const weight = map === 'hollow' ? .85 : map === 'veil' ? .65 : .58
  return 1 / (.22 + .78 * (weight * side + (1 - weight) * low))
}

function valley(map: ArenaMap) {
  // Keep 5% of each side for the overlap at the join.
  const geo = new T.PlaneGeometry(.9, 1, 64, 36)
  const { position, uv } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i)
    uv.setX(i, x + .5)
    const z = depthAt(map, x + .5, y + .5)
    position.setXYZ(i, x * z, y * z, z)
  }
  return geo
}

// One valley per half turn. Both seats look into the valley at reset.
export function skyView(out: T.Vector4, eye: T.Vector3, target: T.Vector3, fit: number) {
  const x = eye.x - target.x, y = eye.y - target.y, z = eye.z - target.z
  const distance = Math.max(.001, Math.hypot(x, y, z))
  const yaw = Math.atan2(2 * x * z, z * z - x * x) / (2 * Math.PI)
  const pan = (target.x * z - target.z * x) / distance
  return out.set(
    .055 * Math.sin(yaw * 2 * Math.PI) - .014 * Math.tanh(pan / 4),
    .046 * (y / distance - .79),
    .065 * T.MathUtils.clamp(1 - distance / fit, 0, 1),
    yaw,
  )
}

const weather: Record<ArenaMap, string> = {
  foundry: `
    // Waves of heat descend through the bright molten channels. Cooler
    // smoke rises independently, leaving the iron and cliff edges sharp.
    float heat = smoothstep(.12,.65,c.r - c.b) * smoothstep(.02,.24,c.g);
    float fire = haze(p*vec2(28.,18.)-vec2(0.,time*1.4));
    float river=1.-smoothstep(.12,.25,p.y);
    vec2 flow = mix(vec2(p.x-.078*p.y,p.y),p.yx,river);
    float run = grain(flow*vec2(172.,29.)+vec2(0.,time*3.4));
    float stream = grain(flow*vec2(48.,16.)+vec2(0.,time*1.35));
    c *= 1.+heat*.32*(run+stream-1.);
    c += heat * vec3(.48,.51,.095) * max(0.,run + .72*stream + .42*fire - .92);
    // The ladle spills in an arc. Accelerate the bright bands towards the pool.
    vec2 q = (p-vec2(.273,.754))*vec2(2.,1.);
    float drop = clamp(.108-q.y,0.,.108);
    float jet = q.x + .021*exp(-drop*39.);
    float metal = exp(-jet*jet*22000.)*smoothstep(-.01,.01,q.y)*(1.-smoothstep(.10,.11,q.y));
    float pulse = grain(vec2(jet*280.,sqrt(drop)*43.-time*6.));
    c += vec3(.87,.72,.24)*metal*pulse;
    c += vec3(.88,.31,.036)*exp(-dot(q,q)*480.)*(.25+fire);
    // Follow the rising spray out of the crucible. Gravity bends each path.
    if (abs(q.x)<.15 && q.y>0. && q.y<.13) {
      float r=length(q);
      float angle=atan(q.x,q.y+3.6*r*r);
      float sparks=grain(vec2(angle*62.,r*132.-time*25.));
      c += vec3(1.,.37,.06)*smoothstep(.76,.94,sparks)*(1.-smoothstep(.028,.129,r));
    }
    float soot = haze(p*vec2(8.,5.)-vec2(time*.055,time*.155));
    c = mix(c,vec3(.085,.067,.073),.24*soot*(1.-heat));
    if (p.y>.87) {
      float smoke = plume(p-vec2(.341,.901))+plume(p-vec2(.401,.922))
        +plume(p-vec2(.648,.949))+plume(p-vec2(.684,.939));
      c = mix(c,vec3(.019,.016,.023),min(.84,smoke));
    }
    c += vec3(.16,.027,.004)*mist*low*(.38+fire);
  `,
  grove: `
    // The white cascades are the cool highlights below the tree line.
    float spray = smoothstep(.065,.38,c.b)*smoothstep(.02,.21,c.g-c.r+.10)
      * (1.-smoothstep(.76,.88,p.y));
    float foam = grain(p*vec2(230.,36.)+vec2(0.,time*5.4));
    float rush = grain(p*vec2(104.,14.)+vec2(0.,time*2.45));
    // Modulate the original hue in shadow. Only add colour to the foam crests.
    float crest = foam+.78*rush-.81;
    c *= 1.+.48*spray*min(0.,crest);
    c += vec3(.54,.81,.87)*spray*max(0.,crest);
    float shade = grain(p*vec2(18.,13.)+vec2(time*.34,time*.12));
    c *= 1.+.30*(shade-.5)*smoothstep(.01,.14,c.g-c.r);
    vec2 ray = p-vec2(.16,1.);
    float shafts = grain(vec2(16.*ray.x+6.*ray.y+time*.18,time*.095));
    c += vec3(.68,.52,.124)*shafts*shafts*exp(-5.*length(ray));
    c += vec3(.047,.107,.083)*mist*low;
  `,
  whitePass: `
    float gust = haze(p*vec2(5.,12.)-vec2(time*.24,time*.031));
    c = mix(c,vec3(.69,.83,.99),(.27*gust+.32*mist)*low);
  `,
  veil: `
    float cloud = haze(p*vec2(7.,6.)+vec2(time*.094,-time*.052));
    float glow = smoothstep(.04,.26,c.r-c.g);
    c += vec3(.39,.085,.74)*glow*(.53+.47*sin(time*2.6));
    vec2 sky = p-vec2(.5,.95);
    float flash = pow(.5+.5*sin(time*.87),18.)*grain(vec2(time*8.,3.));
    c += vec3(.28,.12,.6)*exp(-dot(sky,sky)*44.)*flash;
    c = mix(c,vec3(.19,.22,.47),(.31*cloud+.35*mist)*low);
  `,
  hollow: `
    c += vec3(.081,.152,.164)*mist*low;
    float watch=eyes(p-vec2(.068,.81),1.)+eyes(p-vec2(.91,.826),4.)+eyes(p-vec2(.153,.89),.1);
    c += vec3(1.8,.51,.05)*watch;
  `,
}

const fragment = `
  uniform sampler2D landscape;
  uniform float time;
  uniform vec4 travel;
  uniform vec2 span;
  varying vec2 p;
  varying vec3 projected;
  float hash(vec2 v) {
    vec3 h = fract(v.xyx * vec3(.1031,.1030,.0973));
    h += dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float grain(vec2 v, float period) {
    vec2 i=floor(v), f=fract(v);
    f=f*f*(3.-2.*f);
    vec2 x = i.xx+vec2(0,1);
    if (period>0.) x=mod(x,period);
    return mix(mix(hash(vec2(x.x,i.y)),hash(vec2(x.y,i.y)),f.x),
               mix(hash(vec2(x.x,i.y+1.)),hash(vec2(x.y,i.y+1.)),f.x),f.y);
  }
  float grain(vec2 v) {
    return grain(v,0.);
  }
  float haze(vec2 v) {
    float n=grain(v);
    n=.64*n+.36*grain(v*2.7+vec2(n,time*.096));
    return smoothstep(.24,.85,n);
  }
  float plume(vec2 d) {
    if (d.y<0. || d.y>.13 || abs(d.x)>.15) return 0.;
    vec2 drift = vec2(1.4,1.)*time*.085;
    float turbulence = haze((d-drift)*vec2(44.,64.));
    float across = (d.x*2.-d.y*1.62)/(.013+.64*d.y)+.92*(turbulence-.5);
    return exp(-across*across)*(.38+.82*turbulence)*(1.-smoothstep(.06,.126,d.y));
  }
  float eyes(vec2 d, float phase) {
    d.x=abs(d.x)-.0042;
    d.y-=d.x*.46;
    float r=length(d*vec2(690.,1050.));
    float gaze=smoothstep(-.4,.42,sin(time*.51+phase));
    float blink=smoothstep(-1.,-.965,cos(2.3*time+phase));
    return (exp(-r*r)+.10*exp(-r*.31))*gaze*blink;
  }
`

export function arenaSky(scene: T.Scene, sky: T.Texture, map: ArenaMap, target: T.Vector3) {
  const travel = new T.Vector4(0,0,0,0)
  const time = { value: 0 }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  const material = new T.ShaderMaterial({
    uniforms: {
      landscape: { value: sky }, travel: { value: travel }, time,
      span: { value: sky.repeat }, origin: { value: sky.offset },
    },
    depthWrite: false,
    vertexShader: `
      uniform vec2 span, origin;
      uniform vec4 travel;
      varying vec2 p;
      varying vec3 projected;
      void main() {
        p = uv;
        vec2 center = origin + .5*span;
        float tile = float(gl_InstanceID)-1.+travel.w;
        vec2 xy = (position.xy + (.5-center+vec2(.9*tile,0.))*position.z)/span;
        float depth = position.z-travel.z;
        // Keep the moon and upper skyline in frame while looking down.
        vec2 screen = xy*1.10 + travel.xy;
        screen.y -= .039*position.z + min(travel.y,0.)*smoothstep(.25,.48,xy.y/position.z);
        projected = vec3(screen,depth);
        gl_Position = vec4(2.*screen,depth,depth);
      }`,
    fragmentShader: fragment + `
      vec3 landscapeAt(vec2 p, vec2 dx, vec2 dy, float mist) {
        vec3 c=textureGrad(landscape,p,dx,dy).rgb;
        float low=1.-smoothstep(.18,.86,p.y);
        ${weather[map]}
        return c;
      }
      void main() {
        // Foreground vapour crosses twice the distance of the mountains.
        vec2 frame=projected.xy/projected.z;
        vec2 wind=vec2(frame.x*span.x/.99-2.*travel.w,frame.y-1.8*travel.y);
        wind=wind*vec2(5.,6.)-vec2(time*.145,time*.043);
        float billow=grain(wind,10.);
        float mist=smoothstep(.32,.85,.64*billow+.36*grain(2.*wind+vec2(billow,time*.08),20.));
        // Blend both the painting and its moving highlights across the join.
        vec2 dx=dFdx(p), dy=dFdy(p);
        vec3 c=landscapeAt(p,dx,dy,mist);
        float edge = step(.5,p.x);
        float d = p.x - (.05+.9*edge);
        if (abs(d)<.05) {
          float cut = ${map === 'foundry' ? '.031' : '0.'}
            +.018*(grain(vec2(p.y*13.,5.))-.5)+.005*(grain(vec2(p.y*98.,1.))-.5);
          float fade = smoothstep(cut-.006,cut+.006,d);
          vec2 other = p+vec2(.9*(1.-2.*edge),0.);
          c=mix(c,landscapeAt(other,dx,dy,mist),abs(1.-edge-fade));
        }
        gl_FragColor=vec4(max(c,vec3(0.)),1.);
        #include <colorspace_fragment>
      }`,
  })
  // The two neighbours cover the view as the centre instance rolls over.
  const backdrop = new T.InstancedMesh(valley(map), material, 3)
  backdrop.name = 'Arena backdrop'
  backdrop.frustumCulled = false
  // Draw after opaque geometry at far depth. No atmospheric effects over the board.
  backdrop.renderOrder = 1000
  backdrop.raycast = () => {}
  scene.add(backdrop)
  return (t: number, eye: T.Vector3, fit: number) => {
    time.value = reduced.matches ? 0 : t
    if (reduced.matches) travel.set(0, 0, 0, 0)
    else skyView(travel, eye, target, fit)
  }
}
