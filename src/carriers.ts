import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { salvage } from './crucible'
import { halo } from './shapes'

function lacquer(material: T.MeshStandardMaterial) {
  material.metalness = 0.28
  material.roughness = 0.42
  material.onBeforeCompile = (shader) => {
    const header = 'varying vec3 localPoint; varying float cavity;\n'
    shader.vertexShader =
      header +
      'attribute float _ao;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      localPoint=position;
      cavity=_ao;
    `,
      )
    shader.fragmentShader =
      header +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      float occlusion=.29+.71*smoothstep(.08,.96,cavity);
      float detail=1.-smoothstep(2.,15.,length(fwidth(localPoint)));
      vec3 grain=fract(floor(localPoint*0.56)*vec3(.1367,.1039,.1565));
      grain+=dot(grain,grain.yzx+19.19);
      float fleck=fract((grain.x+grain.y)*grain.z);
      float scuff=smoothstep(.954,1.,fleck)*detail;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.31,.32,.34),.6*scuff);
      diffuseColor.rgb*=1.+detail*(fleck-.5)*.16;
    `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
      vec3 viewDir=normalize(vViewPosition);
      vec3 reflection=transformDirectionByInverseViewMatrix(reflect(-viewDir,normal),viewMatrix);
      float fresnel=pow(1.-max(dot(viewDir,normal),0.),3.);
      float rim=exp(-abs(reflection.y+.1)*17.);
      float highlight=pow(max(dot(reflection,normalize(vec3(.56,.81,.28))),0.),54.);
      vec3 lightTint=mix(vec3(.3,.27,.26),vec3(.62,.8,1.),smoothstep(-.18,.23,reflection.y));
      outgoingLight=(outgoingLight+lightTint*(.034+.16*fresnel+.18*rim+.44*highlight))*occlusion;
      #include <opaque_fragment>
    `,
        )
  }
}

function glass(material: T.MeshStandardMaterial, pass: T.Texture) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.mountains = { value: pass }
    shader.fragmentShader =
      'uniform sampler2D mountains;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 eye=normalize(vViewPosition);
      vec3 ray=transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
      float edge=pow(1.-max(0.,dot(eye,normal)),2.);
      float band=exp(-abs(ray.y-.06)*12.);
      vec3 sky=mix(vec3(.005,.013,.026),vec3(.08,.275,.43),smoothstep(-.2,.73,ray.y));
      vec3 ridge=texture2D(mountains,vec2(.5+.42*ray.x,.46+.32*ray.y+.11*ray.z)).rgb;
      // The painted window meets the metal sill partway across several triangles.
      // Follow the blue glass in the atlas so the reflection has a smooth edge.
      float pane=smoothstep(.12,.48,(diffuseColor.b-diffuseColor.r)/max(.006,diffuseColor.b));
      vec3 canopy=outgoingLight*.28+sky*(.13+edge)+ridge*vec3(.25,.43,.55)+vec3(.48,.78,1.)*(edge*.26+band*.46);
      outgoingLight=mix(outgoingLight,canopy,pane);
      #include <opaque_fragment>
    `,
      )
  }
}

export async function freighter(pass: T.Texture) {
  const { scene } = await new GLTFLoader().loadAsync('/art/freighter.glb')
  const fans: T.Object3D[] = []
  scene.traverse((node) => {
    if (node.name.startsWith('Rotor') && !(node instanceof T.Mesh)) fans.push(node)
    if (!(node instanceof T.Mesh)) return
    node.receiveShadow = node.castShadow = true
    if (node.material instanceof T.MeshStandardMaterial) {
      if (node.material.map) node.material.map.anisotropy = 8
      if (node.name === 'Windscreen') glass(node.material, pass)
      else lacquer(node.material)
    }
  })
  // Align the exhaust with each actual duct, including the offset aft pair.
  for (const fan of fans)
    halo(fan.parent!, 0x5cdfff, 620, fan.position.x, fan.userData.exhaustY, fan.position.z)
  return {
    scene,
    spin(t: number) {
      for (const fan of fans) fan.rotation.y = t * 67 * (fan.position.x > 0 ? 1 : -1)
    },
  }
}

export async function scrapLift() {
  const loader = new GLTFLoader()
  const [{ scene }, { scene: rigging }] = await Promise.all([
    loader.loadAsync('/art/scrap-lift.glb'),
    loader.loadAsync('/art/orc-hook.glb'),
  ])
  const finish = (node: T.Object3D) => {
    if (!(node instanceof T.Mesh)) return
    node.receiveShadow = node.castShadow = true
    if (node.material instanceof T.MeshStandardMaterial) salvage(node.material)
  }
  scene.traverse(finish)
  rigging.traverse(finish)
  const find = (name: string) => scene.getObjectByName(name)!
  const jacks = [0, 1, 2].map((i) => find('Jack' + i))
  const slew = find('Slew')
  const boom = find('Derrick')
  const slide = find('Extension')
  const block = find('Block')
  const sectors = [find('CogR'), find('CogL')]
  const pinions = [find('Pinion'), find('Idler'), find('RearPinion')]
  const lower = jacks[1].position.y
  const upper = jacks[2].position.y
  const shoulder = slew.position.y
  const head = shoulder + block.position.y
  const run = block.position.x
  const smooth = T.MathUtils.smootherstep
  return {
    scene,
    rigging,
    position(t: number, site: T.Vector3, cargo: T.Vector3, y: number, gear: T.Group, chain: number) {
      const phase = Math.min(1, t / 0.19, (1 - t) / 0.18)
      const raise = smooth(phase, 0, 0.78)
      const extend = smooth(phase, 0.47, 1)
      const dx = cargo.x - site.x
      const dz = cargo.z - site.z
      const yaw = -Math.atan2(dz, dx)
      const reach = T.MathUtils.lerp(0.79, Math.hypot(dx, dz), extend)
      // The whole bent tower turns together. Only the central truss changes
      // length, keeping the boiler, both axles and the pulley rigid.
      scene.position.copy(site)
      scene.position.y -= (1 - raise) * (y + 0.44)
      scene.rotation.y = yaw
      const delta = y * 1000 - head
      jacks[1].scale.y = 1 + delta / (upper - lower)
      jacks[2].position.y = upper + delta
      slew.position.y = shoulder + delta
      const travel = reach * 1000 - boom.position.x - run
      slide.scale.x = 1 + travel / slide.userData.run
      block.position.x = run + travel
      const deploy = smooth(phase, 0.47, 0.74)
      gear.visible = deploy > 0
      gear.scale.setScalar(deploy)
      gear.position.set(
        site.x + Math.cos(yaw) * reach,
        scene.position.y + y - 0.025,
        site.z - Math.sin(yaw) * reach,
      )
      gear.rotation.y = yaw
      // The big wheels are toothed sectors. Stop before the gap hits the drive.
      const angle = 0.14 * (extend - 1) + 0.09 * (reach - 1.3) - 0.13 * chain
      for (const sector of sectors) sector.rotation.z = angle
      for (const pinion of pinions) pinion.rotation.z = -3.4 * angle
    },
  }
}
