import type { Race } from '../warriors'

// One champion per race. Names, lines and lessons are in messages/*.json under Landing.
// The record is a sample: battles on the page add to it. `soon` marks races that cannot fight yet.
export interface Champion {
  race: Race
  color: string
  games: number
  wins: number
  soon?: boolean
}
export const champions: Champion[] = [
  { race: 'human', color: '#76d2ff', games: 48, wins: 31 },
  { race: 'orc', color: '#ff9871', games: 63, wins: 37 },
  { race: 'elf', color: '#96ed9c', games: 52, wins: 38 },
  { race: 'undead', color: '#c79bff', games: 99, wins: 54 },
  { race: 'dwarf', color: '#ffb35c', games: 71, wins: 40, soon: true },
  { race: 'beast', color: '#f2b35a', games: 57, wins: 34 },
  { race: 'troll', color: '#a9cfee', games: 40, wins: 19, soon: true },
  { race: 'goblin', color: '#b5d957', games: 66, wins: 29, soon: true },
]

// Lesson diagrams: pieces on a 5 by 5 board as "kind x y facing". Capital letters are the champion's own pieces.
// g source, m mirror, p prism, s shield, c citadel. "!" marks the sources that fire.
export const lessons: Record<Race, [string, string, string, string]> = {
  human: ['G04n! M01se s31s', 'g42w! S22e C02', 'G04n! M01se M41sw s24w c44', 'G04n! M01se m31sw C34'],
  orc: ['G02e! m32ne', 'G04e! m34nw c31', 'G24n! s12s s32s c20', 'g00e! M30sw C33'],
  elf: ['G04n! M00se M30sw M33nw c13', 'G02e! P22nw g42w!', 'G04e! M44nw c41', 'G01e! M31ne C42'],
  dwarf: ['g20s! S12n S22n S32n C24', 'g41w! S11n C14', 'g42w! G12n C02', 'g41w! M11se M13ne s43s'],
  undead: ['g42w! M22nw C02', 'g00e! M30sw c33', 'G01e! s31w c41', 'G24n! m21ne c20'],
  beast: ['G14n! M12se s42s', 'G24n! c20', 'G03n! M00se M40sw M43nw c23 s13w', 'g20s! S03n S43n C24'],
  troll: ['g43w! S23e C03', 'g20s! C33', 'G01e! m21se', 'G04n! M00se M40sw C43'],
  goblin: ['g41w! M11se m13se', 'G02e! P22ne g42w! s24w', 'G04e! M24nw M21sw c01', 'G44n! M41sw C11'],
}

const way = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
  ne: [1, -1],
  se: [1, 1],
  sw: [-1, 1],
  nw: [-1, -1],
} satisfies Record<string, [number, number]>
type Way = keyof typeof way
export interface Piece {
  own: boolean
  kind: string
  x: number
  y: number
  face?: Way
  fires: boolean
}
export function parse(text: string): Piece[] {
  return text.split(' ').map((code) => ({
    own: code[0] < 'a',
    kind: code[0].toLowerCase(),
    x: Number(code[1]),
    y: Number(code[2]),
    face: (code.slice(3).replace('!', '') || undefined) as Way | undefined,
    fires: code.endsWith('!'),
  }))
}
export const center = (n: number) => 10 + n * 18
// Follows the light by the rules of the game: prisms turn it on both faces, mirrors only on the glass.
export function trace(pieces: Piece[], source: Piece) {
  let { x, y } = source
  let [dx, dy] = way[source.face!]
  let path = `M${center(x)} ${center(y)}`
  for (let i = 0; i < 60; i++) {
    x += dx
    y += dy
    if (x < 0 || y < 0 || x > 4 || y > 4)
      return { path: path + `L${center(x) - dx * 9} ${center(y) - dy * 9}`, end: 'exit' as const }
    const piece = pieces.find((p) => p.x === x && p.y === y)
    if (!piece) continue
    path += `L${center(x)} ${center(y)}`
    const [nx, ny] = piece.face ? way[piece.face] : [0, 0]
    const k = dx * nx + dy * ny
    if (piece.kind === 'g' || (piece.kind === 's' && k === -1)) return { path, end: 'block' as const, piece }
    if (piece.kind === 'p' || (piece.kind === 'm' && k < 0)) {
      dx -= k * nx
      dy -= k * ny
      continue
    }
    return { path, end: 'hit' as const, piece }
  }
  return { path, end: 'exit' as const }
}
