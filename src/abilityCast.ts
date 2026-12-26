import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { ArmyRace } from './armyRaces.ts'
import { castFragment } from './castMist.ts'
import { nucleus } from './orbit.ts'

export const castStyles = {
  undead: { model: 'veil-crown', tint: 0xb765ff, extent: 1.76 },
  orc: { model: 'orc-hook', tint: 0xff7725, extent: .88 },
  elf: { model: 'grove-bud', tint: 0xffcf55, extent: .76 },
  beast: { model: 'hollow-wolf', tint: 0xff3143, extent: 1.06 },
  human: { model: 'orbit', tint: 0x379aff, extent: .89 },
} satisfies Record<ArmyRace, { model: string; tint: number; extent: number }>

const smooth = T.MathUtils.smootherstep
export const castDuration = 1.6

// Let the board action begin under the last wisps of the fading emblem.
export function castClock(onCast?: () => void) {
  let elapsed = castDuration
  let frozen = false
  return {
    start(delay = 0) {
      frozen = false
      elapsed = -delay
    },
    freeze(t: number) {
      frozen = true
      elapsed = castDuration * T.MathUtils.clamp(t, 0, 1)
    },
    update(dt: number, reduced: boolean) {
      if (!frozen) {
        const before = elapsed
        elapsed = reduced ? castDuration : Math.min(castDuration, elapsed + dt)
        if (before <= 0 && elapsed > 0 && !reduced) onCast?.()
      }
      return elapsed >= castDuration * .8
    },
    get phase() { return elapsed / castDuration },
  }
}

export function castPose(t: number) {
  const enter = smooth(t, 0, .4)
  const leave = smooth(t, .55, 1)
  return {
    enter, leave,
    light: smooth(t, .18, .45) * (1 - smooth(t, .48, .85)),
    alpha: smooth(t, 0, .25) * (1 - smooth(t, .66, 1)),
  }
}

// Borrow only the rolling assembly of the deployed citadel. Its chassis stays on the board.
function calibration(source: T.Group) {
  const model = source.clone()
  model.getObjectByName('Chassis')!.removeFromParent()
  const plasma = nucleus()
  const equator = model.getObjectByName('Equator')!
  const meridian = model.getObjectByName('Meridian')!
  const azure = model.getObjectByName('Azure')!
  const cage = model.getObjectByName('Astrolabe')!
  model.traverse(part => {
    if (!(part instanceof T.Mesh)) return
    if (part.name === 'Nucleus') part.material = plasma
    else {
      const mat = part.material.clone()
      part.material = mat
      if (mat.name === 'Alloy') mat.metalness = .43
      if (mat.name === 'Lights') mat.color.multiplyScalar(2)
    }
  })
  function turn(t: number) {
    // Two 90-degree servo movements, with stops at 560 and 880 ms.
    const first = smooth(t, .08, .35)
    const second = smooth(t, .29, .55)
    equator.rotation.x = 1.96 - Math.PI / 2 * first
    meridian.rotation.x = -.79 + Math.PI / 2 * second
    azure.rotation.y = .36 + Math.PI / 2 * (1 - second)
    cage.rotation.y = t * 3.2 - .6
    plasma.uniforms.time.value = t * 4
  }
  return { model, turn }
}

// Lit in its own scene. All motion is independent of the arena camera.
export function castModel(race: ArmyRace, source: T.Group) {
  const mechanism = race === 'human' ? calibration(source) : undefined
  const model = mechanism?.model ?? source
  const pivot = new T.Group()
  pivot.add(model)
  const bounds = new T.Box3().setFromObject(model)
  bounds.getCenter(model.position).negate()
  const span = Math.max(...bounds.getSize(new T.Vector3()).toArray())
  if (race === 'orc') {
    const link = model.getObjectByName('ChainLink')!
    for (let n = 1; n <= 5; n++) {
      const next = link.clone()
      next.position.y += n * link.userData.pitch
      next.rotation.y += n * Math.PI / 2
      link.parent!.add(next)
    }
  }
  const glow = { value: 0 }
  model.traverse(part => {
    if (!(part instanceof T.Mesh) || !part.material.map) return
    const mat = part.material as T.MeshStandardMaterial
    mat.map!.anisotropy = 8
    mat.bumpMap = mat.map
    mat.bumpScale = .48
    mat.customProgramCacheKey = () => 'cast-' + race
    mat.onBeforeCompile = s => {
      s.uniforms.energy = glow
      s.vertexShader = 'varying vec3 local;\n' + s.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n local = position;')
      const mask = {
        undead: `float eye = 1.-smoothstep(.001,.014,length(vec2(abs(local.x)-.031,(local.y-.18)*1.22)));
          vec3 ember = vec3(.47,.065,1.)*smoothstep(.01,.12,c.b-c.r*.58) + vec3(.92,.31,1.8)*eye;`,
        beast: `float eye = 1.-smoothstep(.018,.053,length(vec2(abs(local.x)-.115,local.y-.305)));
          vec3 ember = vec3(2.,.14,.02)*eye*smoothstep(.004,.06,c.r-1.9*c.g);`,
        elf: 'vec3 ember = vec3(1.,.49,.035)*smoothstep(.55,.87,local.y)*smoothstep(.03,.39,c.r-c.b);',
        orc: 'vec3 ember = vec3(.9,.12,.006)*smoothstep(.04,.46,c.r-1.5*c.g);',
        human: 'vec3 ember = vec3(0.);',
      }[race]
      s.fragmentShader = 'uniform float energy; varying vec3 local;\n' + s.fragmentShader.replace(
        '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
         vec3 c = diffuseColor.rgb;
         ${mask}
         totalEmissiveRadiance += ember*(.18+energy*1.7);`)
    }
  })
  function animate(t: number) {
    const { enter, leave, light } = castPose(t)
    glow.value = light
    pivot.scale.setScalar((.76 + .21 * enter + .03 * leave) / span)
    pivot.rotation.y = (enter - 1) * .41 + .25 * leave
    pivot.position.y = (enter - 1) * .12 + .065 * leave
    if (race === 'undead') {
      pivot.rotation.x = (1 - enter) * .49 - .16 * leave
    } else if (race === 'orc') {
      pivot.position.y = .65 * (1 - enter) + .67 * leave
      pivot.rotation.z = .29 * Math.sin(11 * t) * Math.exp(-2 * t)
    } else if (race === 'elf') {
      pivot.rotation.y = t * 1.55 - .7
    } else if (race === 'beast') {
      pivot.rotation.x = .22 * (1 - enter) - .21 * light
    } else if (mechanism) {
      pivot.rotation.z = -.42 + .36 * leave
      pivot.rotation.y += .28
      mechanism.turn(t)
    }
  }
  return { pivot, animate }
}

// The comparison room keeps five emblems ready but needs a single render target.
export async function abilityCast(races: readonly ArmyRace[], orbit?: T.Group, sound?: (race: ArmyRace) => void) {
  const target = new T.WebGLRenderTarget(1024, 1024, { samples: 2 })
  const effects = new Map(await Promise.all(races.map(async race =>
    [race, await castLayer(race, target, orbit)] as const)))
  let current = races[0]
  const clock = castClock(() => sound?.(current))
  return {
    clock,
    trigger(race: ArmyRace, reduced: boolean) {
      if (!effects.has(race)) return
      current = race
      if (reduced) {
        clock.freeze(.45)
        sound?.(current)
      } else clock.start()
    },
    render(renderer: T.WebGLRenderer, t: number) {
      effects.get(current)!.render(renderer, t)
    },
    dispose() {
      target.dispose()
      effects.forEach(effect => effect.dispose())
    },
  }
}

async function castLayer(race: ArmyRace, target: T.WebGLRenderTarget, orbit?: T.Group) {
  const style = castStyles[race]
  const source = race === 'human' && orbit ? orbit :
    (await new GLTFLoader().loadAsync('/art/' + style.model + '.glb')).scene
  const { pivot, animate } = castModel(race, source)
  const stage = new T.Scene()
  const lens = new T.OrthographicCamera(-.53, .53, .53, -.53, .1, 5)
  lens.position.z = 2
  const key = new T.DirectionalLight(0xffeed7, 2.65)
  key.position.set(-2, 4, 3)
  const rim = new T.DirectionalLight(style.tint, 4)
  rim.position.set(2, 1, -1)
  stage.add(pivot, key, rim, new T.HemisphereLight(0xd5dfff, 0x86657a, 1.18))

  const size = new T.Vector2()
  const uniforms = {
    crest: { value: target.texture }, tint: { value: new T.Color(style.tint) },
    aspect: { value: 1 }, extent: { value: style.extent }, phase: { value: 0 }, strength: { value: 0 },
  }
  const layer = new T.Scene()
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: castFragment(race),
  }))
  quad.frustumCulled = false
  layer.add(quad)
  const clear = new T.Color()
  return {
    render(renderer: T.WebGLRenderer, t: number) {
      if (!(t > 0 && t < 1)) return
      const state = castPose(t)
      animate(t)
      rim.intensity = 2.6 + 4.5 * state.light
      renderer.getDrawingBufferSize(size)
      uniforms.aspect.value = size.x / size.y
      uniforms.strength.value = state.alpha
      uniforms.phase.value = t
      const prev = renderer.getRenderTarget()
      const auto = renderer.autoClear
      const alpha = renderer.getClearAlpha()
      renderer.getClearColor(clear)
      try {
        renderer.setRenderTarget(target)
        renderer.setClearColor(0, 0)
        renderer.autoClear = true
        renderer.render(stage, lens)
        renderer.setRenderTarget(prev)
        renderer.autoClear = false
        renderer.render(layer, lens)
      } finally {
        renderer.setRenderTarget(prev)
        renderer.setClearColor(clear, alpha)
        renderer.autoClear = auto
      }
    },
    dispose() {
      quad.geometry.dispose()
      quad.material.dispose()
      const resources = new Set<{ dispose(): void }>()
      pivot.traverse(child => {
        if (!(child instanceof T.Mesh)) return
        if (source !== orbit) resources.add(child.geometry)
        resources.add(child.material)
        if (child.material.map) resources.add(child.material.map)
      })
      resources.forEach(resource => resource.dispose())
    },
  }
}
