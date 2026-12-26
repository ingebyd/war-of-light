import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { foundryMetal } from './forge.ts'

// The rotor spins around the optical normal. The glass itself stays registered
// to the board. A hit advances the escapement an extra tooth.
function drive(model: T.Group) {
  const wheel = model.getObjectByName('ToothedRim')
  const left = model.getObjectByName(wheel ? 'PinionLeft' : 'WormLeft')
  const right = model.getObjectByName(wheel ? 'PinionRight' : 'WormRight')
  if (!left || !right) return
  let angle = 0
  const pitch = (2 * Math.PI) / (wheel ? 32 : 12)
  const advance = (age: number) => T.MathUtils.smootherstep(age, 0, 0.65)
  const phases = [left, right].map((gear) =>
    wheel ? 5 * Math.atan2(-gear.position.x, gear.position.y - wheel.position.y) + Math.PI / 8 : 0,
  )
  return (dt: number, age: number) => {
    angle += dt * (wheel ? 0.067 : 0.22) + pitch * (advance(age) - advance(age - dt))
    if (wheel) wheel.rotation.z = angle
    left.rotation.z = phases[0] + angle * (wheel ? -4 : 1)
    right.rotation.z = phases[1] + angle * (wheel ? -4 : -1)
  }
}

// Each instance keeps its own last reflection time. The meshes and shader
// programs are shared, including the two strips on the same Halo rim.
export function mirrorLights(reduced = window.matchMedia('(prefers-reduced-motion: reduce)')) {
  const clock = { value: 0 }
  const active = new Map<T.Group, { value: number }>()
  const drives: Array<(dt: number) => void> = []
  function attach(model: T.Group, spillLight = true) {
    const lastHit = { value: -10 }
    if (model.userData.boarMoon || model.userData.stagCrown) {
      const pane = model.getObjectByName('Reflector') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>
      const glass = pane.material
      pane.material = glass.clone()
      pane.material.uniforms.grove.value = glass.uniforms.grove.value
      pane.material.uniforms.clock = clock
      pane.material.uniforms.lastHit = lastHit
      active.set(model, lastHit)
      return
    }
    if (model.userData.portal) {
      const pane = model.getObjectByName('Gateway') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>
      const gem = model.getObjectByName('Jewel') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
      const material = pane.material.clone()
      material.uniforms.city.value = pane.material.uniforms.city.value
      material.uniforms.clock = clock
      material.uniforms.lastHit = lastHit
      pane.material = material
      gem.material = gem.material.clone()
      const spill = new T.PointLight(0xb659ff, 0.034, 0.39)
      spill.position.set(0, 0, 0.093)
      // Keep local lights for close-ups only. A full army has many portals.
      if (spillLight) pane.add(spill)
      const left = model.getObjectByName('LeftWing')
      const right = model.getObjectByName('RightWing')
      const back = left && spill.clone()
      if (back) {
        back.position.z *= -1
        if (spillLight) pane.add(back)
      }
      active.set(model, lastHit)
      drives.push(() => {
        const flash = 1 - T.MathUtils.smoothstep(clock.value - lastHit.value, 0.05, 0.74)
        spill.intensity = 0.034 + 0.009 * Math.sin(3 * clock.value) + flash * 0.2
        gem.material.emissiveIntensity = 0.63 + flash * 3
        if (left && right && back) {
          back.intensity = spill.intensity
          const flex = 0.024 * Math.sin(clock.value * 2) + flash * 0.062
          left.rotation.y = flex
          right.rotation.y = -flex
        }
      })
      return
    }
    const ratchet = model.getObjectByName('RatchetHousingLights')
    const ring = ratchet ?? model.getObjectByName('HaloHousingLights')
    const strip = ring ?? model.getObjectByName('HousingLights') ?? model.getObjectByName('FrameLights')
    if (!(strip instanceof T.Mesh)) return
    const standard = strip.name === 'FrameLights'
    const orc = !!ratchet || !!model.getObjectByName('Fang')
    const amber = model.getObjectByName('Amber')
    const sylvan = amber instanceof T.Mesh
    const dualLeaf = !!model.getObjectByName('TwinLeaf')
    const turn = drive(model)
    if (turn) {
      turn(0, 10)
      drives.push((dt) => {
        if (model.visible) turn(dt, clock.value - lastHit.value)
      })
    }
    active.set(model, lastHit)
    strip.material = new T.ShaderMaterial({
      side: strip.material.side,
      uniforms: {
        clock,
        lastHit,
        tint: { value: strip.material.color.clone() },
        phase: { value: active.size * 2.4 },
        warm: { value: orc ? 1 : 0 },
      },
      vertexShader: `
        varying vec2 pos;
        void main() {
          pos = ${standard ? 'vec2((position.z-position.x)*0.7071, position.y)' : 'position.xy * 0.001'};
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 pos;
        uniform float clock, lastHit, phase, warm;
        uniform vec3 tint;
        void main() {
          float path = ${sylvan ? '2. * atan(pos.y - 0.34, pos.x)' : ratchet ? '2. * atan(pos.y - 0.435, pos.x)' : ring ? '2. * atan(pos.y - 0.4, pos.x)' : orc ? '2. * atan(pos.y - 0.344, pos.x)' : 'pos.x * 9.'};
          float wave = 0.5 + 0.5 * cos(path - clock * 3.8 + phase);
          float sweep = pow(wave, 6.);
          vec3 idle = mix(tint * (0.41 + 0.52 * wave), mix(vec3(0.86, 1., 1.),vec3(1.,.79,.21),warm), sweep);
          float age = clock - lastHit;
          vec3 flare = mix(vec3(0.89, 1., 1.), mix(vec3(1., 0.39, 0.025),vec3(.035,.86,1.),warm), smoothstep(0., 0.13, age));
          ${sylvan ? 'flare = mix(vec3(1., 1., .72), vec3(.42, 1., .025), smoothstep(0., .18, age));' : ''}
          ${dualLeaf ? 'flare = mix(vec3(1.,1.,.87),vec3(1.,.62,.04),smoothstep(0.,.18,age));' : ''}
          gl_FragColor = vec4(mix(flare, idle, smoothstep(0.42, 0.92, age)), 1.);
          #include <colorspace_fragment>
        }`,
    })
    if (sylvan) {
      const material = amber.material.clone()
      amber.material = material
      const sap = { value: 0.2 }
      material.emissiveIntensity = 0.11 + sap.value * 0.82
      let yaw: number | undefined
      let turnGlow = 0
      drives.push((dt) => {
        if (!model.visible) {
          yaw = undefined
          return
        }
        const spin = yaw === undefined ? 0 : Math.abs(Math.sin(model.rotation.y - yaw))
        yaw = model.rotation.y
        turnGlow = Math.max(turnGlow * Math.exp(-dt * 5), Math.min(1, spin / Math.max(dt * 3, 0.001)))
        const hit = 1 - T.MathUtils.smoothstep(clock.value - lastHit.value, 0.08, 0.85)
        sap.value = 0.2 + 0.78 * turnGlow + 1.6 * hit
        material.emissiveIntensity = 0.11 + sap.value * 0.82
      })
      return sap
    }
  }
  return {
    attach,
    update(dt: number) {
      if (reduced.matches) {
        for (const hit of active.values()) hit.value = -10
      } else {
        clock.value += dt
        for (const turn of drives) turn(dt)
      }
    },
    reflect(point: T.Vector3) {
      // A move or swap has finished visually while byCell still holds the prior turn.
      for (const [model, hit] of active) {
        if (model.visible && Math.hypot(model.position.x - point.x, model.position.z - point.z) < 0.01) {
          if (!reduced.matches) hit.value = clock.value
          return model
        }
      }
    },
  }
}

// Reflect the view into the shared panorama without a second scene render.
function silverGlass(pass: T.Texture, side: T.Side, sylvan: boolean) {
  return new T.ShaderMaterial({
    side,
    uniforms: { mountains: { value: pass }, silvering: { value: new T.Color(1, 1, 1) } },
    defines: sylvan ? { SYLVAN: 1 } : {},
    vertexShader: `
      varying vec2 pane;
      varying vec3 ray;
      varying float angle;
      void main() {
        vec3 point = (modelMatrix * vec4(position, 1.)).xyz;
        vec3 view = normalize(point - cameraPosition);
        ray = reflect(view, normalize(mat3(modelMatrix) * normal));
        angle = dot(view, normalize(modelMatrix[0].xyz));
        pane = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D mountains;
      uniform vec3 silvering;
      varying vec2 pane;
      varying vec3 ray;
      varying float angle;
      void main() {
        vec2 uv = vec2(0.5 + 0.27 * ray.x, 0.74 + 0.21 * ray.y)
          + (pane - 0.5) * vec2(0.42, 0.24);
        vec3 sky = texture2D(mountains, uv).rgb;
        vec3 silver = mix(vec3(0.13, 0.31, 0.56), vec3(0.49, 0.76, 0.98), pane.y);
        vec3 color = mix(silver, sky * vec3(0.73, 1., 1.15), 0.32);
        float horizontal = pane.x + 0.6 * angle;
        float x = (gl_FrontFacing ? horizontal : 1. - horizontal) - 0.38 * pane.y;
        float shine = exp(-90. * pow(abs(x - 0.22), 2.))
          + 0.52 * exp(-65. * pow(abs(x - 0.93), 2.));
        #ifdef SYLVAN
          color = mix(vec3(.21,.31,.46) + .12 * pane.y, sky * vec3(.77,.87,.98), .51);
          color *= silvering;
          float offset = (gl_FrontFacing ? pane.x : 1.-pane.x) - .85*pane.y - .07 + .45*angle;
          shine = .69*exp(-280.*offset*offset) + .49*exp(-47.*offset*offset);
        #endif
        gl_FragColor = vec4(mix(color, vec3(0.95, 1., 1.), 0.87 * shine), 1.);
        #include <colorspace_fragment>
      }`,
  })
}

export async function reflector(
  name: 'twin-leaf' | 'moon-dew' | 'axis' | 'halo' | 'fang' | 'ratchet',
  pass: T.Texture,
) {
  const { scene } = await new GLTFLoader().loadAsync(`/art/${name}.glb`)
  const pane = scene.getObjectByName('Reflector')
  if (!(pane instanceof T.Mesh)) throw new Error(`Missing ${name} reflector`)
  // Preserve the GLB's sidedness when replacing the stock glass.
  const glass = silverGlass(pass, pane.material.side, name === 'moon-dew' || name === 'twin-leaf')
  pane.material.dispose()
  pane.material = glass
  scene.traverse((part) => {
    if (!(part instanceof T.Mesh) || part === pane) return
    if (part.material instanceof T.MeshStandardMaterial &&
      (part.material.name === 'ScrapPaint' || part.geometry.hasAttribute('_wear')))
      foundryMetal(part.material)
    part.castShadow = part.receiveShadow = true
  })
  return scene
}
