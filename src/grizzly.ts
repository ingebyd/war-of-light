import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { army } from './army'
import type { battlefield } from './battlefield'
import type { strikes } from './strike'
import type { Unit } from './match'
import { motion } from './motion'
import { world } from './shapes'
import { bearForm, crossing } from './bearForm'
import { bearPush, exchangePath, pushDistance, pushPhase, pushView } from './bearPush'
import { beastTiming } from './beastTiming'

export function pushFocus(t: number, position: T.Vector3) {
  const { x, y, zoom } = pushView(t)
  const target = position.clone()
  target.x += x - pushDistance(t)
  return { position: target, height: .352 + y, distance: 1.95 + zoom }
}

type Oak = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>

export async function loadGrizzly() {
  const { scene } = await new GLTFLoader().loadAsync('/art/grizzly.glb')
  scene.name = 'Grizzly'
  scene.userData.grizzly = true
  const wood = scene.getObjectByName('Palisade') as Oak
  wood.castShadow = wood.receiveShadow = true
  wood.material.roughness = 0.84
  wood.material.color.multiplyScalar(1.46)
  wood.material.map!.anisotropy = 8
  wood.material.bumpMap = wood.material.map
  wood.material.bumpScale = 1.65
  return scene
}

export async function loadBear() {
  const { scene } = await new GLTFLoader().loadAsync('/art/grizzly-bear.glb')
  const bear = scene.getObjectByName('Ursa') as Oak
  bear.castShadow = bear.receiveShadow = true
  bear.material.map!.anisotropy = 8
  bear.material.color.multiplyScalar(1.42)
  bear.material.roughness = .83
  bear.material.bumpMap = bear.material.map
  bear.material.bumpScale = 1.12
  return bear
}

// Use the pigment in the revised atlas, so the light follows the torn fibres
// along each cut, including the gaps between individual planks.
export function animateGrizzly(model: T.Group) {
  const wood = model.getObjectByName('Palisade') as Oak
  const age = { value: 0 }
  wood.material = wood.material.clone()
  wood.material.onBeforeCompile = (shader) => {
    shader.uniforms.hitAge = age
    shader.vertexShader = 'varying vec3 timber;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\ntimber = position;',
    )
    shader.fragmentShader = 'varying vec3 timber; uniform float hitAge;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (hitAge > 0. && timber.z < 0.) {
        float red = diffuseColor.r / (.009 + diffuseColor.g);
        float line = timber.y + .69*timber.x;
        float edge = min(abs(line-.47),min(abs(line-.36),abs(line-.25)));
        float pigment = smoothstep(1.6,3.3,red)*(1.-smoothstep(.006,.024,edge));
        float dist = length(timber.xy - vec2(0.,.34));
        float t = hitAge - .72*dist;
        float flash = smoothstep(0.,.075,t)*(1.-smoothstep(.11,.62,t));
        float heat = pigment * flash;
        totalEmissiveRadiance += vec3(.84,.135,.012)*heat;
      }`,
    )
  }
  return () => {
    age.value = model.userData.clawHit ?? 0
    // The supporting timbers give slightly, then spring back into place.
    const kick = Math.sin(18 * age.value) * Math.exp(-6 * age.value)
    wood.rotation.x = 0.062 * kick
    wood.position.y = Math.abs(kick) * 0.014
  }
}

export function grizzlyPreview(
  models: Awaited<ReturnType<typeof army>>,
  pulse: ReturnType<typeof strikes>,
  { camera, controls, renderer }: Pick<
    Awaited<ReturnType<typeof battlefield>>, 'camera' | 'controls' | 'renderer'
  >,
  overhead: () => boolean,
  bear: Oak,
  movesOnly: boolean | 'swap' = false,
  frame?: number,
  jump = false,
  role: 'shield' | 'mirror' | 'prism' = 'shield',
) {
  const moon = role === 'mirror'
  const stag = role === 'prism'
  const swapsOnly = movesOnly === 'swap'
  // Keep a free lane on both sides of the exchange, clear of the board trim.
  const row = jump || movesOnly === true ? 0 : 1
  const id = stag ? 'stag-crown' : moon ? 'boar-moon' : 'grizzly'
  const unit: Unit = { id, side: 'human', role, at: [4, row], facing: 0 }
  const mirror: Unit = { id: 'partner', side: 'human', role: stag ? 'mirror' : 'prism', at: [swapsOnly ? 5 : 4, row], facing: 0 }
  models.sync(swapsOnly ? [unit, mirror] : [unit])
  const shield = models.get(unit.id)
  const update = role === 'shield' ? animateGrizzly(shield) : undefined
  const leap = jump ? bearForm(shield, bear) : undefined
  const push = jump ? undefined : bearPush(shield, bear, stag)
  // Both poses write to the vertices. Copy the rest pose before the first
  // step, keeping the fur texture shared and both skeletons independent.
  const twin = !jump && movesOnly !== true ? bear.clone() : undefined
  if (twin) {
    twin.geometry = bear.geometry.clone()
    twin.material = bear.material.clone()
  }
  let counter: ReturnType<typeof bearPush> | undefined
  const sequence = swapsOnly ? ['swap'] : movesOnly ? ['step']
    : stag ? ['reflect', 'step', 'turn', 'reflect', 'turn', 'reflect', 'turn', 'turn', 'swap']
    : moon ? ['reflect', 'step', 'turn', 'hit', 'restore', 'swap', 'reflect', 'turn', 'turn', 'hit', 'restore']
    : ['block', 'step', 'turn', 'hit', 'restore', 'swap', 'turn', 'turn', 'hit', 'restore']
  let phase = 0
  let pause = movesOnly ? 0.8 : 3.2
  let move: ((dt: number) => boolean) | undefined

  function startMove(action: string) {
    const swap = action === 'swap'
    const turn = action === 'turn'
    if (swap && !swapsOnly) models.sync([unit, mirror])
    const dest: Unit['at'] = swap ? mirror.at : [unit.at[0] === 4 ? 5 : 4, row]
    const partner = swap ? models.get(mirror.id) : undefined
    if (partner && twin) counter ??= bearPush(partner, twin, !stag)
    const path = turn ? motion(shield, role, 'right', shield.position) : undefined
    const start = shield.position.clone()
    const end = turn ? start : world(dest)
    const shift = end.clone().sub(start)
    const pull = camera.position.clone().sub(controls.target).normalize()
    const previous = new T.Vector3()
    const offset = new T.Vector3()
    const retreat = swap
      ? Math.max(2.36, (jump ? 2.45 : 5.65) / camera.aspect)
      : Math.max(.53, .79 / camera.aspect)
    let distance = 0
    let elevation = 0
    let time = 0
    return (dt: number) => {
      time += dt
      const elapsed = Math.min(1, time / (turn ? 0.98 : swap ? beastTiming.swap : jump ? 2.12 : beastTiming.step))
      const t = frame ?? (push && !turn ? pushPhase(elapsed, swap) : elapsed)
      const exchange = partner && !jump ? exchangePath(t) : undefined
      const travel = exchange?.travel ?? (jump ? crossing(t) : pushDistance(t))
      const direction = Math.sign(shift.x)
      if (path) path.sample(t)
      else {
        shield.position.lerpVectors(start, end, travel)
        if (exchange) shield.position.z -= direction * exchange.across
        leap?.(t, direction)
        push?.(t, start, direction, exchange)
      }
      // Reveal the partner only while both cells are in frame.
      if (partner) {
        const reveal = swapsOnly ? 1 : T.MathUtils.smootherstep(t, .025, .155) - T.MathUtils.smootherstep(t, .92, 1)
        partner.position.lerpVectors(end, start, travel)
        if (exchange) {
          partner.position.z += direction * exchange.across
          counter!(t, end, -direction, exchange)
        } else {
          const lift = T.MathUtils.smootherstep(t, .18, .36) - T.MathUtils.smootherstep(t, .64, .82)
          partner.position.y = lift * 1.19
        }
        partner.scale.setScalar(reveal)
        partner.visible = reveal > 0
      }
      if (!turn && !swapsOnly && !overhead()) {
        // Include the bear behind the shield until it has followed through.
        const open = exchange
          ? T.MathUtils.smootherstep(t, 0, .18) - T.MathUtils.smootherstep(t, .8, 1)
          : T.MathUtils.smootherstep(Math.min(t, 1 - t), .08, .344)
        const view = jump ? undefined : pushView(t)
        offset.copy(shift).multiplyScalar(view?.x ?? T.MathUtils.smoothstep(t, .12, .88))
        if (exchange) {
          offset.x = shift.x * (.5 * open + T.MathUtils.smootherstep(t, .8, 1))
          offset.y = .135 * open
          camera.position.y += 1.86 * open - elevation
          elevation = 1.86 * open
        } else offset.y = partner ? partner.position.y * .47 : view?.y ?? .084 * open
        const zoom = view && !partner ? view.zoom * Math.max(1, 1 / camera.aspect) : open * retreat
        camera.position.addScaledVector(pull, zoom - distance)
        distance = zoom
        controls.target.add(offset).sub(previous)
        camera.position.add(offset).sub(previous)
        previous.copy(offset)
        controls.update()
      }
      if (t < 1) return true
      partner?.scale.setScalar(1)
      if (swapsOnly) mirror.at = unit.at
      if (turn) unit.facing = (unit.facing + 1) % 4
      else unit.at = dest
      models.sync(swapsOnly ? [unit, mirror] : [unit])
      return false
    }
  }

  if (frame !== undefined) {
    startMove(swapsOnly ? 'swap' : 'step')(0)
    return () => {}
  }
  return (dt: number) => {
    if (move) {
      if (!move(dt)) move = undefined
      renderer.shadowMap.needsUpdate = true
      return
    }
    const active = pulse.update(dt)
    update?.()
    if (active || (pause -= dt) > 0) return
    const action = sequence[phase]
    phase = (phase + 1) % sequence.length
    if (action === 'reflect') {
      const exitX = unit.facing % 2 ? -.5 : 9.5
      pulse.start({ points: [[unit.at[0], 9], unit.at, [exitX, unit.at[1]]], end: 'exit' }, undefined, id + phase)
      pause = 1.1
    } else if (action === 'block' || action === 'hit') {
      pulse.start({ points: [[unit.at[0], 9], unit.at], end: action, target: unit.id }, undefined, action + phase)
      pause = action === 'block' ? 0.95 : 0.36
    } else if (action === 'restore') {
      pulse.cancel(true)
      unit.facing = 0
      models.sync([unit])
      renderer.shadowMap.needsUpdate = true
      pause = phase === 0 ? 3.2 : 1.1
    } else {
      move = startMove(action)
      pause = sequence[phase] === 'turn' ? 0.55 : 1.25
    }
  }
}
