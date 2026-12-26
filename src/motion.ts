import * as T from 'three'
import type { Action, Role } from './match'

const smooth = T.MathUtils.smootherstep
const duration = { source: 0.96, core: 0.93, shield: 0.82, prism: 0.75, mirror: 0.68 }
const up = new T.Vector3(0, 1, 0)

export function face(model: T.Object3D, yaw: number) {
  model.rotation.set(0, yaw, 0)
  // A bearing anchors the roots or platform during a turn.
  const base = model.getObjectByName('Bearing')
  if (base) base.rotation.y = -yaw
}

// Pieces with facing 0 look north. The root stays free because face() sets its rotation.
export function turnAround(scene: T.Object3D) {
  const turned = new T.Group()
  turned.name = 'Turned'
  turned.rotation.y = Math.PI
  turned.add(...scene.children)
  scene.add(turned)
}

export function hoist(t: number) {
  return {
    inbound: 1 - smooth(t, 0, 0.215),
    outbound: smooth(t, 0.8, 1),
    cable: smooth(t, 0.19, 0.345) - smooth(t, 0.68, 0.82),
    lift: smooth(t, 0.35, 0.457) - smooth(t, 0.565, 0.675),
    travel: smooth(t, 0.437, 0.588),
  }
}

// Sample absolute poses so a slow frame or speed change cannot accumulate drift.
export function motion(
  model: T.Object3D,
  role: Role,
  kind: Action['kind'],
  to: T.Vector3,
  other?: T.Object3D,
) {
  const from = model.position.clone()
  const yaw = model.rotation.y
  if (kind === 'left' || kind === 'right') {
    const delta = ((kind === 'left' ? 1 : -1) * Math.PI) / 2
    return {
      seconds: duration[role],
      sample(t: number) {
        const windup = 0.023 * smooth(t, 0, 0.17)
        const turn = 1.056 * smooth(t, 0.12, 0.83)
        const settle = 0.033 * smooth(t, 0.8, 1)
        face(model, yaw + delta * (t === 1 ? 1 : turn - windup - settle))
      },
    }
  }
  const distance = from.distanceTo(to)
  const center = from.clone().lerp(to, 0.5)
  const offset = from.clone().sub(center)
  const radial = new T.Vector3()
  const height = other || distance > 1.1 ? 1.12 : 0.64
  return {
    seconds: (other ? 4.4 : 3.65) + (distance - 1) * 0.4 + (role === 'core' ? 0.24 : 0),
    sample(t: number) {
      const { travel, lift } = hoist(t)
      if (other && travel > 0 && travel < 1) {
        // Both holds follow the same arc while the pieces retain their facing.
        radial.copy(offset).applyAxisAngle(up, Math.PI * travel)
        radial.setLength(distance / 2 + (0.753 - distance / 2) * Math.sin(Math.PI * travel))
        model.position.copy(center).add(radial)
        other.position.copy(center).sub(radial)
      } else {
        model.position.lerpVectors(from, to, travel)
        other?.position.lerpVectors(to, from, travel)
      }
      model.position.y = height * lift
      if (other) other.position.y = height * lift
    },
  }
}

// Puff of snow at each pickup and landing, sampled independently of frame rate.
export function powder(scene: T.Scene, map: T.Texture) {
  const count = 80
  const geometry = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const colors = new T.BufferAttribute(new Float32Array(count * 4), 4)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('color', colors)
  const material = new T.PointsMaterial({
    map,
    vertexColors: true,
    size: 0.31,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const cloud = new T.Points(geometry, material)
  cloud.visible = false
  cloud.frustumCulled = false
  cloud.raycast = () => {}
  scene.add(cloud)
  const flakes = Array.from({ length: count }, (_, i) => ({
    seed: Math.random(),
    angle: i * 2.4,
    height: 0.04 + Math.random() * 0.12,
  }))
  return {
    clear() {
      cloud.visible = false
    },
    trail(from: T.Vector3, to: T.Vector3, swap: boolean) {
      return (t: number) => {
        cloud.visible = t >= 0.33 && t <= 0.81
        if (!cloud.visible) return
        for (let i = 0; i < count; i++) {
          const { seed, angle, height } = flakes[i]
          const landing = t > 0.53
          const age = (t - (landing ? 0.65 : 0.34) - seed * 0.03) / 0.115
          if (age < 0 || age > 1) {
            colors.setW(i, 0)
            continue
          }
          const center = swap && i % 2 === 0 ? (landing ? from : to) : landing ? to : from
          const r = 0.25 + seed * 0.15 + age * (0.2 + height)
          positions.setXYZ(
            i,
            center.x + Math.cos(angle) * r,
            0.018 + 4 * height * age * (1 - age),
            center.z + Math.sin(angle) * r,
          )
          colors.setXYZW(i, 0.8, 0.91, 1, 0.86 * Math.sin(Math.PI * age))
        }
        positions.needsUpdate = colors.needsUpdate = true
      }
    },
  }
}
