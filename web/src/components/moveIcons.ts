import {
  ArrowLeftRight,
  createLucideIcon,
  Crosshair,
  Move,
  PawPrint,
  RotateCcw,
  RotateCw,
  Skull,
  Sprout,
  TimerOff,
  type LucideIcon,
} from 'lucide-react'
import type { Action } from '../../../src/match'

const CraneHook = createLucideIcon('CraneHook', [
  ['path', { d: 'M9 2v3m6-3v3', key: 'cables' }],
  ['path', { d: 'M6 5h12v2l-3 4H9L6 7Z', key: 'block' }],
  ['path', { d: 'm14 5-4 6', key: 'stripe' }],
  [
    'path',
    {
      d: 'M11 11h2v1.2c3 .7 4.5 2.5 4.5 5.1 0 3-2.6 5.2-5.9 5.2-4.1 0-6.2-3.2-6.1-7.6 1.7 2.8 3.3 4.3 5.7 4.3 1.7 0 2.8-.9 2.8-2.2 0-1.5-1.1-2.2-3-2.5Z',
      fill: 'currentColor',
      strokeWidth: '0.8',
      key: 'hook',
    },
  ],
])

// One icon per kind of turn, race abilities included.
export const moveIcons: Record<Action['kind'], LucideIcon> = {
  left: RotateCcw,
  right: RotateCw,
  step: Move,
  swap: ArrowLeftRight,
  recalibrate: Crosshair,
  crane: CraneHook,
  roots: Sprout,
  cairn: Skull,
  howl: PawPrint,
  pass: TimerOff,
}
