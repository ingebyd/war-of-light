import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Point } from './optics'
import { size } from './optics'
export const half = size / 2
export const pi = Math.PI
export function world([x, y]: Point, h = 0) {
  return new T.Vector3(x + 0.5 - half, h, half - 0.5 - y)
}
let seed = 2601
export function rand() {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
export function group(p: T.Object3D, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  p.add(g)
  g.position.set(x, y, z)
  return g
}
export function mat(
  color: number,
  metalness = 0.18,
  roughness = 0.61,
  extra: T.MeshStandardMaterialParameters = {},
) {
  return new T.MeshStandardMaterial({ color, metalness, roughness, ...extra })
}
export const gold = mat(0xf4c47a, 0.64, 0.32)
export const bronze = mat(0x97673a, 0.52)
export const steel = mat(0x8195a9, 0.51)
export const ink = mat(0x142033, 0.36)
export const enamel = mat(0x183e77, 0.36, 0.27)
export const ice = mat(0xe2f1ff, 0.03)
export const glow = (color: number) => new T.MeshBasicMaterial({ color })
export const sky = glow(0x72f6ff)
export const fire = glow(0xffac45)
export function mesh(p: T.Object3D, geo: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, m)
  obj.position.set(x, y, z)
  obj.receiveShadow = obj.castShadow = true
  p.add(obj)
  return obj
}
export function box(
  p: T.Object3D,
  m: T.Material,
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  r = 0,
) {
  return mesh(p, r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), m, x, y, z)
}
export function cyl(
  p: T.Object3D,
  m: T.Material,
  rt: number,
  rb: number,
  h: number,
  x = 0,
  y = 0,
  z = 0,
  n = 12,
) {
  return mesh(p, new T.CylinderGeometry(rt, rb, h, n), m, x, y, z)
}
export function gem(p: T.Object3D, m: T.Material, s: number, x: number, y: number, z: number) {
  return mesh(p, new T.OctahedronGeometry(s), m, x, y, z)
}
// Bake static subassemblies into one draw call per material.
export function bake(root: T.Group) {
  const batches = new Map<T.Material, T.BufferGeometry[]>()
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone()
    geo.applyMatrix4(inv.clone().multiply(obj.matrixWorld))
    if (!batches.has(obj.material)) batches.set(obj.material, [])
    batches.get(obj.material)!.push(geo)
    obj.geometry.dispose()
  })
  root.clear()
  for (const [material, parts] of batches) mesh(root, mergeGeometries(parts), material)
}
export function haloMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [r, a] of [
    [0, 1],
    [0.12, 0.8],
    [0.3, 0.3],
    [0.6, 0.09],
    [1, 0],
  ])
    grad.addColorStop(r, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}
export const radial = haloMap()
export function halo(p: T.Object3D, color: number, width: number, x: number, y: number, z: number) {
  const o = new T.Sprite(
    new T.SpriteMaterial({
      map: radial,
      color,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  o.position.set(x, y, z)
  o.scale.setScalar(width)
  p.add(o)
  return o
}
