import * as T from 'three'
import {
  group,
  bake,
  box,
  bronze,
  cyl,
  fire,
  gem,
  gold,
  halo,
  ink,
  mat,
  mesh,
  radial,
  rand,
  steel,
  world,
} from './shapes'
import { staging, type Point } from './optics'

export function testCart(scene: T.Scene) {
  const model = group(scene)
  model.position.copy(world(staging))
  const red = mat(0xc14420, 0.28)
  box(model, ink, 0.76, 0.12, 0.74, 0, 0.08, 0, 0.035)
  box(model, bronze, 0.73, 0.04, 0.7, 0, 0.14, 0, 0.015)
  box(model, red, 0.55, 0.22, 0.54, 0, 0.256, 0, 0.055)
  for (const d of [-1, 1]) {
    box(model, ink, 0.14, 0.2, 0.72, d * 0.29, 0.183, 0, 0.04)
    for (let k = -3; k <= 3; k++) box(model, steel, 0.148, 0.045, 0.06, d * 0.29, 0.29, k * 0.09, 0.008)
    box(model, red, 0.064, 0.067, 0.6, d * 0.198, 0.365, 0, 0.01)
    for (const z of [-0.23, 0.23]) gem(model, gold, 0.045, d * 0.195, 0.391, z)
  }
  cyl(model, ink, 0.213, 0.235, 0.08, 0, 0.393, 0)
  cyl(model, gold, 0.19, 0.204, 0.045, 0, 0.446, 0)
  cyl(model, red, 0.158, 0.18, 0.024, 0, 0.479, 0)
  cyl(model, fire, 0.123, 0.125, 0.015, 0, 0.496, 0)
  cyl(model, ink, 0.09, 0.1, 0.018, 0, 0.508, 0)
  gem(model, fire, 0.068, 0, 0.53, 0)
  bake(model)
  return model
}

// Reuse the same spark meshes and smoke sprites across shots.
export function impact(scene: T.Scene) {
  const fx = group(scene)
  fx.visible = false
  const mark = mesh(
    scene,
    new T.PlaneGeometry(1.38, 1.38),
    new T.MeshBasicMaterial({
      map: radial,
      color: 0x1d1110,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
  )
  mark.castShadow = false
  mark.visible = false
  mark.rotation.x = -Math.PI / 2
  const flash = halo(fx, 0xff952c, 2.6, 0, 0.37, 0)
  const core = halo(fx, 0xffefae, 1.35, 0, 0.4, 0)
  const sparks = Array.from({ length: 48 }, (_, i) => {
    const obj = gem(fx, i % 3 ? fire : gold, 0.024, 0, 0, 0)
    obj.castShadow = false
    const a = rand() * Math.PI * 2,
      r = 0.4 + rand() * 1.42
    return { obj, dx: r * Math.cos(a), dz: r * Math.sin(a), dy: 1.1 + rand() * 3.2 }
  })
  const smoke = Array.from({ length: 11 }, () => {
    const s = halo(fx, 0x453a38, 1, 0, 0, 0)
    s.material.blending = T.NormalBlending
    return { s, dx: rand() - 0.38, dz: rand() - 0.5 }
  })
  let time = 0
  return {
    start(at: Point) {
      time = 0
      fx.visible = mark.visible = true
      fx.position.copy(world(at))
      mark.position.copy(world(at, 0.012))
    },
    clear() {
      fx.visible = mark.visible = false
    },
    update(dt: number) {
      if (!fx.visible) return
      time += dt
      const t = time
      flash.material.opacity = Math.max(0, 1 - t * 2)
      core.material.opacity = Math.max(0, 1 - t * 3.5)
      for (const { obj, dx, dy, dz } of sparks) {
        const height = 0.33 + dy * t - 5 * t * t
        obj.visible = height > 0
        obj.position.set(dx * t, height, dz * t)
        obj.scale.set(1, 3.4 - t * 2, 1)
        obj.quaternion.setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          new T.Vector3(dx, dy - 10 * t, dz).normalize(),
        )
      }
      for (const { s, dx, dz } of smoke) {
        s.position.set(dx * t, 0.22 + t * (0.7 + dz * 0.49), dz * t)
        s.scale.setScalar(0.63 + 0.9 * t)
        s.material.opacity = Math.min(1, t * 6) * Math.max(0, 1 - t / 1.5)
      }
      fx.visible = t < 1.5
    },
  }
}
