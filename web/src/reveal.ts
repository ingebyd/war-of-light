import type { Match } from '../../src/match'

type Moment = Pick<Match, 'id' | 'ply'>
// The server sends a turn with its outcome before the board plays it. This tells how many
// moves the log may name, and how many outcomes (losses and remarks) the board has shown.
// `settled` is the last turn the board finished, `landed` the last one whose beam hit a piece.
// Without a board to wait for, everything is open.
export function revealed(now: Moment, settled?: Moment, landed?: Moment) {
  if (!settled) return { moves: now.ply, outcomes: now.ply }
  const done = settled.id === now.id ? settled.ply : -1
  const hit = landed?.id === now.id ? landed.ply : 0
  return { moves: Math.min(now.ply, done + 1), outcomes: Math.min(now.ply, Math.max(0, done, hit)) }
}
