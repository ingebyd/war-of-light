import type { Race } from './warriors'

// Commander ranks by experience. Experience only grows, so a rank never drops.
// A win gives 3, a draw or a loss gives 1. Only games against another player's warrior count:
// training with the bot and battles between warriors of one owner give nothing.
export const rankThresholds = [0, 10, 30, 60, 100, 160, 250, 400] as const
export const topRank = rankThresholds.length
export const winExperience = 3
export const gameExperience = 1

export function experience(games: number, wins: number) {
  return wins * winExperience + (games - wins) * gameExperience
}
export function rankOf(points: number) {
  let rank = 1
  rankThresholds.forEach((threshold, index) => {
    if (points >= threshold) rank = index + 1
  })
  return rank
}
// Experience the next rank needs, or undefined at the top.
export function nextRankAt(rank: number): number | undefined {
  return rankThresholds[rank]
}

// Files are trimmed to the badge, so the size on screen grows with the rank instead.
export function rankScale(rank: number) {
  return 0.6 + (0.4 * (Math.min(Math.max(rank, 1), topRank) - 1)) / (topRank - 1)
}
// Every race draws its own insignia, files in public/ranks.
const insignia: Partial<Record<Race, string>> = {
  human: 'human',
  orc: 'orc',
  elf: 'elf',
  undead: 'undead',
  beast: 'beast',
}
export function rankUrl(race: Race, rank: number) {
  const clamped = Math.min(Math.max(Math.round(rank), 1), topRank)
  return '/ranks/' + (insignia[race] ?? 'human') + '-' + clamped + '.webp'
}
