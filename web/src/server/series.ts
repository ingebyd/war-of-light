import { accounts, type SeriesRow } from './accounts.ts'
import { seriesOver, seriesWinner, type SeriesCard } from '../model.ts'
import { portraitUrl } from '../warriors.ts'

function card(row: SeriesRow): SeriesCard {
  const { room, game, side, human, orc, score, ended, heroes } = row
  return {
    id: room + '~' + game,
    names: { human, orc },
    heroes: {
      human: heroes.human ?? { race: 'human', portrait: 0 },
      orc: heroes.orc ?? { race: 'orc', portrait: 0 },
    },
    score,
    winner: seriesWinner(row),
    you: side,
    ended,
  }
}
export function ownSeries(owner: string, limit: number) {
  // Series cut short by a restart stay only in the history of rounds.
  const rooms = new Map<string, SeriesCard>()
  for (const row of accounts().series({ owner }, limit * 3)) {
    if (!seriesOver(row)) continue
    // Two own warriors give two rows for one battle, and then nobody is "you".
    const twice = rooms.has(row.room)
    rooms.set(row.room, { ...card(row), ...(twice ? { you: undefined } : {}) })
  }
  return [...rooms.values()].slice(0, limit)
}
// Battles against a bot and open challenges. Challenges between friends stay private.
export function publicSeries(limit: number): SeriesCard[] {
  const rooms = new Map<string, SeriesCard>()
  // A battle of two warriors takes two rows.
  for (const row of accounts().series({ open: true }, limit * 2))
    if (seriesOver(row)) rooms.set(row.room, { ...card(row), you: undefined })
  return [...rooms.values()].slice(0, limit)
}

// A player with all their warriors. The table shows the nickname and avatar.
export type Leader = {
  name: string
  avatar: string
  mine: boolean
  wins: number
  draws: number
  losses: number
  // Missing in the list of battles against the bot.
  rating?: number
}
export const shownLeaders = 100
const start = 1000
const step = 32
// Elo over finished series between different players, all warriors of one player count together.
// The bot moves at random,
// so battles against it have their own list. A series cut short by a restart does not count.
export function leaderboard(viewer?: string): { arena: Leader[]; training: Leader[] } {
  const rooms = new Map<string, SeriesRow[]>()
  for (const row of accounts().series().reverse())
    if (seriesOver(row)) rooms.set(row.room, [...(rooms.get(row.room) ?? []), row])
  const arena = new Map<string, Leader>()
  const training = new Map<string, Leader>()
  function entry(list: Map<string, Leader>, { owner, player, avatar, race, portrait }: SeriesRow) {
    const found = list.get(owner)
    if (found) return found
    const added: Leader = {
      name: player,
      avatar: avatar ?? portraitUrl({ race, portrait }),
      mine: owner === viewer,
      wins: 0,
      draws: 0,
      losses: 0,
    }
    list.set(owner, added)
    return added
  }
  function count(leader: Leader, row: SeriesRow) {
    const winner = seriesWinner(row)
    leader[!winner ? 'draws' : winner === row.side ? 'wins' : 'losses']++
    return !winner ? 0.5 : winner === row.side ? 1 : 0
  }
  for (const [row, other] of rooms.values()) {
    if (!other) {
      if (!row.rival) count(entry(training, row), row)
      continue
    }
    if (row.owner === other.owner) continue
    const a = entry(arena, row)
    const b = entry(arena, other)
    const rating = a.rating ?? start
    const against = b.rating ?? start
    const change = step * (count(a, row) - 1 / (1 + 10 ** ((against - rating) / 400)))
    count(b, other)
    a.rating = rating + change
    b.rating = against - change
  }
  const tie = (a: Leader, b: Leader) => b.wins - a.wins || a.losses - b.losses
  return {
    arena: [...arena.values()]
      .sort((a, b) => b.rating! - a.rating! || tie(a, b))
      .map((leader) => ({ ...leader, rating: Math.round(leader.rating!) })),
    training: [...training.values()].sort(tie),
  }
}
