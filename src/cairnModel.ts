import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cairnBoard } from './cairnBoard'
import type { battleAudio } from './battleAudio'
import { cairnContact, cairnHeight, cairnPose, cairnSurface, fitCairn } from './cairn'
import type { Point } from './optics'
import { group, halo, radial, world } from './shapes'
import { beamHeight } from './vehicles'

function cloud(parent: T.Group, count: number, size: number, color: number) {
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const material = new T.PointsMaterial({
    map: radial, size, color, depthWrite: false, transparent: true,
  })
  const points = new T.Points(new T.BufferGeometry().setAttribute('position', positions), material)
  points.frustumCulled = false
  parent.add(points)
  return (opacity: number, locate: (i: number, point: T.Vector3) => void) => {
    points.visible = opacity > 0
    if (!points.visible) return
    material.opacity = opacity
    const position = new T.Vector3()
    for (let i = 0; i < count; i++) {
      locate(i, position)
      positions.setXYZ(i, position.x, position.y, position.z)
    }
    positions.needsUpdate = true
  }
}

function boneDust(parent: T.Group, body: T.Mesh) {
  const count = 1800
  const draw = cloud(parent, count, .042, 0xe0c7b8)
  const vertices = body.geometry.getAttribute('position')
  // Each grain comes from the actual surface and sinks into the closest tile seam.
  const grains = Array.from({ length: count }, (_, i) => {
    const origin = new T.Vector3().fromBufferAttribute(vertices, i * 7919 % vertices.count)
    const edge = origin.clone().multiplyScalar(2)
    if (Math.abs(edge.x) > Math.abs(edge.z)) edge.x = Math.sign(edge.x) * .5
    else edge.z = Math.sign(edge.z) * .5
    edge.y = -.04
    const jitter = (i * .618034) % 1
    const delay = .75 * (1 - origin.y / cairnHeight) + .19 * jitter
    return { origin, edge, jitter, delay }
  })
  return (rising: number, decay: number) => {
    const collapse = decay >= 0
    const t = collapse ? decay : 1.2 - rising
    const opacity = T.MathUtils.smoothstep(t, 0, .18) * (1 - T.MathUtils.smoothstep(t, 1.38, 1.75))
    draw(opacity * .84, (i, p) => {
      const { origin, edge, jitter, delay } = grains[i]
      const u = T.MathUtils.clamp((t - (collapse ? delay : .35 * jitter)) / .79, 0, 1)
      if (!u || u === 1) return void p.set(0, -.1, 0)
      const arc = Math.sin(Math.PI * u)
      p.lerpVectors(origin, edge, u)
      p.y = Math.max(.014, (collapse ? origin.y : .06) * (1 - 1.7 * u * u)) +
        (.04 + .15 * jitter) * arc - .07 * Math.pow(u, 9)
      p.x += .07 * arc * Math.cos(i)
      p.z += .07 * arc * Math.sin(i)
    })
  }
}

export async function loadCairn() {
  const asset = await new GLTFLoader().loadAsync('/art/amethyst-cairn.glb')
  const body = asset.scene.children[0] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
  fitCairn(body)
  return body
}

// Share the geometry and atlas, but give each caster separate shader uniforms and particles.
export function cairnModel(scene: T.Scene, renderer: T.WebGLRenderer, template: Awaited<ReturnType<typeof loadCairn>>) {
  const body = template.clone()
  body.material = template.material.clone()
  const root = group(scene)
  root.name = 'AmethystCairn'
  root.add(body)
  const surface = cairnSurface(body)
  const dust = boneDust(root, body)
  const smoke = cloud(root, 60, .24, 0xa493ae)
  const shade = new T.Mesh(
    new T.PlaneGeometry(.97, .97),
    new T.MeshBasicMaterial({ map: radial, color: 0x080411, transparent: true, depthWrite: false }),
  )
  shade.rotation.x = -Math.PI / 2
  shade.position.y = .009
  root.add(shade)
  const crystal = halo(root, 0xc164ff, .46, .054, .68, .035)
  const strike = halo(root, 0xf4caff, .53, 0, beamHeight, 0)
  const smooth = T.MathUtils.smoothstep
  function pose(time: number, impact: number, decay: number) {
    const state = cairnPose(time, impact, decay)
    surface(state)
    shade.material.opacity = state.rise * (1 - state.dissolve)
    crystal.position.y = .68 + body.position.y
    crystal.material.opacity = (.17 + .83 * state.flash) * smooth(state.rise, .48, 1) *
      (1 - smooth(state.dissolve, .05, .3))
    strike.material.opacity = state.flash
    smoke(.17 * state.smoke, (i, p) => {
      const t = impact * (.46 + .44 * ((i * .61) % 1))
      p.copy(strike.position)
      p.x += (.054 + t * .19) * Math.sin(i * 2.4 + t)
      p.z += (.054 + t * .19) * Math.cos(i * 2.4 + t)
      p.y += t * .59 + Math.sin(i) * .047
    })
    dust(time, decay)
    if (time < 1.3 || (decay >= 0 && decay < 1.4)) renderer.shadowMap.needsUpdate = true
  }
  function contact(from: Point, tile: Point) {
    const point = cairnContact(body, world(from, beamHeight), world(tile, beamHeight))
    strike.position.copy(point).sub(root.position)
    return point
  }
  return { root, pose, contact }
}

export async function matchCairns(scene: T.Scene, renderer: T.WebGLRenderer, audio: ReturnType<typeof battleAudio>) {
  const template = await loadCairn()
  return cairnBoard(() => {
    const { root, pose, contact } = cairnModel(scene, renderer, template)
    return {
      place(at) {
        root.visible = true
        root.position.copy(world(at))
      },
      hide() { root.visible = false },
      sound(event) { audio.cairn(event, root.position) },
      pose,
      contact,
    }
  })
}
