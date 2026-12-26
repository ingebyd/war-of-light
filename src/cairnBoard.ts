import type { Vector3 } from 'three'
import type { Effects, Side, Turn } from './match'
import { same, type Point } from './optics.ts'

type CairnView = {
  place(at: Point): void
  hide(): void
  pose(rise: number, impact: number, decay: number): void
  contact(from: Point, tile: Point): Vector3
  sound(event: 'rise' | 'absorb'): void
}

// Barriers belong to a side, not to a unit. The server may keep both sides' cairns alive.
export function cairnBoard(create: () => CairnView) {
  function slot() {
    const view = create()
    let at: Point | undefined
    let rise = 0, impact = -1, decay = -1
    return {
      sync(tile: Point | undefined, animate: boolean) {
        if (!tile) {
          if (at && animate) decay = 0
          if (!animate) {
            decay = -1
            view.hide()
          }
          at = undefined
          return
        }
        if (at && same(at, tile) && animate) return
        at = tile
        rise = animate ? 0 : 2
        impact = decay = -1
        view.place(tile)
        view.pose(rise, impact, decay)
      },
      update(dt: number) {
        if (!at && decay < 0) return
        if (rise >= 1.3 && decay < 0 && (impact < 0 || impact >= 1.2)) return
        if (rise < .1 && rise + dt >= .1) view.sound('rise')
        rise += dt
        if (impact >= 0) impact += dt
        if (decay >= 0) decay += dt
        view.pose(rise, impact, decay)
        if (decay >= 1.75) {
          view.hide()
          decay = -1
        }
      },
      intercept(from: Point, tile: Point) {
        if (!at || !same(at, tile)) return
        return {
          point: view.contact(from, tile),
          arrive() {
            impact = 0
            view.sound('absorb')
          },
        }
      },
    }
  }
  const slots = new Map<Side, ReturnType<typeof slot>>()
  return {
    sync(effects?: Effects, animate = false) {
      const active = effects?.cairns ?? []
      for (const { side } of active) if (!slots.has(side)) slots.set(side, slot())
      for (const [side, prop] of slots) prop.sync(active.find(c => c.side === side)?.at, animate)
    },
    update(dt: number) {
      for (const prop of slots.values()) prop.update(dt)
    },
    intercept(shot: Turn['shot']) {
      if (shot.end !== 'block' || shot.target || shot.points.length < 2) return
      for (const prop of slots.values()) {
        const hit = prop.intercept(shot.points.at(-2)!, shot.points.at(-1)!)
        if (hit) return hit
      }
    },
  }
}
