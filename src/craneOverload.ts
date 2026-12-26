import * as T from 'three'
import { radial } from './shapes'

// Ported from the approved local scene Concepts/Abilities/Crane (the overloaded two-tile lift).

const smooth=T.MathUtils.smootherstep
const pulse=(t: number,at: number,width: number)=>Math.exp(-(((t-at)/width)**2))

// Keep the original metal and its cavity shading. Only add heat to the selected parts.
function heated(mesh: T.Mesh,chain=false){
  const original=mesh.material as T.MeshStandardMaterial
  const material=original.clone()
  const intensity={value:0}, wave={value:0}
  material.customProgramCacheKey=()=>original.customProgramCacheKey()+(chain?'links':'furnace')
  material.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer)
    shader.uniforms.heat=intensity
    shader.uniforms.front=wave
    if(chain) shader.vertexShader='varying float drop;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n drop=-instanceMatrix[3].y;')
    shader.fragmentShader='uniform float heat, front;\n'+(chain?'varying float drop;\n':'')+
      shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        float heatMask = ${chain?'0.13 + .57*exp(-32.0*pow(abs(drop-front),2.0))':'0.68'};
        float h = heat * heatMask * (0.5 + 1.8*sqrt(max(diffuseColor.r,0.0)));
        totalEmissiveRadiance += ${chain?'vec3(h,0.,0.)':'vec3(1.75*h, .16*h*h, .009*h*h*h)'};
      `)
    // Keep warm reflections from turning the red pulse orange at full heat.
    if(chain) shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float glowWeight = smoothstep(0.,.65,heat);
      outgoingLight.r = mix(outgoingLight.r, .72*(1.0-exp(-1.45*outgoingLight.r)), glowWeight);
      outgoingLight.gb *= 1.0 - .95*glowWeight;
      #include <opaque_fragment>
    `)
  }
  mesh.material=material
  return (h: number,d=0)=>{intensity.value=h;wave.value=d}
}

// A plume aligned with the tilted exhaust. Its origin follows the rotating boiler.
function chimney(slew: T.Object3D,position: [number,number,number],direction: [number,number,number],seed: number){
  const base=new T.Object3D()
  base.position.set(...position)
  slew.add(base)
  const uniforms={clock:{value:seed},thrust:{value:0},tilt:{value:0}}
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        vec4 origin=modelViewMatrix*vec4(0.,0.,0.,1.);
        origin.xy+=vec2(position.x*.91,uv.y*1.09-.026);
        gl_Position=projectionMatrix*origin;
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float clock,thrust,tilt;
      float hash(vec2 xy){
        vec3 p=fract(xy.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float y=st.y;
        float x=st.x-.5-tilt*y*(1.0-.57*y);
        vec2 p=vec2(x*6.,y*4.-clock*2.9);
        float swirl=noise(p+noise(p*1.69+clock*.7));
        float n=.56*swirl+.29*noise(p*3.8)+.15*noise(p*9.);
        float w=.07+.24*y;
        float core=abs(x+(swirl-.5)*(.055+.31*y))/w;
        float smoke=(1.-smoothstep(.05,1.1,core+.95*(.51-n))) *
          smoothstep(.035,.31,y)*(1.-smoothstep(.48,1.,y))*smoothstep(.22,.55,n);
        float jet=1.-core*.78-y/(.09+.51*thrust)+(n-.5)*1.7;
        float flame=smoothstep(-.08,.24,jet)*smoothstep(.02,.42,thrust);
        vec3 soot=mix(vec3(.033,.026,.026),vec3(.15,.11,.09),n*n);
        vec3 fire=mix(vec3(.96,.15,.015),vec3(1.,.64,.04),smoothstep(.03,.54,jet));
        fire=mix(fire,vec3(1.,.97,.68),smoothstep(.52,.89,jet));
        float a=max(flame,smoke*.94)*smoothstep(.0,.13,thrust)*smoothstep(.0,.025,y);
        gl_FragColor=vec4(mix(soot,fire,flame),a);
      }`
  })
  const plume=new T.Mesh(new T.PlaneGeometry(),material)
  plume.frustumCulled=false
  plume.renderOrder=2
  base.add(plume)
  const vector=new T.Vector3(...direction)
  const axis=new T.Vector3()
  return (time: number,power: number,camera: T.Camera)=>{
    uniforms.clock.value=time+seed
    uniforms.thrust.value=power
    axis.copy(vector).transformDirection(slew.matrixWorld).transformDirection(camera.matrixWorldInverse)
    uniforms.tilt.value=axis.x
    plume.visible=power>.001
  }
}

function glow(parent: T.Object3D,size: number,color: number,x: number,y: number,z: number){
  const o=new T.Sprite(new T.SpriteMaterial({map:radial,color,blending:T.AdditiveBlending,
    transparent:true,depthWrite:false}))
  o.position.set(x,y,z)
  o.scale.setScalar(size)
  o.renderOrder=3
  parent.add(o)
  return (amount: number)=>{
    o.visible=amount>0
    o.material.opacity=amount
  }
}

export function overload(scene: T.Scene,camera: T.Camera){
  const slew=scene.getObjectByName('Slew')
  const links=scene.getObjectByName('HoistChain') as T.Mesh | undefined
  const hook=links?.parent?.children.find(child=>child.name==='ForgedHook')
  // Without the scrap lift there is nothing to overheat.
  if(!slew || !links || !hook) return undefined
  const gears=['CogL','CogR','Pinion','RearPinion','Idler']
    .map(name=>slew.getObjectByName(name) as T.Mesh | undefined).filter(m=>!!m).map(m=>heated(m))
  const chainHeat=heated(links,true)
  const coal=glow(slew,970,0xff3807,65,292,0)
  const exhaust=chimney(slew,[-531,696,-50],[-.4,1,-.17],0)
  const vent=chimney(slew,[-347,584,86],[.16,1,.56],8)
  const burn=glow(slew,700,0xff7010,-531,730,-50)
  const orange=new T.PointLight(0xff4811,0,1.5)
  scene.add(orange)
  const debris=new T.InstancedMesh(new T.DodecahedronGeometry(),
    new T.MeshStandardMaterial({color:0x6f5541,roughness:.85,flatShading:true}),33)
  debris.frustumCulled=false
  debris.castShadow=true
  scene.add(debris)
  const chip=new T.Object3D()
  return (t: number,active: boolean,to: T.Vector3,age: number)=>{
    const heat=active ? smooth(t,.13,.32)*(1-smooth(t,.66,.86)) : 0
    const boost=pulse(t,.347,.035)+pulse(t,.47,.052)+pulse(t,.645,.03)
    const power=heat*(.52+.53*boost+.06*Math.sin(147*t))
    const wave=(t*5.1+.18)%1
    const depth=Math.max(0,-hook.position.y-hook.userData.firstLink)
    const d=wave*(depth+.32)-.16
    for(const gear of gears) gear(power*1.35)
    chainHeat(heat,d)
    coal(power*1.15)
    burn(power*.94)
    slew.updateWorldMatrix(true,false)
    orange.position.set(-174,504,30).applyMatrix4(slew.matrixWorld)
    orange.intensity=power*.84
    exhaust(t*4.05,power,camera)
    vent(t*4.05,power*.71,camera)
    debris.visible=active && age>=0 && age<.7
    if(!debris.visible) return
    for(let i=0;i<debris.count;i++){
      const a=i*2.4, f=(i*13%31)/31, life=.27+.31*f
      const r=.27+age*(.48+.63*(i*7%23)/23)
      const floorTime=age-life
      const y=floorTime<0 ? -4.3*age*floorTime : Math.max(0,4.3*floorTime*(.115-floorTime))
      chip.position.set(to.x+r*Math.cos(a),.012+y,to.z+r*Math.sin(a))
      const radius=(.014+.031*(i*19%29)/29)*(1-smooth(age,life,life+.115))
      chip.scale.set(radius,.61*radius,1.24*radius)
      chip.rotation.set(i+age*12,age*21,a+age*6)
      chip.updateMatrix()
      debris.setMatrixAt(i,chip.matrix)
    }
    debris.instanceMatrix.needsUpdate=true
  }
}

// The landing of the overloaded winch: a flash and sparks fanning out over the tile.
export function landing(scene: T.Scene) {
  const flash=new T.PointLight(0xff7118,0,1.6)
  const sparks=new T.InstancedMesh(new T.SphereGeometry(1,6,4),
    new T.MeshBasicMaterial({color:0xff8524,blending:T.AdditiveBlending,transparent:true,depthWrite:false}),72)
  sparks.frustumCulled=false
  sparks.visible=false
  scene.add(flash,sparks)
  const mote=new T.Object3D()
  return (at: T.Vector3,age: number)=>{
    flash.position.copy(at)
    flash.position.y=.26
    sparks.visible=age>=0 && age<.52
    flash.intensity=sparks.visible ? 5.1*Math.exp(-age*10) : 0
    if(!sparks.visible) return
    for(let i=0;i<sparks.count;i++){
      const a=i*2.4, life=.21+.31*(i*17%43)/43, t=age/life
      const r=.32+age*(.89+1.55*(i*11%41)/41)
      mote.position.set(at.x+Math.cos(a)*r,.016+4.9*age*(life-age),at.z+Math.sin(a)*r)
      mote.scale.set(.062,.011,.009).multiplyScalar(Math.max(0,1-t))
      mote.rotation.set(0,-a,.9-1.8*t,'YXZ')
      mote.updateMatrix()
      sparks.setMatrixAt(i,mote.matrix)
    }
    sparks.instanceMatrix.needsUpdate=true
  }
}
