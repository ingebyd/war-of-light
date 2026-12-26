import * as T from 'three'
import { group } from './shapes'

// Ported from the approved local scene Concepts/Abilities/Recalibration.
// The footprint is fixed to the tile. Its graduated dial follows the servo.
export function scanner(scene: T.Object3D, at: T.Vector3) {
  const mount = group(scene)
  mount.position.copy(at)
  const dial = group(mount)
  const light = new T.PointLight(0x159cff,0,1.2)
  mount.add(light)
  const ink = (color: number) => new T.MeshBasicMaterial({
    color, transparent:true, depthWrite:false, side:T.DoubleSide, toneMapped:false
  })
  const blue = ink(0x27caff), white = ink(0xd5fbff), amber = ink(0xffac34)
  function arc(parent: T.Object3D, r: number, w: number, a: number, b: number, mat: T.Material, y = .025) {
    const band = new T.Mesh(new T.RingGeometry(r-w,r,Math.max(3,Math.ceil(24*b)),1,a,b),mat)
    band.rotation.x=-Math.PI/2
    band.position.y=y
    parent.add(band)
  }
  const q = Math.PI/2
  for(let i=0;i<4;i++) {
    const corner = group(mount)
    corner.rotation.y=q*i
    for(const s of [-1,1]){
      const bar = new T.Mesh(new T.BoxGeometry(.166,.014,.014),white)
      bar.position.set(s===1?.39:.466,.025,s===1?.466:.39)
      if(s<0) bar.rotation.y=q
      corner.add(bar)
    }
    arc(mount,.453,.011,i*q+.062,q-.124,blue)
    arc(dial,.422,.021,i*q-.12,.24,i===0 ? amber : white,.032)
    arc(dial,.422,.005,i*q+.15,q-.30,blue)
  }
  for(let i=0;i<48;i++)
    arc(dial,.48,i%3===0?.036:.016,i*q/12,.019,i%3===0 ? white : blue)
  const uniforms = { alpha:{value:0}, sweep:{value:0}, turn:{value:0}, height:{value:1} }
  const screen = new T.Mesh(new T.CylinderGeometry(.465,.465,1,96,1,true),new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 st;
      void main() {
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float alpha,sweep,turn,height;
      varying vec2 st;
      void main() {
        vec2 p = vec2((st.x+turn)*36.,st.y*height*12.);
        vec2 d = abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.001));
        float grid = 1.-smoothstep(.12,1.0,min(d.x,d.y));
        float dist = abs(st.y-sweep)*height;
        float scan = exp(-dist*28.);
        float edge = 1.-smoothstep(.002,.011,dist);
        float fade = 1.-smoothstep(.03,.41,dist);
        float braces = step(.82,fract(p.x/3.+.09));
        vec3 light = vec3(.04,.56,1.)*(grid*.45*fade+.28*scan+.04*fade);
        light += vec3(.56,.95,1.)*edge*(.68+.32*braces);
        gl_FragColor=vec4(light,alpha*(gl_FrontFacing?1.:.54));
      }`
  }))
  mount.add(screen)
  const smooth = T.MathUtils.smootherstep
  return (t: number, height: number, angle: number, lock: number) => {
    mount.position.copy(at)
    const opacity = smooth(t,0,.21)*(1-smooth(t,lock+.16,lock+.53))
    mount.visible=opacity>0
    if(!mount.visible) return 0
    const sweep = .045 + .91*smooth(t,0,lock)
    const snap = Math.exp(-Math.abs(t-lock)*17)
    dial.rotation.y=angle
    screen.scale.y=height
    screen.position.y=height/2+.025
    uniforms.height.value=height
    uniforms.sweep.value=sweep
    uniforms.turn.value=angle/(2*Math.PI)
    uniforms.alpha.value=opacity
    light.position.set(0,sweep*height+.05,.29)
    light.intensity=opacity*(.18+snap*.47)
    blue.opacity=opacity*(.83+.17*snap)
    white.opacity=amber.opacity=opacity
    dial.scale.setScalar(1+snap*.06)
    return .025+sweep*height
  }
}

// The same link follows the two moving scan rings in every layout.
export function linkScanners(scene: T.Object3D, camera: T.Camera, left: T.Vector3, right: T.Vector3) {
  const steps=96
  const geometry=new T.PlaneGeometry(1,1,steps,1)
  const {position,uv}=geometry.attributes
  const path=Array.from({length:steps+1},()=>new T.Vector3())
  const length=new Float32Array(steps+1)
  const from=left.clone(), to=right.clone()
  const axis=new T.Vector3(), back=new T.Vector3(), up=new T.Vector3(0,1,0)
  const tangent=new T.Vector3()
  function arch(heights: number[], box: T.Box3 | null) {
    const distance=left.distanceTo(right)
    const wide=distance>3
    axis.subVectors(right,left).normalize()
    back.crossVectors(up,axis)
    const inset=wide ? .29 : .42
    const offset=Math.sqrt(.465**2-inset**2)
    from.copy(left).addScaledVector(axis,inset).addScaledVector(back,offset).y=heights[0]
    to.copy(right).addScaledVector(axis,-inset).addScaledVector(back,offset).y=heights[1]
    const lift=wide ? Math.min(2.35,distance*.23) : .15
    // Keep the short arch low. Extra clearance over the shield is taken
    // only where necessary, and vanishes as the scanners rise.
    const extra=!wide && box ? Math.max(0,box.max.y+.085-(from.y+to.y)/2-lift) : 0
    const scale=wide ? 2.05 : 1
    for(let i=0;i<=steps;i++) {
      const u=i/steps
      const point=path[i].lerpVectors(from,to,u)
      point.y+=lift*4*u*(1-u)+extra*(1-(2*u-1)**6)
      point.applyMatrix4(camera.matrixWorldInverse)
      if(i) length[i]=length[i-1]+point.distanceTo(path[i-1])
    }
    // Space arrows by distance along the curve so they don't bunch at the ends.
    for(let i=0;i<=steps;i++){
      const p=path[i]
      tangent.subVectors(path[Math.min(steps,i+1)],path[Math.max(0,i-1)])
      const x=tangent.x-p.x*tangent.z/p.z, y=tangent.y-p.y*tangent.z/p.z
      const w=.12*scale/Math.hypot(x,y)
      const j=i+steps+1
      position.setXYZ(i,p.x-y*w,p.y+x*w,p.z)
      position.setXYZ(j,p.x+y*w,p.y-x*w,p.z)
      const along=(length[i]-length[steps/2])/scale
      uv.setX(i,along)
      uv.setX(j,along)
    }
    position.needsUpdate=uv.needsUpdate=true
    uniforms.span.value=length[steps]*.5/scale
  }
  const uniforms={
    span:{value:1},
    alpha:{value:0}, time:{value:0}
  }
  const ribbon = new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float alpha,time,span;
      varying vec2 st;
      float stroke(float dist,float width){
        float aa=max(.001,fwidth(dist)*.6);
        return 1.-smoothstep(width-aa,width+aa,dist);
      }
      void main(){
        // Fold the two halves about the emitter so the tips always point out.
        vec2 p=abs(vec2(st.x,(st.y-.5)*.24));
        float pitch=max(.2,span/8.);
        float travel=max(0.,time-.07)*pitch*6.8;
        float head=mod(p.x-travel+.5*pitch,pitch)-.5*pitch;
        vec2 v=vec2(-.047,.051);
        vec2 q=vec2(head,p.y);
        float chevron=length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.));
        float tip=p.x-head;
        float flow=smoothstep(.092,.145,tip)*(1.-smoothstep(span-.08,span-.01,tip));
        float front=1.-smoothstep(.0,.085,p.x-span*(time-.07)/.4);
        float diamond=abs(p.x+p.y-.043);
        vec3 ice=vec3(.52,.96,1.);
        vec3 blue=vec3(.025,.39,1.);
        vec3 line=blue*(.58*exp(-p.y*46.)+.48*stroke(p.y,.004));
        line*=smoothstep(.031,.057,p.x);
        vec3 arrows=ice*stroke(chevron,.0095)+blue*1.35*exp(-chevron*77.);
        vec3 center=ice*stroke(diamond,.006)+blue*exp(-diamond*60.);
        center+=ice*exp(-length(p)*75.);
        gl_FragColor=vec4(center+front*(line+arrows*flow),alpha);
      }`
  }))
  ribbon.frustumCulled=false
  scene.add(ribbon)
  const smooth=T.MathUtils.smootherstep
  return (time: number, heights: number[], lock: number, enabled: boolean, box: T.Box3 | null) => {
    const alpha=smooth(time,.035,.17)*(1-smooth(time,lock+.1,lock+.42))
    ribbon.visible=enabled && alpha>0
    if(!ribbon.visible) return
    arch(heights,box)
    uniforms.alpha.value=alpha
    uniforms.time.value=time
  }
}
