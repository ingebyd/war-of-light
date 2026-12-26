import * as T from 'three'
import { beam } from './beam'
import type { battleAudio } from './battleAudio'
import type { Point } from './optics'
import { world } from './shapes'
import { cairnModel, loadCairn } from './cairnModel'

export async function cairnPreview(scene: T.Scene, renderer: T.WebGLRenderer) {
  const model = cairnModel(scene, renderer, await loadCairn())
  const { root } = model
  const tile: Point = [4, 4]
  root.position.copy(world(tile))
  const ray = beam(scene)
  const sources: Point[] = [[0, 4], [4, 0], [8, 4], [4, 8]]
  let time = 0
  let shot = 0
  let impact = -1
  const pose = () => model.pose(time, impact, time - 4.5)
  function advance(dt: number) {
    const last = time
    time += dt
    if (time >= 7) {
      time %= 7
      impact = -1
      shot = (shot + 1) % sources.length
    }
    if (last < 2.35 && time >= 2.35) {
      model.pose(2, -1, -1)
      const from = sources[shot]
      const contact = model.contact(from, tile)
      ray.start([from, tile], undefined, contact)
      dt = time - 2.35
    }
    const hit = ray.update(dt)
    if (hit.arrived) impact = hit.age ?? 0
    else if (impact >= 0) impact += dt
    pose()
  }
  return {
    position: root.position,
    play(params: URLSearchParams, reduced: boolean, audio: ReturnType<typeof battleAudio>, cast: () => void) {
      time = 0
      impact = -1
      shot = 0
      ray.update(10)
      const frame = Number(params.get('frame') ?? NaN)
      renderer.shadowMap.needsUpdate = true
      // The overview shows the deployed armies. A synthetic beam would cross other units.
      if (params.get('view') === 'board') advance(1.8)
      else if (Number.isFinite(frame)) advance(T.MathUtils.clamp(frame, 0, 1) * 6.99)
      else if (reduced || params.get('still') === '1') advance(1.8)
      else {
        pose()
        cast()
        return (dt: number) => {
          const last = time
          const incoming = impact < 0
          advance(dt)
          if (time < last) cast()
          if (last < .1 && time >= .1) audio.cairn('rise', root.position)
          if (incoming && impact >= 0) audio.cairn('absorb', root.position)
        }
      }
    },
  }
}
