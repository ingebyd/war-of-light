import * as T from 'three'
import { noise } from './crucible.ts'

// The first row is buried in the cornice. Each runnel has its own flutes,
// rings from freeze/thaw cycles, cloudy root and nearly clear point.
export function icicleBank(span: number, seed: number) {
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pos: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  function drip(x: number, y: number, z: number, h: number, w: number) {
    const base = pos.length / 3
    const ribs = h > 0.32 ? 10 : 7,
      steps = 6 + Math.ceil(h * 13)
    const slant = (random() - 0.5) * 0.045,
      phase = random() * 6
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const radius =
        w *
        (0.024 + 0.68 * (1 - t) ** 0.87 + 0.31 * Math.exp(-12 * t)) *
        (0.94 + 0.064 * Math.sin(i * 2 + phase) + 0.08 * random())
      for (let j = 0; j < ribs; j++) {
        const angle = (j * Math.PI * 2) / ribs + phase + 0.11 * Math.sin(3 * t + phase)
        const r = radius * (1 + 0.11 * Math.sin(3 * angle + phase) + 0.045 * random())
        pos.push(
          x + Math.cos(angle) * r + slant * t,
          y - h * t + Math.min(0.006, h * 0.025) * Math.sin(2 * angle + 4 * t) * (1 - t),
          z + Math.sin(angle) * r + 0.012 * t,
        )
        uv.push(t, phase)
        if (i) {
          const a = base + (i - 1) * ribs + j,
            b = base + (i - 1) * ribs + ((j + 1) % ribs)
          faces.push(a, b, a + ribs, b, b + ribs, a + ribs)
        }
      }
    }
  }
  for (let x = -span / 2 + 0.22; x < span / 2 - 0.23; x += 0.42 + 0.83 * random()) {
    const length = 0.23 + 0.67 * random()
    const n = 4 + Math.floor(random() * 7)
    for (let j = 0; j < n; j++) {
      const dx = j * 0.054
      if (x + dx > span / 2 - 0.08) break
      const h = length * (0.18 + 0.95 * random() ** 2)
      const w = 0.014 + 0.037 * h + 0.011 * random()
      drip(x + dx, -0.294 + random() * 0.026, 0.463 + random() * 0.028, h, w)
      if (j % 2 === 0) drip(x + dx - 0.023, -0.288, 0.492, h * 0.46, w * 0.58)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return geo
}

// Sample a cold sky and the dark masonry analytically. One opaque pass keeps
// nested drops depth-correct without a separate transmission render target.
export function glacierGlass() {
  return new T.ShaderMaterial({
    vertexShader: `
      varying vec3 P,N;
      varying vec2 frost;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        N=mat3(modelMatrix)*normal;
        frost=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:
      noise +
      `
      varying vec3 P,N;
      varying vec2 frost;
      void main(){
        vec3 eye=normalize(cameraPosition-P);
        vec3 n=normalize(N);
        float t=frost.x;
        float ripple=grain(P*vec3(63.,186.,63.));
        float flute=grain(P*vec3(175.,12.,175.));
        n=normalize(n+vec3(flute-.5,ripple-.5,flute-.5)*.21);
        vec3 ray=reflect(-eye,n);
        float edge=pow(1.-clamp(dot(n,eye),0.,1.),2.3);
        float sky=smoothstep(-.28,.29,ray.y);
        float sun=max(0.,dot(ray,normalize(vec3(-.72,.71,-.31))));
        float glint=pow(sun,48.)*2.+pow(max(0.,1.-abs(ray.y-.28)),22.)*.56;
        float bubbles=smoothstep(.74,.92,ripple*.59+grain(P*290.)*.41);
        float milky=1.-smoothstep(.03,.33,t+.16*(ripple-.5));
        vec3 tint=mix(vec3(.039,.121,.22),vec3(.42,.68,.93),.39*sky+.2*flute+.23*t);
        tint+=vec3(.44,.6,.83)*(edge+max(0.,flute-.68)*1.6);
        tint=mix(tint,vec3(.78,.89,1.),min(1.,.68*milky+.54*bubbles));
        gl_FragColor=vec4(tint+vec3(.87,.94,1.)*glint,1.);
        #include <colorspace_fragment>
      }`,
  })
}
