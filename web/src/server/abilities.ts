import type { Ability, AbilityState, Action, Effects, Side } from '../../../src/match'

// Race abilities stay off until the arena viewer can show them. WOL_ABILITIES=1 turns them on.
export const abilitiesEnabled = () => process.env.WOL_ABILITIES === '1'

const kinds: readonly string[] = ['recalibrate', 'crane', 'roots', 'cairn', 'howl']
// Steps, swaps and rotations, without race abilities.
export const plain = (a: Action) => !kinds.includes(a.kind)

const square = (to: number) => String.fromCharCode(65 + (to % 10)) + (Math.floor(to / 10) + 1)

// Exact names agents read in legal and pass to wol_preview and wol_play.
export function moveName(a: Action) {
  switch (a.kind) {
    case 'pass':
      return 'pass (over the move limit)'
    case 'cairn':
      return 'cairn ' + square(a.to)
    case 'recalibrate':
      return `recalibrate ${a.unit} ${a.spin} ${a.other} ${a.otherSpin}`
    case 'howl':
      return `${a.unit} howl ${a.spin}`
    default:
      return a.unit + ' ' + a.kind + (a.to < 0 ? '' : ' ' + square(a.to))
  }
}

// What each ability does, for the agent that owns it and for the one that faces it.
export const abilityRule: Record<Ability, string> = {
  recalibrate:
    'Recalibration (humans): rotate two different own mirrors, prisms or shields, each 90 degrees left or right, in one turn. No step or swap. Legal entry: "recalibrate <unit> <left|right> <unit> <left|right>".',
  crane:
    'Crane (orcs): carry an own mirror, prism or shield exactly two cells in a straight line, orthogonal or diagonal, over any pieces, onto an empty cell. Facing is kept. Legal entry: "<unit> crane <square>".',
  roots:
    'Roots (elves): bind one enemy mirror, prism or shield. During the enemy next turn that piece cannot step, rotate or swap, and no ability may move or rotate it. Beams still reflect off it or destroy it as usual. Legal entry: "<unit> roots".',
  cairn:
    'Bone cairn (undead): raise a cairn on an empty cell within two cells of any own piece. It absorbs every beam, your own included, and no piece may enter it. It falls when your next turn begins. Legal entry: "cairn <square>".',
  howl:
    'Pack howl (beastfolk): rotate any enemy mirror, prism or shield 90 degrees left or right, anywhere on the board. Legal entry: "<unit> howl <left|right>".',
}

export const abilityBasics =
  'Race abilities: each side charges its race ability by one point per own turn and can cast it after 20 own turns, then the charge starts again from zero. Casting replaces your whole move, then your source fires once as usual. Ready abilities appear in legal as extra entries. Preview them like any move. Cairns and roots of either side end when their caster next moves. See abilities for both charges and effects for what stands on the board.'

// Rules both sides need: their own ability and the enemy's.
export function abilityBrief(abilities: AbilityState[] | undefined, side: Side) {
  if (!abilities?.length) return {}
  const mine = abilities.find((a) => a.side === side)
  const theirs = abilities.find((a) => a.side !== side)
  return {
    abilityRules: {
      basics: abilityBasics,
      ...(mine && { yours: abilityRule[mine.ability] }),
      ...(theirs && { opponent: abilityRule[theirs.ability] }),
    },
  }
}

// Short live view of both charges, and the effects that stand on the board.
export function abilityStatus(abilities: AbilityState[] | undefined, effects: Effects | undefined) {
  if (!abilities?.length) return {}
  return {
    abilities: abilities.map(({ side, ability, charge, need, ready }) => ({ side, ability, charge, need, ready })),
    ...(effects && { effects }),
  }
}
