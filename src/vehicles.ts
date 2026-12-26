import * as T from 'three'
import {
  bake,
  box,
  bronze,
  cyl,
  enamel,
  fire,
  gem,
  glow,
  gold,
  group,
  halo,
  ice,
  ink,
  mat,
  mesh,
  pi,
  sky,
  steel,
  world,
} from './shapes'
import { boar, emitter, lynx, type Point } from './optics'

const rust = mat(0xa43118, 0.24)
const black = mat(0x241e20)
const silver = mat(0xe3efff, 0.45, 0.26)
const cyan = glow(0xd7feff)
export const beamHeight = 0.34

function plinth(parent: T.Group, red = false) {
  box(parent, ink, 0.856, 0.065, 0.856, 0, 0.045, 0, 0.023)
  box(parent, red ? bronze : steel, 0.838, 0.03, 0.838, 0, 0.08, 0, 0.015)
  box(parent, red ? black : enamel, 0.816, 0.035, 0.816, 0, 0.1, 0, 0.013)
  for (const dx of [-1, 1])
    for (const dz of [-1, 1]) {
      cyl(parent, gold, 0.032, 0.038, 0.027, dx * 0.36, 0.125, dz * 0.36, 8)
    }
}

function crew(p: T.Group, x: number, z: number, orc: boolean, index: number) {
  const stand = group(p, x, 0.12, z)
  stand.rotation.y = -index * 1.72
  const coat = orc ? black : enamel
  const head = orc ? mat(0x819359) : bronze
  for (const side of [-1, 1]) box(stand, coat, 0.024, 0.063, 0.029, side * 0.017, 0.032, 0)
  const body = group(stand, 0, 0.058, 0)
  cyl(body, coat, 0.036, 0.041, 0.069, 0, 0.023, 0, 7)
  cyl(body, bronze, 0.04, 0.038, 0.011, 0, 0.011, 0)
  cyl(body, head, 0.027, 0.021, 0.047, 0, 0.079, 0, 8)
  cyl(body, orc ? rust : ice, 0.021, 0.03, 0.02, 0, 0.106, 0, 8)
  for (const side of [-1, 1]) {
    box(body, coat, 0.02, 0.063, 0.022, side * 0.038, 0.033, 0.02).rotation.x = -0.8
    cyl(body, head, 0.012, 0.012, 0.018, side * 0.038, 0.015, 0.046, 6)
  }
  box(body, bronze, 0.073, 0.045, 0.01, 0, 0.025, 0.056).rotation.x = -0.55
  box(body, orc ? fire : sky, 0.056, 0.03, 0.012, 0, 0.029, 0.056).rotation.x = -0.55
  bake(body)
  return (time: number) => {
    body.rotation.x = 0.15 + 0.14 * Math.sin(index * 2.13 + time * 1.6)
    body.rotation.y = 0.3 * Math.sin(time * 0.94 + index)
  }
}

function mirrorUnit(scene: T.Scene, point: Point, orc: boolean, pass: T.Texture) {
  const vehicle = group(scene)
  vehicle.position.copy(world(point))
  const g = group(vehicle)
  plinth(g, orc)
  // Local +Z is the polished face. Its surface intersects the centre of the tile.
  const face = group(g)
  face.rotation.y = pi * (orc ? -0.75 : 0.25)
  const armor = orc ? rust : ice
  const detail = orc ? bronze : gold
  const signal = orc ? fire : sky
  box(face, ink, 0.52, 0.34, 0.29, 0, 0.305, -0.174, 0.043)
  box(face, armor, 0.45, 0.23, 0.235, 0, 0.478, -0.17, 0.04)
  box(face, orc ? black : enamel, 0.34, 0.095, 0.187, 0, 0.588, -0.15, 0.022)
  box(face, signal, 0.25, 0.028, 0.032, 0, 0.592, -0.049)
  for (const sign of [-1, 1]) {
    const x = sign * 0.264
    if (orc) {
      box(face, black, 0.127, 0.17, 0.247, x, 0.218, -0.12, 0.038)
      for (let i = 0; i < 5; i++) box(face, steel, 0.14, 0.046, 0.022, x, 0.291, -i * 0.046 - 0.026)
      box(face, rust, 0.147, 0.113, 0.204, x, 0.38, -0.11, 0.015)
      for (let k = 0; k < 2; k++) {
        const y = k * 0.08 + 0.61
        cyl(face, black, 0.045, 0.048, 0.24, x * 0.55, y, -0.232 + 0.084 * k)
        cyl(face, bronze, 0.053, 0.052, 0.035, x * 0.55, y + 0.11, -0.232 + 0.084 * k)
        cyl(face, ink, 0.039, 0.039, 0.009, x * 0.55, y + 0.132, -0.232 + 0.084 * k)
      }
      const path = new T.CatmullRomCurve3([
        new T.Vector3(sign * 0.397, 0.23, 0.01),
        new T.Vector3(sign * 0.444, 0.355, 0.045),
        new T.Vector3(sign * 0.434, 0.51, 0.062),
        new T.Vector3(sign * 0.389, 0.646, 0.047),
      ])
      for (let i = 0; i < 10; i++) {
        const start = path.getPoint(i / 10),
          end = path.getPoint((i + 1) / 10)
        const mid = start.clone().lerp(end, 0.5)
        const tooth = cyl(
          face,
          i === 2 ? bronze : ice,
          (0.047 * (9 - i)) / 10,
          (0.047 * (10 - i)) / 10,
          start.distanceTo(end) + 0.004,
          mid.x,
          mid.y,
          mid.z,
          8,
        )
        tooth.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), end.sub(start).normalize())
      }
    } else {
      box(face, enamel, 0.17, 0.22, 0.18, x, 0.395, -0.105, 0.048)
      box(face, armor, 0.143, 0.175, 0.16, x, 0.45, -0.102, 0.042)
      cyl(face, detail, 0.048, 0.067, 0.154, x * 0.61, 0.634, -0.124, 6)
      cyl(face, silver, 0, 0.061, 0.159, x * 0.61, 0.77, -0.124, 6)
      for (const [offset, z] of [
        [0.372, 0.045],
        [0.125, -0.289],
      ]) {
        const joint = group(face, offset * sign, 0.134, z)
        box(joint, steel, 0.069, 0.23, 0.085, 0, 0.119, 0, 0.014).rotation.x = -0.25
        box(joint, armor, 0.104, 0.062, 0.12, 0, 0.02, 0.027, 0.018)
        for (let i = -1; i <= 1; i++) box(joint, bronze, 0.024, 0.032, 0.048, i * 0.033, 0.003, 0.089, 0.006)
        gem(joint, enamel, 0.08, 0, 0.227, -0.024)
      }
    }
    box(face, detail, 0.046, 0.419, 0.07, 0.347 * sign, beamHeight, -0.014, 0.009)
    for (const dy of [-1, 1]) gem(face, detail, 0.036, 0.347 * sign, beamHeight + 0.19 * dy, 0.02)
  }
  box(face, ink, 0.68, 0.395, 0.041, 0, beamHeight, -0.024)
  const glass = new T.MeshBasicMaterial({ map: pass, color: 0xccedff })
  mesh(face, new T.PlaneGeometry(0.648, 0.342), glass, 0, beamHeight, 0)
  for (const dy of [-1, 1]) box(face, detail, 0.683, 0.026, 0.042, 0, beamHeight + 0.185 * dy, 0)
  box(face, signal, 0.61, 0.018, 0.027, 0, 0.537, 0.022)
  box(face, signal, 0.53, 0.009, 0.04, 0, 0.118, 0.108)
  bake(g)
  const staff = group(vehicle)
  staff.rotation.y = face.rotation.y
  const actors = [
    crew(staff, 0.125, 0.294, orc, 1),
    crew(staff, -0.119, 0.34, orc, 2),
    crew(staff, 0, 0.457, orc, 3),
  ]
  return { vehicle, animate: (t: number) => actors.forEach((fn) => fn(t)) }
}

export function pieces(scene: T.Scene, pass: T.Texture) {
  const l = mirrorUnit(scene, lynx, false, pass)
  const b = mirrorUnit(scene, boar, true, pass)
  const tower = group(scene)
  tower.position.copy(world(emitter))
  plinth(tower)
  cyl(tower, gold, 0.337, 0.361, 0.08, 0, 0.161, 0, 8)
  cyl(tower, enamel, 0.237, 0.31, 0.147, 0, 0.244, 0, 8)
  for (let i = 0; i < 8; i++) {
    const tooth = group(tower)
    tooth.rotation.y = (i * pi) / 4
    box(tooth, gold, 0.05, 0.052, 0.079, 0, 0.221, 0.321)
    if (i === 4) continue
    cyl(tooth, silver, 0.036, 0.059, 0.274, 0, 0.372, 0.241, 6)
    cyl(tooth, gold, 0, 0.043, i % 2 ? 0.14 : 0.24, 0, i % 2 ? 0.577 : 0.627, 0.241, 6)
  }
  gem(tower, cyan, 0.147, 0, 0.53, 0).scale.y = 1.75
  cyl(tower, sky, 0.09, 0.098, 0.184, 0, 0.368, 0)
  bake(tower)
  const aura = halo(tower, 0x32dbff, 0.9, 0, 0.55, 0)
  return {
    boar: b.vehicle,
    animate(time: number) {
      l.animate(time)
      b.animate(time)
      aura.material.opacity = 0.75 + 0.18 * Math.sin(time * 3)
    },
  }
}
