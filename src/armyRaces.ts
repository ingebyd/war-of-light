import type { Side } from './match'

// The protocol uses historical seat names even when both players choose the same race.
export const armyTypes = ['human', 'orc', 'elf', 'undead', 'beast'] as const
export type ArmyRace = (typeof armyTypes)[number]
export type ArmyRaces = Record<Side, ArmyRace>

export function armyRaces(heroes?: Partial<Record<Side, { race: string }>>): ArmyRaces {
  function resolve(side: Side) {
    const race = heroes?.[side]?.race
    return armyTypes.find((type) => type === race) ?? side
  }
  return { human: resolve('human'), orc: resolve('orc') }
}
