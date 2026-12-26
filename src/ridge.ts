import * as T from 'three'

// Each shield owns a seed and a clock. The travelling front follows the roots
// out of the knot and fades as it reaches the ground.
export function prepareRidge(model: T.Group) {
  const veins = model.getObjectByName('SapChannels')
  const seed = model.getObjectByName('Heartseed')
  if (!(veins instanceof T.Mesh) || !(seed instanceof T.Mesh)) return
  seed.material = seed.material.clone()
  seed.material.emissiveIntensity = 0.63
  seed.material.flatShading = true
  seed.material.onBeforeCompile = (shader: T.WebGLProgramParametersWithUniforms) => {
    shader.vertexShader =
      'varying vec3 crystal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      crystal=position;
    `,
      )
    shader.fragmentShader =
      'varying vec3 crystal;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      vec3 view=normalize(vViewPosition);
      vec3 ray=refract(-view,normal,.64);
      vec3 p=crystal+.25*ray;
      float spark=abs(sin(8.*p.x+3.*p.y+ray.z)*cos(5.*p.y+ray.x*4.-p.z));
      float heart=pow(max(0.,1.-length(p.xy)),3.);
      float rim=pow(1.-max(0.,dot(normal,view)),3.);
      totalEmissiveRadiance*=.12+spark*.51+5.*heart+rim+.85*pow(spark,6.);
      totalEmissiveRadiance+=vec3(1.,.85,.32)*(heart*2.+pow(spark,16.)*.72);
    `,
      )
  }
  veins.castShadow = false
  veins.raycast = () => {}
  veins.material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    blending: T.AdditiveBlending,
    uniforms: { age: { value: -1 } },
    vertexShader: `
      varying float reach;
      varying vec3 n;
      void main(){
        reach=length((position-vec3(0.,340.,153.))*vec3(1.,1.18,.6))*.001;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float age;
      varying float reach;
      varying vec3 n;
      void main(){
        float t=age-1.13*reach;
        float pulse=smoothstep(-.1,.04,t)*(1.-smoothstep(.04,.32,t))*(1.-smoothstep(.66,.87,age));
        float sheen=pow(abs(normalize(n).y),6.);
        if (pulse<.001) discard;
        vec3 sap=mix(vec3(1.,.98,.42),vec3(.34,1.,.02),smoothstep(.0,.19,t));
        gl_FragColor=vec4(sap*(.6+sheen),pulse*.85);
        #include <colorspace_fragment>
      }`,
  })
}

export function ridgeImpact(model: T.Group) {
  const veins = model.getObjectByName('SapChannels')
  const seed = model.getObjectByName('Heartseed')
  const shell = model.getObjectByName('Heartwood')
  if (!(veins instanceof T.Mesh) || !(seed instanceof T.Mesh) || !shell) return
  const clock = veins.material.uniforms.age
  const amber = seed.material
  const idle = amber.emissiveIntensity
  const rest = shell.quaternion.clone()
  return (t: number) => {
    const peak = T.MathUtils.smoothstep(t, 0, 0.065) * (1 - T.MathUtils.smoothstep(t, 0.13, 0.59))
    clock.value = t > 0 && t < 0.89 ? t : -1
    amber.emissiveIntensity = idle + peak * 3.3
    shell.quaternion.copy(rest)
    if (peak) shell.rotateX(-0.035 * peak)
  }
}
