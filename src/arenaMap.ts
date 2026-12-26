export type ArenaMap = 'whitePass' | 'foundry' | 'grove' | 'veil' | 'hollow'

export function homeMap(race: string): ArenaMap {
  if (race === 'beast') return 'hollow'
  if (race === 'orc') return 'foundry'
  if (race === 'elf') return 'grove'
  if (race === 'undead') return 'veil'
  return 'whitePass'
}
