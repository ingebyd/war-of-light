import type { Action, Side, Unit } from './match.ts'
import { size, type Point } from './optics.ts'

const index = ([x, y]: Point) => x + y * size

// One medallion as the battle screen shows it. The charge counts own turns.
export interface AbilityState {
  charge: number
  mode: 'charging' | 'ready' | 'effect'
}
export type AbilityStates = Record<Side, AbilityState>
export const fullCharge = 20

interface Models {
  move(action: Action, placed: () => void): (dt: number) => boolean
  sync(units: Unit[]): void
}

// The crane lifts an orc mirror, prism or shield exactly two cells, one more than
// a step. Prefer a carry toward the humans that lands near the middle.
export function craneCarry(units: Unit[]): { unit: Unit; to: Point } | undefined {
  const taken = new Set(units.map((u) => index(u.at)))
  let best: { unit: Unit; to: Point } | undefined
  let cost = Infinity
  for (const unit of units) {
    if (unit.side !== 'orc' || !['mirror', 'prism', 'shield'].includes(unit.role)) continue
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        if (!dx && !dy) continue
        const to: Point = [unit.at[0] + 2 * dx, unit.at[1] + 2 * dy]
        if (to[0] < 0 || to[1] < 0 || to[0] >= size || to[1] >= size || taken.has(index(to))) continue
        const score = Math.hypot(to[0] - 4.5, to[1] - 4.5) + (dy < 0 ? 0 : 3) + (dx && dy ? 0.5 : 0)
        if (score < cost) {
          cost = score
          best = { unit, to }
        }
      }
  }
  return best
}

// Recalibration turns two human mirrors, prisms or shields, the ones closest to the
// middle. Each use turns them the other way, so the loop keeps the board as it was.
export function recalibrationPair(units: Unit[]): Unit[] {
  return units
    .filter((u) => u.side === 'human' && ['mirror', 'prism', 'shield'].includes(u.role))
    .sort((a, b) => Math.hypot(a.at[0] - 4.5, a.at[1] - 4.5) - Math.hypot(b.at[0] - 4.5, b.at[1] - 4.5))
    .slice(0, 2)
}

interface Sight {
  update(dt: number): boolean
  release(): void
}

// A looping demo of the crane and Recalibration with their recharge. Each tick
// stands for one own turn, so the recharge is visible in a few seconds. Only one
// ability acts at a time, like turns on the board.
export function craneDemo(
  models: Models,
  units: Unit[],
  emit: (states: AbilityStates) => void,
  sight?: (at: Point) => Sight,
) {
  const board = units.map((u) => ({ ...u }))
  const carry = craneCarry(board)
  const origin = carry && ([...carry.unit.at] as Point)
  const pair = recalibrationPair(board).map((u) => board.find((b) => b.id === u.id)!)
  let clockwise = true
  const states: AbilityStates = {
    human: { charge: 9, mode: 'charging' },
    orc: { charge: 16, mode: 'charging' },
  }
  const publish = () => emit({ human: { ...states.human }, orc: { ...states.orc } })
  const tick = 0.32
  let clock = 0
  let hold = 0
  let waiting = 0
  let acting: Side | undefined
  let moving: ((dt: number) => boolean) | undefined
  let sights: Sight[] = []
  models.sync(board)
  publish()
  function gain(side: Side) {
    const state = states[side]
    if (state.mode !== 'charging') return
    state.charge = Math.min(fullCharge, state.charge + 1)
    if (state.charge === fullCharge) state.mode = 'ready'
  }
  function crane() {
    const piece = board.find((u) => u.id === carry!.unit.id)!
    // Every second use carries the piece back, so the loop keeps the board as it was.
    const back = index(piece.at) === index(carry!.to)
    const to = back ? origin! : carry!.to
    return models.move({ unit: piece.id, kind: 'step', to: index(to) }, () => {
      piece.at = to
      models.sync(board)
    })
  }
  function turn(unit: Unit, kind: 'left' | 'right') {
    return models.move({ unit: unit.id, kind, to: -1 }, () => {
      unit.facing = (unit.facing + (kind === 'left' ? 3 : 1)) % 4
      models.sync(board)
    })
  }
  function recalibrate() {
    const kind = clockwise ? 'right' : 'left'
    clockwise = !clockwise
    sights = sight ? pair.map((u) => sight(u.at)) : []
    // Both grids lock on first, then the servos turn one piece after the other.
    let lock = 0.45
    let next = 0
    let current: ((dt: number) => boolean) | undefined
    return (dt: number) => {
      if (lock > 0) {
        lock -= dt
        return true
      }
      if (!current) {
        if (next >= pair.length) return false
        current = turn(pair[next++], kind)
      }
      if (!current(dt)) current = undefined
      return true
    }
  }
  function use(side: Side) {
    acting = side
    states[side] = { charge: 0, mode: 'effect' }
    publish()
    moving = side === 'orc' ? crane() : recalibrate()
  }
  const usable = (side: Side) => (side === 'orc' ? !!carry : pair.length === 2)
  return (dt: number) => {
    sights = sights.filter((s) => s.update(dt))
    if (moving) {
      if (moving(dt)) return
      moving = undefined
      for (const s of sights) s.release()
      states[acting!].mode = 'charging'
      acting = undefined
      hold = 0.6
      publish()
      return
    }
    if (hold > 0) {
      hold -= dt
      return
    }
    const ready = (['orc', 'human'] as const).find((side) => states[side].mode === 'ready' && usable(side))
    if (ready) {
      // The glow stays on screen for a moment before the ability is used.
      waiting += dt
      if (waiting >= 1.8) {
        waiting = 0
        return use(ready)
      }
    }
    clock += dt
    if (clock < tick) return
    clock = 0
    gain('orc')
    gain('human')
    publish()
  }
}
