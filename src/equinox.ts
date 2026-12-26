import * as T from 'three'

// The cut faces reflect the arena panorama around a pulsing solar core.
export function heliodor(
  geometry: T.BufferGeometry,
  sky: T.Texture,
  charge: T.IUniform<number>,
  clock: T.IUniform<number>,
  elongated = false,
) {
  if (!geometry.hasAttribute('corner')) {
    const edges = new Uint8Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < geometry.attributes.position.count; i++) edges[3 * i + (i % 3)] = 1
    geometry.setAttribute('corner', new T.BufferAttribute(edges, 3))
  }
  return new T.ShaderMaterial({
    uniforms: { sky: { value: sky }, charge, clock },
    defines: { CROWN: elongated ? 1 : 0 },
    vertexShader: `
 attribute vec3 corner;
 varying vec3 pos,face,eye,edge;
 varying vec2 offset;
 void main(){
   vec4 mv=modelViewMatrix*vec4(position,1.);
   #if CROWN
     pos=position/vec3(49.,165.,49.);
     offset=(mv.xy-modelViewMatrix[3].xy)/.055;
   #else
     pos=position/88.;
     offset=(mv.xy-modelViewMatrix[3].xy)/.088;
   #endif
   face=normalize(normalMatrix*normal);
   eye=-mv.xyz;
   edge=corner;
   gl_Position=projectionMatrix*mv;
 }
 `,
    fragmentShader: `
 varying vec3 pos,face,eye,edge;
 varying vec2 offset;
 uniform sampler2D sky;
 uniform float charge,clock;
 float hash(vec3 p){
  p=fract(p*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
 }
 void main(){
   vec3 n=normalize(face), e=normalize(eye);
   vec3 r=reflect(-e,n);
   vec3 inside=refract(-e,n,.62);
   vec3 env=texture2D(sky,vec2(.5+.43*r.x,.5+.43*r.y)).rgb;
   float fresnel=pow(clamp(1.-dot(n,e),0.,1.),3.);
   float planes=sin(inside.y*16.+inside.z*11.+pos.x*2.)*cos(r.x*11.-pos.y*2.);
   float light=pow(max(0.,dot(r,normalize(vec3(-.41,.77,.49)))),28.);
   vec3 q=edge/max(fwidth(edge),vec3(.0001));
   float ridge=1.-smoothstep(0.,.7,min(q.x,min(q.y,q.z)));
   vec3 olive=vec3(.009,.016,.0004);
   vec3 amber=vec3(1.,.67,.026);
   vec3 lime=vec3(.53,.72,.006);
   vec3 white=vec3(1.,.98,.66);
   float time=min(charge/1.1,1.);
   float energy=time*time*(1.-smoothstep(1.1,1.88,charge));
   float caustic=pow(abs(planes),7.);
   float stria=sin(dot(inside,vec3(23.,29.,19.))+pos.z*5.+sin(pos.x*18.-pos.y*24.));
   float internal=pow(abs(stria),12.)*pow(abs(planes),2.);
   vec3 tint=olive+lime*(.008+.34*pow(.5+.5*planes,3.)+caustic*.8+internal*.95);
   tint+=env*(.032+fresnel*.73)+white*light*1.6;
   tint+=amber*(ridge*.25+fresnel*.62+internal*.55);
   vec3 mote=pos*26.;
   tint+=white*step(.966,hash(floor(mote)))*pow(max(0.,1.-length(fract(mote)-.5)*1.8),2.)*(.77+.43*sin(clock*3.+pos.z));
   float d=length(offset);
   float crossLight=exp(-94.*abs(offset.x*offset.y))+.48*exp(-84.*abs(offset.x*offset.x-offset.y*offset.y));
   tint+=amber*(.48+.07*sin(clock*2.)+energy)*exp(-8.*d*d);
   tint+=white*(crossLight*.97+2.1*exp(-72.*d*d))*(1.+energy)*max(0.,1.-d);
   tint+=env*pow(abs(r.y),10.)+lime*.07*energy;
   #if CROWN
     float vein=abs(sin(8.*pos.x+5.*pos.y+sin(pos.z*6.+clock*.57)));
     float pulse=.72+.28*sin(3.14159*clock);
     tint+=amber*pulse*(.53*exp(-5.*pos.y*pos.y)+.65*exp(-18.*vein));
     tint+=white*(.43+.5*pulse)*exp(-25.*abs(offset.x))*(1.-abs(pos.y));
   #endif
   gl_FragColor=vec4(tint,1.);
   #include <colorspace_fragment>
 }
 `,
  })
}
