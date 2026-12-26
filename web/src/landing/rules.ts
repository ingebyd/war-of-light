// Browser port of engine/game.go and engine/beam.go for the landing demo.
// landing.test.mjs replays the recorded matches to check that both agree.
import type { Action, Side, Turn, Unit } from '../../../src/match'

const N = 10
const cardinal = [[0, 1], [1, 0], [0, -1], [-1, 0]]
const diagonal = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
export type State = { units: Unit[]; side: Side; winner?: Side }
export const other = (s: Side): Side => (s === 'human' ? 'orc' : 'human')
const at = ([x, y]: number[]) => x + y * N
function grid(units: Unit[]) {
  const cells: (Unit | undefined)[] = Array(N * N)
  for (const u of units) cells[at(u.at)] = u
  return cells
}

function trace(units: Unit[], side: Side): Turn['shot'] {
  const board = grid(units)
  const source = units.find((u) => u.side === side && u.role === 'source')!
  let [x, y] = source.at
  let [dx, dy] = cardinal[source.facing]
  const points: [number, number][] = [[x, y]]
  const seen = new Set<string>()
  for (;;) {
    x += dx
    y += dy
    if (x < 0 || y < 0 || x >= N || y >= N) {
      points.push([x - 0.5 * dx, y - 0.5 * dy])
      return { points, end: 'exit' }
    }
    const u = board[at([x, y])]
    if (!u) continue
    points.push([x, y])
    const key = [x, y, dx, dy].join()
    if (seen.has(key)) return { points, end: 'loop' }
    seen.add(key)
    if (u.role === 'source') return { points, end: 'block', target: u.id }
    if (u.role === 'shield') {
      const f = cardinal[u.facing]
      if (dx * f[0] + dy * f[1] === -1) return { points, end: 'block', target: u.id }
    }
    if (u.role === 'mirror' || u.role === 'prism') {
      const n = diagonal[u.facing]
      const d = dx * n[0] + dy * n[1]
      if (u.role === 'prism' || d < 0) {
        dx -= d * n[0]
        dy -= d * n[1]
        continue
      }
    }
    return { points, end: 'hit', target: u.id }
  }
}

export function play(s: State, action: Action): { state: State; turn: Turn } {
  const units = s.units.map((u) => ({ ...u }))
  const u = units.find((u) => u.id === action.unit)!
  const from = u.at
  if (action.kind === 'left') u.facing = (u.facing + 3) % 4
  else if (action.kind === 'right') u.facing = (u.facing + 1) % 4
  else {
    const v = grid(units)[action.to]
    if (v) v.at = u.at
    u.at = [action.to % N, Math.floor(action.to / N)]
  }
  const shot = trace(units, s.side)
  const hit = shot.end === 'hit' ? units.find((u) => u.id === shot.target) : undefined
  return {
    turn: { side: s.side, action, from, shot },
    state: {
      units: units.filter((u) => u !== hit),
      side: other(s.side),
      winner: hit?.role === 'core' ? other(hit.side) : undefined,
    },
  }
}
