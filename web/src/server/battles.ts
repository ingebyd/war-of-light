import { accounts, type PublicBattle } from './accounts.ts'
import type { BattleCard } from '../components/Battles'

const card = ({ room, game, human, orc, moves, ended, replay }: PublicBattle): BattleCard => ({
  id: room + '~' + game,
  human,
  orc,
  moves,
  ended,
  winner: replay.winner,
})
export const recentBattles = () => accounts().publicBattles().map(card)
export function findBattle(id: string) {
  const key = decodeURIComponent(id).match(/^([a-f0-9-]{36})~([1-9]\d{0,8})$/)
  const battle = key && accounts().publicBattles(1, key[1], Number(key[2]))[0]
  return battle ? card(battle) : undefined
}
