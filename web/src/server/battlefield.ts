import { homeMap } from '../../../src/arenaMap.ts'
import type { Room } from '../model.ts'
import type { Side } from '../../../src/match.ts'

// The seat that opens the round hosts it, even when the armies swap seats.
export function selectArena(room: Pick<Room, 'heroes' | 'arenaMap'>, first: Side) {
  room.arenaMap = homeMap(room.heroes?.[first]?.race ?? first)
  return room.arenaMap
}
