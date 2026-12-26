import { size, type Point } from './optics'
export type Side = 'human' | 'orc'
export type Role = 'source' | 'mirror' | 'prism' | 'core' | 'shield'
export interface Unit {
  id: string
  side: Side
  role: Role
  at: Point
  facing: number
}
export type Ability = 'recalibrate' | 'crane' | 'roots' | 'cairn' | 'howl'
export interface Action {
  unit: string
  // A pass is a turn the room gave away when its side ran out of time for the move. It never appears in legal.
  kind: 'left' | 'right' | 'step' | 'swap' | Ability | 'pass'
| 'right' | 'step' | 'swap' | Ability
  to: number
  // Race abilities: rotation direction, and the second piece of a recalibration.
  spin?: 'left' | 'right'
  other?: string
  otherSpin?: 'left' | 'right'
}
export interface AbilityState {
  side: Side
  race: string
  ability: Ability
  charge: number
  need: number
  ready: boolean
}
// What abilities left on the board. Each lasts until its caster's next turn.
export interface Effects {
  cairns?: { side: Side; at: Point }[]
  roots?: { side: Side; unit: string }[]
}
export interface Turn {
  assisted?: boolean
  side: Side
  action: Action
  from: Point
  // A pass fires nothing: its shot ends in none with no points.
  shot: { points: Point[]; end: 'hit' | 'block' | 'exit' | 'loop' | 'none'; target?: string }
}
export interface Match {
  id: string
  ply: number
  units: Unit[]
  side: Side
  winner?: Side
  draw: boolean
  legal: Action[]
  last?: Turn
  // Present only when the match was created with races.
  abilities?: AbilityState[]
  effects?: Effects
}
export const abilities: readonly Ability[] = ['recalibrate', 'crane', 'roots', 'cairn', 'howl']
// Steps, swaps and rotations, without race abilities.
export const plain = (a: Action) => !(abilities as readonly string[]).includes(a.kind)
export const cell = (to: number): Point => [to % size, Math.floor(to / size)]
export const index = ([x, y]: Point) => x + y * size
export const names: Record<Role, string> = {
  source: 'Источник',
  mirror: 'Отражатель',
  prism: 'Призма',
  shield: 'Щит',
  core: 'Цитадель',
}
export const sides = { human: 'Люди', orc: 'Орки' }
const storageKey = 'white-pass-match'
const endpoint = '/api/matches'

export async function loadMatch(fresh = false): Promise<Match> {
  const id = !fresh && sessionStorage.getItem(storageKey)
  if (id) {
    const r = await fetch(endpoint + '/' + id)
    if (r.ok) return r.json()
    if (r.status !== 404) throw new Error('Match unavailable')
  }
  const r = await fetch(endpoint, { method: 'POST' })
  if (!r.ok) throw new Error('Match creation failed')
  const game: Match = await r.json()
  sessionStorage.setItem(storageKey, game.id)
  return game
}
export async function play(game: Match, action: Action) {
  const r = await fetch(endpoint + '/' + game.id + '/turns', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ply: game.ply, side: game.side, action }),
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok && r.status !== 409 && r.status !== 422) throw new Error('Failed to confirm move')
  const state: Match = await r.json()
  return { state, accepted: r.ok }
}
