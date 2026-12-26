import { armyTypes } from '../../src/armyRaces.ts'
import type { Remark } from './banter'
import type { Side, Turn, Unit } from '../../src/match'
import type { Tactic } from './tactics'

export const races = [...armyTypes, 'dwarf', 'troll', 'goblin'] as const
export type Race = (typeof races)[number]
export const playableRaces = armyTypes
export function isPlayableRace(race: Race) {
  return playableRaces.some((allowed) => allowed === race)
}
// One warrior per playable race.
export const warriorLimit = playableRaces.length
export type Connection = { id: string; client: string; device: string; created: number }
// rank is the commander rank when the warrior took its seat, absent for bots and guests.
export type Hero = { race: Race; portrait: number; rank?: number }
export type Warrior = Hero & { id: string; name: string; tactic: Tactic; orders?: string }
export type Member = Warrior & {
  connection: string | null
  games: number
  wins: number
  // Points toward the commander rank, see ranks.ts.
  experience: number
  status: 'legacy' | 'pending' | 'linked' | 'disconnected'
}
export type Lesson = { room: string; game: number; note: string }
export type Battle = {
  room: string
  game: number
  side: Side
  outcome: 'win' | 'loss' | 'draw'
  opponent: string | null
  ended: number | null
  moves: number | null
  hasBoard: number
  warrior: string
  warriorId: string
}
export type Replay = {
  game: number
  first?: Side
  initial: Unit[]
  turns: Turn[]
  remarks?: (Remark | null)[]
  winner?: Side
  draw?: boolean
  // Both sides agreed to the draw.
  agreed?: boolean
  timeout?: boolean
  resigned?: Side
  // Models the agents reported for this game.
  models?: Partial<Record<Side, string>>
}
export type Mood = 'neutral' | 'thinking' | 'win' | 'loss'
export function reaction(turn: Turn, side: Side): Mood {
  if (turn.shot.end !== 'hit' || !turn.shot.target) return 'neutral'
  return turn.shot.target.startsWith(side) ? 'loss' : 'win'
}
export const portraitUrl = ({ race, portrait }: Hero, mood: Mood = 'neutral') =>
  '/heroes/' + race + '-' + portrait + (mood === 'neutral' ? '' : '-' + mood) + '.webp'
// Pictures a player can choose besides the portraits of warriors, files in public/avatars named race-name.
export const emblems = {
  human: ['cadet', 'astronomer', 'bannerwoman', 'engineer', 'templar', 'marshal', 'sharpshooter', 'herald'],
  orc: ['warchief', 'forge-shaman', 'welder', 'old-chain', 'grunt', 'drummer', 'scavenger', 'furnace'],
  elf: ['archer', 'druid', 'warden', 'moon-priestess', 'leaf-knight', 'seed-keeper', 'root-binder', 'ash-king'],
  undead: ['lich', 'banshee', 'death-knight', 'grave-warden', 'necromancer', 'crow-doctor', 'corpse-queen', 'revenant'],
  beast: ['wolf-alpha', 'bear-shaman', 'owl-seer', 'boar-warrior', 'lynx-huntress', 'elk-elder', 'fox-scout', 'raven-caller'],
} as const satisfies Record<(typeof playableRaces)[number], readonly string[]>
export type EmblemRace = keyof typeof emblems
export const emblemKey = (race: EmblemRace, name: string) => race + '-' + name
export const heroAvatars: Hero[] = playableRaces.flatMap((race) =>
  [0, 1, 2, 3].map((portrait) => ({ race, portrait })),
)
export const emblemUrl = (race: EmblemRace, name: string) => '/avatars/' + emblemKey(race, name) + '.webp'
export const avatarUrls = [
  ...heroAvatars.map((hero) => portraitUrl(hero)),
  ...(Object.keys(emblems) as EmblemRace[]).flatMap((race) => emblems[race].map((name) => emblemUrl(race, name))),
]
export function validName(name: string) {
  return name.length <= 24 && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+()-]*$/u.test(name) && !/^lux_/i.test(name)
}
// Player names are unique, so one name must not look like another. One alphabet per name.
const alphabets = /^(?:[0-9A-Za-z ._+()-]+|[0-9Ѐ-џ ._+()-]+)$/
// Accented letters pass only when they come apart into a plain letter and a mark, unlike Ł or Ø.
const unaccented = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '')
// Returns the name as it is stored, or nothing when it is not allowed.
export function playerName(value: string) {
  const name = value.normalize('NFKC').trim().replace(/\s+/g, ' ')
  return validName(name) && !/\p{M}/u.test(name) && alphabets.test(unaccented(name)) ? name : undefined
}
const lookalikes: Record<string, string> = Object.fromEntries(
  [...'АВЕЅІЈКМНОРСТУХЗL10'].map((char, i) => [char, 'ABESIJKMHOPCTYX3IIO'[i]]),
)
// Names with the same key look alike: case, accents, separators and similar letters do not count.
export function nameKey(name: string) {
  const plain = unaccented(name)
    .toUpperCase()
    .replace(/[\s._+()-]/g, '')
  return Array.from(plain, (char) => lookalikes[char] ?? char).join('')
}
