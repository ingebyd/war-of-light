import * as T from 'three'
import { size } from './optics'
import { braziers } from './braziers'
import { installPassModels, type PassModels } from './passModels'
import { bandStrip, passBand, passLabel } from './passBand'
import { passMaterials, parapet } from './parapet'
import { snowField } from './terrain'
import {
  bake,
  box,
  enamel,
  gem,
  gold,
  group,
  half,
  ice,
  ink,
  mat,
  mesh,
  pi,
  radial,
  rand,
} from './shapes'

export function inscriptions(side: number) {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 64
  const pen = c.getContext('2d')!
  pen.shadowColor = '#091523'
  pen.shadowBlur = 5
  pen.fillStyle = '#fae1a6'
  pen.font = 'bold 42px Georgia'
  pen.textAlign = 'center'
  for (let i = 0; i < size; i++) {
    pen.fillText(passLabel(side, i), ((i + 0.5) * c.width) / size, 48)
  }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
}

function passCrest(side: T.Group, m: ReturnType<typeof passMaterials>) {
  const badge = group(side, 0, 0, half)
  // The horizontal enamel cap folds down over the joint between two piers.
  box(badge, m.gilt, 0.32, 0.055, 0.32, 0, 0.06, 0.304, 0.012).rotation.y = pi / 4
  box(badge, m.cobalt, 0.27, 0.042, 0.27, 0, 0.079, 0.304, 0.009).rotation.y = pi / 4
  gem(badge, gold, 0.17, 0, 0.1, 0.304).scale.set(0.49, 0.31, 1)
  gem(badge, ice, 0.093, 0, 0.132, 0.304).scale.set(0.42, 0.25, 1)

  const kite = new T.Shape()
  kite.moveTo(0, 0.086)
  kite.lineTo(0.222, -0.011)
  kite.lineTo(0.11, -0.127)
  kite.lineTo(0, -0.356)
  kite.lineTo(-0.11, -0.127)
  kite.lineTo(-0.222, -0.011)
  kite.closePath()
  function plate(material: T.Material, scale: number, z: number, depth: number) {
    const geo = new T.ExtrudeGeometry(kite, {
      depth, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 1,
    })
    mesh(badge, geo, material, 0, (scale - 1) * 0.08, z).scale.set(scale, scale, 1)
  }
  plate(m.gilt, 1, 0.395, 0.105)
  plate(m.cobalt, 0.84, 0.502, 0.012)
  gem(badge, m.gilt, 0.151, 0, -0.115, 0.52).scale.set(0.55, 1, 0.22)
  gem(badge, ice, 0.098, 0, -0.103, 0.543).scale.set(0.38, 1, 0.17)
}

export function citadel(
  scene: T.Scene,
  slate: T.Texture,
  trim: T.Texture<HTMLImageElement>,
  snowMap: T.Texture<HTMLImageElement>,
  models: PassModels,
) {
  const frame = group(scene)
  const masonry = mat(0x727c90, 0.06, 0.85, { map: slate })
  const materials = passMaterials(slate, snowMap)
  // Keep the backing behind the recessed stones of the blind arches.
  const slab = size + (models.arcade ? 0.14 : 0.6)
  box(frame, ink, slab, 0.35, slab, 0, -0.29, 0)
  for (let i = 0; i < size; i++)
    for (let j = 0; j < size; j++) {
      box(frame, masonry, 0.974, 0.18, 0.974, i + 0.5 - half, -0.09, j + 0.5 - half, 0.017)
    }
  snowField(scene, snowMap, slate)
  const goldwork = passBand(trim.image)
  for (let s = 0; s < 4; s++) {
    const side = group(frame)
    side.rotation.y = (s * pi) / 2
    const z = half + 0.2
    if (models.arcade) box(side, enamel, size + 0.8, 0.05, 0.4, 0, -0.003, z)
    else box(side, enamel, size + 0.8, 0.31, 0.4, 0, -0.13, z)
    const lace = mesh(side, bandStrip(s), goldwork, 0, 0.03, half + 0.2)
    lace.rotation.x = -pi / 2
    for (const off of [0, 0.395]) {
      box(side, gold, size + 0.8, 0.045, 0.027, 0, 0.03, half + off)
    }
    parapet(side, materials, s, !!models.arcade)
    for (const dx of [-Math.floor(half / 2), Math.floor(half / 2)]) {
      const tile = group(side, dx, 0.061, half + 0.27)
      box(tile, materials.silver, 0.173, 0.028, 0.173).rotation.y = pi / 4
      box(tile, enamel, 0.138, 0.033, 0.138, 0, 0.003).rotation.y = pi / 4
      gem(tile, materials.silver, 0.035, 0, 0.02, 0)
    }
    passCrest(side, materials)
  }
  installPassModels(scene, models)
  const animateFires = braziers(scene, frame, materials, !!models.beacon)
  bake(frame)

  const points = new Float32Array(1150 * 3)
  for (let i = 0; i < points.length; i += 3) {
    points[i] = rand() * 26 - 13
    points[i + 1] = rand() * 14 - 6
    points[i + 2] = rand() * 23 - 12
  }
  const snowGeo = new T.BufferGeometry()
  const attr = new T.BufferAttribute(points, 3)
  snowGeo.setAttribute('position', attr)
  const snow = new T.Points(
    snowGeo,
    new T.PointsMaterial({ map: radial, size: 0.135, transparent: true, opacity: 0.8, depthWrite: false }),
  )
  scene.add(snow)
  return (time: number, dt: number) => {
    animateFires(time)
    for (let i = 0; i < points.length; i += 3) {
      points[i] += dt * (0.39 + 0.23 * Math.sin(i + time))
      points[i + 1] -= dt * (0.42 + (i % 11) * 0.036)
      if (points[i + 1] < -6) points[i + 1] = 8
      if (points[i] > 13) points[i] = -13
    }
    attr.needsUpdate = true
  }
}
