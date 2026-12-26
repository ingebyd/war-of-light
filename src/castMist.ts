import type { ArmyRace } from './armyRaces.ts'

// Coordinates are in screen heights. Each motif moves with its own cast.
const motifs: Record<ArmyRace, string> = {
  undead: `
    // Ghost fire rises in two rolling plumes beside the face.
    vec2 wind = vec2(abs(p.x)-.26, p.y-.55*t);
    float curl = fbm(wind*4.3 + vec2(.88*f,.23*f));
    float plume = exp(-8.*abs(abs(p.x)-.23+.28*(curl-.5)+.12*p.y));
    haze += plume*(.12+.45*curl)*smoothstep(.25,.76,f);
    vec2 eyes = (abs(vec2(p.x,0.))-vec2(.029,-p.y-.022))*vec2(1.,1.65);
    flare = .11*exp(-38.*length(eyes)) + .19*exp(-30.*length(p-vec2(0.,.073)));
  `,
  orc: `
    float blast = smoothstep(.24,.38,t)*(1.-smoothstep(.38,.74,t));
    float band = abs(p.y+.19-.11*(f-.5));
    haze += blast*.77*exp(-12.*band)*(1.-smoothstep(.08,.85,r));
    sparks += blast*3.*embers(vec2(p.x*.43,p.y*1.65),t*2.);
    flare = .27*blast*exp(-55.*abs(p.y+.19));
  `,
  human: `
    // The two axes align in succession. A pulse runs out along each bearing.
    float first = smoothstep(.08,.35,t);
    float second = smoothstep(.29,.55,t);
    vec2 d = abs(uv);
    vec2 rail = abs(d-.55*(1.-vec2(second,first)));
    vec2 pulse = max(vec2(0.),t-vec2(.55,.35));
    vec2 lock = exp(-pulse*12.)*vec2(second,first);
    vec2 streak = .72*exp(-560.*rail)+.23*exp(-58.*rail);
    vec2 runners = exp(-24.*abs(d.yx-3.5*pulse))*exp(-86.*rail);
    float arc = length(p)-.48-.1*leave;
    float dial = exp(-340.*abs(arc))*smoothstep(.25,.42,abs(p.x));
    float steps = smoothstep(.95,1.,cos(atan(p.y,p.x)*96.+6.*t));
    haze *= .34;
    haze += .14*exp(-15.*abs(arc));
    flare = dot(streak+1.8*runners,lock)+.25*dial+.32*steps*step(abs(arc),.014)
            + .64*exp(-21.*r)+.085*exp(-90.*d.y);
  `,
  elf: `
    // Twisting tendrils grow outwards, with gold sap running up their length.
    float h = uv.y+.43;
    float stem = .06+.28*sin(3.35*h)+.016*sin(20.*h+t*4.);
    float growth = smoothstep(h-.1,h+.13,t*2.3);
    float x = abs(uv.x);
    float root = abs(x-stem-.025*(f-.5));
    float shoot = abs(x-stem+.04*sin(10.*h)-.08*h);
    float vein = growth*(exp(-182.*root)+.7*exp(-280.*shoot));
    haze += .06*vein;
    flare = vein*(.5+.39*sin(17.*h-16.*t))+.32*exp(-12.*length(p-vec2(0.,.26)));
  `,
  beast: `
    float howl = smoothstep(.12,.9,t);
    float wave = r+.024*f-.79*howl;
    float rings = exp(-85.*abs(wave))+.47*exp(-95.*abs(wave+.081));
    flare = .41*rings + .28*exp(-32.*length(vec2(abs(p.x)-.104,p.y-.016)));
    haze += rings*.16;
  `,
}

export function castFragment(race: ArmyRace) {
  return `
    varying vec2 st;
    uniform sampler2D crest;
    uniform vec3 tint;
    uniform float aspect, extent, phase, strength;
    float hash(vec2 v) {
      vec3 q=fract(v.xyx*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise2d(vec2 p){
      vec2 k=floor(p),u=fract(p);
      u=u*u*(3.-2.*u);
      return mix(mix(hash(k),hash(k+vec2(1,0)),u.x),
                 mix(hash(k+vec2(0,1)),hash(k+1.),u.x),u.y);
    }
    float fbm(vec2 p) {
      float f=0., w=.52;
      for(int i=0;i<5;i++){
        f+=w*noise2d(p);
        p=mat2(1.61,1.26,-1.26,1.61)*p+13.7;
        w*=.5;
      }
      return f;
    }
    float embers(vec2 p,float t){
      vec2 q = (p-vec2(.034*t,.41*t))*vec2(17.,12.);
      vec2 cell=floor(q);
      float id = hash(cell);
      vec2 d = fract(q)-.22-.56*vec2(id,hash(cell+7.));
      float a = dot(d,d*vec2(1.,.62));
      return smoothstep(.53,.99,id)*(.5+.5*sin(34.*id+8.*t))*(exp(-670.*a)+.13*exp(-49.*a));
    }
    void main() {
      float t = phase;
      vec2 uv = (st-.5)*vec2(aspect,1.);
      vec2 p = uv/min(extent,aspect*${race === 'undead' ? '1.64' : '.98'});
      float r = length(uv);
      float leave = smoothstep(.54,1.,t);
      float beat = smoothstep(.18,.43,t)*(1.-smoothstep(.48,.9,t));
      vec2 flow = uv*3.35-vec2(.12*t,.84*t);
      float warp = fbm(flow);
      float f = fbm(flow*1.47+vec2(warp*2.8,warp*1.8-t*.33));
      float veil = exp(-2.8*r*r);
      float haze = veil*(.026+.27*smoothstep(.29,.78,f));
      float sparks = embers(uv,t)+.52*embers(uv*1.6+13.,t*.7);
      float flare = 0.;
      ${motifs[race]}
      vec4 subject = texture2D(crest,p+.5);
      float border = 1.-smoothstep(.39,.5,max(abs(p.x),abs(p.y)));
      float show = smoothstep(.0,.34,t)-leave;
      float dissolve = show*1.55 - .91*f - .34*length(p) + .22*p.y;
      float cut = smoothstep(.08,.41,dissolve)*border;
      float cover = subject.a*cut;
      float lip = smoothstep(.07,.25,dissolve)*(1.-smoothstep(.25,.39,dissolve));
      vec3 fog = tint*haze*(.54+beat*.94);
      vec3 color = vec3(.002,.002,.007)+fog;
      color = mix(color,subject.rgb,cover);
      color += tint*(.8*lip*subject.a*border + beat*flare + sparks*1.65);
      color += tint*.29*veil*smoothstep(.53,.84,f)*(.48+leave);
      color += vec3(.98,.87,.74)*sparks*.56;
      float alpha = mix(.55+.32*veil,1.,cover);
      gl_FragColor = vec4(color,alpha*strength);
      #include <colorspace_fragment>
    }
  `
}
