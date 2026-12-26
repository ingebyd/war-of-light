import * as T from 'three'
import { noise } from './crucible'

export function emberVortex(origin: T.Object3D, size = 1) {
  const uniforms = { time: { value: 0 }, heat: { value: 0 }, size: { value: size } }
  const flame = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 p;
      uniform float heat, size;
      void main() {
        p = position.xy;
        vec3 core = modelViewMatrix[3].xyz;
        vec3 flame = size * vec3((.079+.012*heat)*p, -.043*dot(p,p));
        gl_Position = projectionMatrix*vec4(core+flame,1.);
      }`,
    fragmentShader: noise + `
      varying vec2 p;
      uniform float time, heat;
      void main() {
        float r = length(p);
        float angle = atan(p.y,p.x)+6.4*sqrt(r)-time;
        vec3 flow = vec3(cos(angle),sin(angle),r*2.+time*.25);
        float n = grain(flow*3.2)+.47*grain(flow*9.)+.23*grain(flow*21.);
        float curl = pow(.5+.5*sin(5.*angle+5.*n),6.);
        float sparks = pow(.5+.5*sin(17.*angle+12.*n),9.);
        float f = (n*n*(.085+curl+.49*sparks)+.024)*(.8+heat*1.7);
        vec3 fire = vec3(1.67,.016,.002)*f+vec3(.95,.17,.025)*pow(f,3.)
          +vec3(5.,1.76,.54)*exp(-r*(14.-7.*heat));
        #ifdef WINTER_PACK
          fire=vec3(fire.b,fire.g+.42*fire.r,fire.r);
        #endif
        gl_FragColor = vec4(fire,1.-smoothstep(.62,1.,r));
        #include <colorspace_fragment>
      }`,
  })
  const swirl = new T.Mesh(new T.RingGeometry(0, 1, 64, 12), flame)
  origin.add(swirl)
  return { ...uniforms, swirl }
}
