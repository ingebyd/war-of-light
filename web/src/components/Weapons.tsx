import { armyRaces } from '../../../src/armyRaces'
import type { Side } from '../../../src/match'
import type { Room } from '../model'

// Each race brings its own weapon. Until the second seat is taken, the first one stands alone.
export function Weapons({ room, className }: { room: Room; className: string }) {
  const races = armyRaces(room.heroes)
  const sides: Side[] = room.challenge && !room.challenge.taken ? ['human'] : ['human', 'orc']
  return (
    <div aria-hidden className={'relative shrink-0 pointer-events-none ' + className}>
      {sides.map((side) => (
        <img
          key={side}
          src={`/weapons/${races[side]}.webp`}
          alt=""
          className={
            'absolute inset-0 m-auto h-full w-auto max-w-none drop-shadow-[0_4px_8px_#000a] ' +
            (side === 'human' ? 'rotate-[38deg]' : '-rotate-[38deg]')
          }
        />
      ))}
    </div>
  )
}
