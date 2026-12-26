import type { Side, Turn, Unit } from '../../src/match'
import type { Point } from '../../src/optics'
import opening from './opening.ts'

const pieces = new Map(opening.units.map((u) => [u.id, u]))
// The piece a turn knocked out, with its owner and the square it stood on.
// Every army is the classic set, so the id alone tells the role.
export function destroyed(turn: Turn): { side: Side; role: Unit['role']; at: Point } | undefined {
  const { end, target, points } = turn.shot
  const unit = end === 'hit' && target ? pieces.get(target) : undefined
  const at = points.at(-1)
  return unit && at && { side: unit.side, role: unit.role, at }
}
