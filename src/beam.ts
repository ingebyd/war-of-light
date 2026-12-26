import * as T from 'three'
import { group, halo, mesh, radial, world } from './shapes'
import type { Point } from './optics'
import { beamHeight } from './vehicles'

const frost = [0xffffff, 0x4bf8ff, 0x04bdff, 0x008aff]
const molten = [0xfffce0, 0xffba28, 0xff5706, 0xff2200]
const sunlight = [0xffffef, 0xfffa68, 0xb9f71c, 0x62de09]
const spectral = [0xfff6ff, 0xef99ff, 0xab36ff, 0x7604ff]
const ember = [0xfff8d2, 0xff692d, 0xff2108, 0xdc1004]
const moonlit = [0xf6f8ff, 0xb4c5ff, 0x6a82ff, 0x4043ff]
function segment(parent: T.Group) {
  const g = group(parent)
  const layers = frost.map((color, i) => {
    const mat = new T.MeshBasicMaterial({
      color,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    const part = mesh(
      g,
      new T.CylinderGeometry([0.014, 0.033, 0.066, 0.105][i], [0.014, 0.033, 0.066, 0.105][i], 1, 10),
      mat,
    )
    part.castShadow = false
    return mat
  })
  return (from: T.Vector3, to: T.Vector3, len: number, alpha: number, palette = frost, width = 1) => {
    g.visible = len > 0
    if (!g.visible) return
    const dir = to.clone().sub(from).normalize()
    g.position.copy(from).addScaledVector(dir, len * 0.5)
    g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
    g.scale.set(width, len, width)
    layers.forEach((m, i) => {
      m.color.setHex(palette[i])
      m.opacity = alpha * [1, 0.77, 0.32, 0.13][i]
    })
  }
}

// Local +Z points along the first segment. Reuse the particles on every shot.
function capacitor(parent: T.Group) {
  const field = group(parent)
  const core = halo(field, 0xbaffff, 0, 0, 0, 0.042)
  const rings = [0, 1].map(() => {
    const ring = new T.Mesh(
      new T.RingGeometry(0.972, 1, 72),
      new T.MeshBasicMaterial({
        color: 0x70efff,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      }),
    )
    field.add(ring)
    return ring
  })
  const positions = new T.BufferAttribute(new Float32Array(32 * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const sparks = new T.Points(
    new T.BufferGeometry().setAttribute('position', positions),
    new T.PointsMaterial({
      color: 0x8ffaff,
      map: radial,
      size: 0.055,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  sparks.frustumCulled = false
  field.add(sparks)
  function charge(t: number) {
    const energy = t * t
    core.scale.setScalar(0.12 + energy * 0.8)
    core.material.opacity = t
    rings.forEach((ring, i) => {
      const phase = T.MathUtils.clamp((t - i * 0.24) / (0.84 - i * 0.12), 0, 1)
      ring.scale.setScalar(0.24 - 0.22 * phase ** 2)
      ring.position.z = 0.026 + (1 - phase) * 0.09
      ring.material.opacity = Math.sin(phase * Math.PI) * 0.74
    })
    for (let i = 0; i < positions.count; i++) {
      const phase = T.MathUtils.clamp((t - (i % 9) * 0.05) / 0.6, 0, 1)
      const angle = i * 2.4 + phase ** 2 * 3
      const r = (0.26 + 0.11 * Math.sin(i * 7)) * (1 - phase ** 2)
      positions.setXYZ(i, r * Math.cos(angle), r * Math.sin(angle), 0.024 + r * (0.5 + 0.45 * Math.cos(i)))
    }
    positions.needsUpdate = true
    sparks.material.opacity = Math.sin(t * Math.PI)
    return energy
  }
  function tint(warm: boolean, solar: boolean, hideRings: boolean) {
    core.material.color.setHex(solar ? 0xffff85 : warm ? 0xffdc69 : 0xbaffff)
    rings.forEach((r) => {
      r.visible = !hideRings
      r.material.color.setHex(warm ? 0xff8020 : 0x70efff)
    })
    sparks.material.color.setHex(solar ? 0xeaff38 : warm ? 0xffbe42 : 0x8ffaff)
  }
  return { field, charge, tint }
}

export function beam(scene: T.Scene, onReflection?: (point: T.Vector3) => void) {
  const speed = 9
  const model = group(scene)
  model.visible = false
  const { field, charge, tint } = capacitor(model)
  let foundry: T.Object3D | undefined
  let solar: T.Object3D | undefined
  let jaws: T.Object3D | undefined
  let timer = 'reaperTime'
  let palette = frost
  let width = 1
  const flight = group(model)
  const segments: ReturnType<typeof segment>[] = []
  const tip = halo(flight, 0x7cffff, 1.25, 0, 0, 0)
  const light = new T.PointLight(0x3eefff, 3, 1.65)
  scene.add(light)
  light.intensity = 0
  const flashes: ReturnType<typeof halo>[] = []
  let path: T.Vector3[] = [],
    hasContact = false,
    nextReflection = 1,
    elapsed = 0,
    delay = 0
  return {
    start(points: Point[], emitter?: T.Object3D | 'sunlight', contact?: T.Vector3) {
      // An isolated mirror preview has no cannon and a much closer camera.
      const source = emitter === 'sunlight' ? undefined : emitter
      if (jaws) jaws.userData[timer] = 0
      const howl = source?.userData.howl
      jaws = source?.userData.reaper || howl ? source : undefined
      timer = howl ? 'howlTime' : 'reaperTime'
      width = emitter === 'sunlight' ? 0.42 : 1
      if (foundry) foundry.userData.heat = 0
      tip.scale.setScalar(1.25 * width)
      foundry = source?.getObjectByName('Crucible')
      if (solar) solar.userData.solarTime = 0
      solar = source?.userData.solar ? source : undefined
      const team = source?.userData.team
      const solarEmitter = !!solar || emitter === 'sunlight'
      const sunbeam = solarEmitter && !team
      const warm = team ? team === 'orc' : !!foundry
      palette = howl ? (team === 'human' ? frost : ember) : jaws ? (team === 'human' ? moonlit : spectral) : sunbeam ? sunlight : warm ? molten : frost
      tint(warm, sunbeam, solarEmitter)
      tip.material.color.setHex(sunbeam ? 0xefff46 : warm ? 0xffb223 : 0x7cffff)
      light.color.setHex(sunbeam ? 0xcdff23 : warm ? 0xff7806 : 0x3eefff)
      if (jaws) {
        tip.material.color.setHex(palette[1])
        light.color.setHex(palette[2])
      }
      elapsed = 0
      nextReflection = 1
      path = points.map((p) => world(p, beamHeight))
      hasContact = !!contact
      if (contact) path[path.length - 1].copy(contact)
      // Only the first visual segment starts higher. Reflections stay on the game grid.
      source?.getObjectByName('BeamOrigin')?.getWorldPosition(path[0])
      // The charge-up shows whose source fires, so it ignores the reduced-motion setting.
      delay = source ? 1.1 : 0
      field.position.copy(path[0])
      field.lookAt(path[1])
      field.visible = flight.visible = false
      light.intensity = 0
      while (segments.length < points.length - 1) {
        segments.push(segment(flight))
        flashes.push(halo(flight, 0x7dfaff, 1, 0, 0, 0))
      }
      segments.forEach((seg, i) => {
        if (i >= path.length - 1) seg(path[0], path[1], 0, 0)
        flashes[i].material.color.setHex(jaws ? palette[1] : sunbeam ? 0xf3ff61 : warm ? 0xffaf39 : 0x7dfaff)
        flashes[i].visible = false
      })
      model.visible = true
      return { path, delay, speed }
    },
    update(dt: number) {
      if (!model.visible) return { playing: false, arrived: false }
      elapsed += dt
      if (jaws) jaws.userData[timer] = delay && elapsed < 2.28 ? elapsed : 0
      if (solar) solar.userData.solarTime = delay && elapsed < 2 ? elapsed : 0
      if (foundry && delay)
        foundry.userData.heat =
          elapsed < delay ? (elapsed / delay) ** 1.6 : Math.max(0, 1 - (elapsed - delay) / 0.52)
      field.visible = elapsed < delay
      if (jaws && field.visible) {
        // The jaw has its own charge effect inside the mouth.
        field.visible = false
        return { playing: true, arrived: false }
      }
      if (field.visible) {
        const energy = charge(elapsed / delay)
        light.position.set(0, 0, 0.12).applyQuaternion(field.quaternion).add(field.position)
        light.intensity = (solar ? 0.063 : 0.32) * energy
        return { playing: true, arrived: false }
      }
      flight.visible = true
      let remaining = (elapsed - delay) * speed
      const hitTimes: number[] = []
      const end = path.length - 1
      for (let i = 0; i < end; i++) {
        const span = path[i].distanceTo(path[i + 1])
        hitTimes.push(remaining / speed)
        remaining -= span
      }
      const fade = T.MathUtils.clamp(
        1 - (remaining / speed - (hasContact ? 0.09 : 0.62)) * (hasContact ? 4.5 : 2.5),
        0,
        1,
      )
      for (let i = 0; i < end; i++) {
        const a = path[i],
          b = path[i + 1],
          length = a.distanceTo(b)
        const travel = T.MathUtils.clamp(hitTimes[i] * speed, 0, length)
        // Only interior vertices reflect. Skip the viewer's fast-forward on a fresh snapshot.
        if (i === nextReflection && hitTimes[i] >= 0 && fade > 0) {
          onReflection?.(a)
          nextReflection++
        }
        segments[i](a, b, travel, fade, palette, width)
        const flash = flashes[i]
        flash.visible = hitTimes[i] >= 0
        flash.position.copy(a)
        flash.scale.setScalar(width * (0.74 + Math.max(0, 1 - hitTimes[i] * 4) * 0.87))
        flash.material.opacity = solar && i === 0 ? fade * 0.63 : fade
        if (i === 0 || travel > 0) tip.position.lerpVectors(a, b, travel / length)
      }
      light.position.copy(tip.position)
      tip.material.opacity = fade
      light.intensity = fade * 2.4 * width
      model.visible = fade > 0 || !!solar?.userData.solarTime || !!jaws?.userData[timer]
      if (!model.visible && foundry) foundry.userData.heat = 0
      return { playing: model.visible, arrived: remaining >= 0, age: remaining / speed, tip: tip.position }
    },
  }
}
