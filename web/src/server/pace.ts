import type { Match, Turn } from '../../../src/match'
import { undeadTiming } from '../../../src/undeadTiming.ts'
import { beastTiming } from '../../../src/beastTiming.ts'

// How long the board shows a turn, in milliseconds: the move, the charge, the beam and the impact.
// Follows src/motion.ts, src/beam.ts and src/impactEffects.ts.
export function showtime(turn: Turn | undefined, before?: Match, race?: string) {
  if (!turn?.shot) return 0
  const { action, from, shot } = turn
  const role = (id?: string) => before?.units?.find((u) => u.id === id)?.role
  let move = 1
  if (action.to >= 0 && (race === 'undead' || race === 'beast')) {
    const timing = race === 'undead' ? undeadTiming : beastTiming
    move = timing[action.kind === 'swap' ? 'swap' : role(action.unit) === 'core' ? 'core' : 'step']
  } else if (action.to >= 0) {
    const distance = Math.hypot((action.to % 10) - from[0], Math.floor(action.to / 10) - from[1])
    move = (action.kind === 'swap' ? 4.4 : 3.65) + (distance - 1) * 0.4
    if (role(action.unit) === 'core') move += 0.24
  }
  const { points } = shot
  let cells = 0
  for (let i = 1; i < points.length; i++)
    cells += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
  const impact =
    shot.end === 'hit' ? (role(shot.target) === 'core' ? 2.9 : 1.55) : shot.end === 'block' ? 0.89 : 1
  return Math.round((move + 1.1 + cells / 9 + impact) * 1000)
}
