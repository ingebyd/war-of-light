import type { DisplayUnit } from '../../src/army'
import { armyTypes } from '../../src/armyRaces.ts'

export const rows = armyTypes
export const galleryRow = (row: number) => 8 - 2 * row
export const pairs = ['source', 'mirror', 'core', 'prism', 'shield'] as const
export type GalleryView = 'all' | { race: (typeof rows)[number]; role: (typeof pairs)[number] }

export function sizeComparison(): DisplayUnit[] {
  return (['human', 'elf', 'orc', 'undead', 'beast'] as const).flatMap((race, row) =>
    pairs.map((role, column): DisplayUnit => ({
      id: race + '-' + role,
      side: race === 'orc' ? 'orc' : 'human',
      race,
      role,
      at: [2 + column, galleryRow(row)],
      facing: 2,
    })),
  )
}

export function exhibits(): DisplayUnit[] {
  const pieces: DisplayUnit[] = []
  for (const [row, race] of rows.entries())
    for (const [pair, role] of pairs.entries())
      for (const [i, side] of (['human', 'orc'] as const).entries()) {
        pieces.push({
          id: [race, role, side].join('-'),
          side,
          race,
          role,
          at: [pair * 2 + i, galleryRow(row)],
          facing: 2,
        })
      }
  return pieces
}
