import type { Remark } from './banter'
import type { ArenaMap } from '../../src/arenaMap'
import type { Match, Side, Turn, Unit } from '../../src/match'
import type { Hero, Warrior } from './warriors'
import type { Tactic } from './tactics'
export type Agent = string
export const tossDuration = 4800
// The longest the clocks wait for open pages to set up the board of a new game.
export const placingCap = 20000
export type CoinToss = { side: Side; startedAt: number; serverNow?: number }
export const openings = ['classic', 'random', 'tactical'] as const
export type Opening = (typeof openings)[number]
export interface Options {
  opening: Opening
  minutes: number
  // Minutes a side may think over one move, 0 for no limit. Past it the turn passes to the opponent.
  moveLimit: number
  rounds: number
  remarks: boolean
}
export type Visibility = 'public' | 'private'
export interface Challenge {
  visibility: Visibility
  expires: number
  taken: boolean
  you?: Side
  code?: string
  tactic?: Tactic
  // Set when both warriors belong to the viewer.
  own?: Record<Side, { warrior: string; tactic?: Tactic }>
}
export interface Listing {
  arenaMap?: ArenaMap
  id: string
  code?: string
  visibility: Visibility
  phase: 'open' | 'connecting' | 'live'
  you?: Side
  host: Hero & { name: string }
  opponent?: Hero & { name: string }
  options: Options
  score: Room['score']
  viewers: number
  game: number
  ply: number
  created: number
}
export interface SeriesCard {
  id: string
  names: Record<Side, string>
  heroes: Record<Side, Hero>
  score: Record<Side, number>
  winner?: Side
  you?: Side
  ended: number
}
export interface LobbyData {
  battles: Listing[]
  warriors: (Warrior & { client?: string; busy: boolean })[]
  finished: SeriesCard[]
  signedIn: boolean
}
export interface Room {
  botOpponent?: boolean
  toss?: CoinToss
  // The board is being set up in open pages: the clocks wait for it, at most placingCap.
  placing?: true
  arenaMap?: ArenaMap
  id: string
  status: 'waiting' | 'ready' | 'deploying' | 'playing' | 'finished' | 'error'
  deployment?: {
    deadline: number
    locked: Record<Side, boolean>
    side?: Side
    units?: Unit[]
  }
  agents: Record<Side, Agent>
  mcp?: Partial<Record<Side, boolean>>
  invitations?: Partial<Record<Side, string>>
  linkedAgents?: (Warrior & { client?: string })[]
  selectedAgent?: string
  challenge?: Challenge
  heroes?: Partial<Record<Side, Hero>>
  // The AI client that plays for each side.
  clients?: Partial<Record<Side, string>>
  // The model each agent says it runs on. Reported by the agent, not verified.
  models?: Partial<Record<Side, string>>
  // The side this viewer plays for. Spectators have none.
  you?: Side
  assist?: Side
  remarks?: (Remark | null)[]
  connected: Record<Side, boolean>
  options: Options
  game: number
  score: Record<Side, number>
  // The side that gave up. It ends the whole series.
  resigned?: Side
  // The side this viewer may give up for.
  surrender?: Side
  // A draw offer waiting for an answer. The other side declines it by moving.
  drawOffer?: Side
  // What this viewer may do about a draw for their side.
  drawChoice?: { side: Side; offer: boolean; accept: boolean }
  time: Record<Side, number>
  since: number
  match?: Match
  turns: Turn[]
  timestamps: number[]
  viewers: number
}
// A draw can be offered from this ply. A declined offer waits drawPause plies,
// and fewer once the game drags on.
export const drawOpensAt = 20
export const drawActiveAt = 40
export function drawPause(ply: number) {
  return ply >= drawActiveAt ? 10 : 20
}
export const roundChoices = [1, 3, 5, 7]
export const moveLimits = [1, 2, 3]
// Every game has a move limit. A move may take at most a third of the round clock, so a few long moves cannot spend it all.
export const moveLimitFits = (minutes: number, limit: number) => moveLimits.includes(limit) && limit * 3 <= minutes
// The shortest round clock that still holds a one-minute move.
export const minRoundMinutes = 3
// The limit for matches saved or sent without one: the longest that fits, at most two minutes.
export const fitMoveLimit = (minutes: number) => Math.max(1, Math.min(2, Math.floor(minutes / 3)))
// Over the limit the server waits this much longer for a move already on its way.
export const moveGrace = 3000
// The third pass in a game, or the second in a row, loses on time.
export const passLimit = { total: 3, row: 2 }
export const isPass = (turn?: Turn) => turn?.action?.kind === 'pass'
// Matches saved before rounds kept the number of wins: first to 2 is the same as 3 rounds.
export function seriesOptions({ goal, ...options }: Options & { goal?: number }): Options {
  return { ...options, rounds: options.rounds ?? (goal ?? 1) * 2 - 1, moveLimit: options.moveLimit || fitMoveLimit(options.minutes) }
}
type Standing = Pick<Room, 'score' | 'game' | 'options' | 'resigned'>
// A draw uses up a round. The series stops early when the leader cannot be caught any more.
export function seriesOver({ score, game, options, resigned }: Standing) {
  const left = options.rounds - game
  return !!resigned || left <= 0 || Math.abs(score.human - score.orc) > left
}
export function seriesWinner({ score, resigned }: Standing): Side | undefined {
  if (resigned) return resigned === 'human' ? 'orc' : 'human'
  if (score.human !== score.orc) return score.human > score.orc ? 'human' : 'orc'
}
export function winnerOf(room: Room) {
  return room.match && room.status === 'finished' && seriesOver(room)
    ? seriesWinner(room)
    : room.match?.winner
}
export function thinkingSide(room: Room) {
  const m = room.match
  if (!m || room.toss || room.placing || room.status !== 'playing' || m.winner || m.draw) return undefined
  return room.id === 'preview' || room.mcp?.[m.side] ? m.side : undefined
}

export const defaults: Options = { minutes: 5, moveLimit: 1, rounds: 3, remarks: true, opening: 'classic' }
let viewerId: string | undefined
// The match whose board this page has set up. The server starts the clocks once every open page has.
let boardReady: string | undefined
export const markBoardReady = (match?: string) => {
  boardReady = match
}
export async function roomRequest<T = Room>(
  id: string,
  action?: string,
  value?: unknown,
  role = 'host',
): Promise<T> {
  viewerId ??= crypto.randomUUID()
  const headers: Record<string, string> = { 'X-Lux-Viewer': viewerId }
  if (boardReady) headers['X-Lux-Board'] = boardReady
  if (role !== 'watch' || action === 'create') {
    const key = 'lux-seat-' + (action === 'create' ? 'host' : role)
    const secret = sessionStorage.getItem(key) || crypto.randomUUID()
    sessionStorage.setItem(key, secret)
    headers['X-Lux-Player'] = secret
  }
  const url = '/api/rooms?id=' + encodeURIComponent(id)
  const response = await fetch(
    url,
    action
      ? {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, value }),
        }
      : { cache: 'no-store', headers },
  )
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}
