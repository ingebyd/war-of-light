import type { Action } from '../../src/match'

const abilityKinds: readonly string[] = ['recalibrate', 'crane', 'roots', 'cairn', 'howl']

export type Spin = 'left' | 'right'
export type CastKind = 'recalibrate' | 'crane' | 'roots' | 'cairn' | 'howl'
// What the owner has chosen so far while casting a ready ability.
export interface CastChoice {
  unit?: string
  spin?: Spin
  other?: string
  otherSpin?: Spin
  to?: number
}
export type CastStage = 'unit' | 'other' | 'cell' | 'spin' | 'done'

const unique = <T>(values: T[]) => [...new Set(values)]

// The next step of a cast, what the board may offer for it, and the legal cast once one is left.
export function castStep(legal: Action[], c: CastChoice) {
  const casts = legal.filter((a) => abilityKinds.includes(a.kind))
  const kind = casts[0]?.kind as CastKind | undefined
  const fits = casts.filter(
    (a) =>
      (!c.unit || a.unit === c.unit) &&
      (!c.spin || a.spin === c.spin) &&
      (!c.other || a.other === c.other) &&
      (!c.otherSpin || a.otherSpin === c.otherSpin) &&
      (c.to === undefined || a.to === c.to),
  )
  const stage: CastStage =
    kind === 'cairn'
      ? c.to === undefined
        ? 'cell'
        : 'done'
      : !c.unit
        ? 'unit'
        : kind === 'crane'
          ? c.to === undefined
            ? 'cell'
            : 'done'
          : kind === 'recalibrate'
            ? !c.spin
              ? 'spin'
              : !c.other
                ? 'other'
                : !c.otherSpin
                  ? 'spin'
                  : 'done'
            : kind === 'howl' && !c.spin
              ? 'spin'
              : 'done'
  // Pieces to pick, cells to pick, or the rotations left for the piece in hand.
  const pieces = unique(fits.map((a) => (stage === 'other' ? a.other! : a.unit)))
  const cells = unique(fits.map((a) => a.to)).filter((n) => n >= 0)
  const spins = unique(fits.map((a) => (kind === 'recalibrate' && c.spin ? a.otherSpin! : a.spin!)))
  const chosen = stage === 'done' && fits.length === 1 ? fits[0] : undefined
  return { kind, stage, pieces, cells, spins, chosen }
}
