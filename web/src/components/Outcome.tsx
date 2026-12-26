import { useState } from 'react'
import { X } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { ArmyRaces } from '../../../src/armyRaces'
import type { Side } from '../../../src/match'
import { seriesOver, winnerOf, type Room } from '../model'
import { Link } from '../i18n/navigation'
import { Avatar } from './Journal'

// Who took the round, over the board. The next round or the close button removes it.
export function Outcome({ room: r, races }: { room: Room; races: ArmyRaces }) {
  const t = useTranslations()
  const [closed, close] = useState(false)
  const winner = winnerOf(r)
  const final = r.status === 'finished'
  // A saved round from the middle of a series is closed, but it does not decide the series.
  const decisive = final && seriesOver(r)
  const single = r.options.rounds === 1
  if (closed) return null
  const color = winner === 'orc' ? 'text-orc' : winner ? 'text-human' : 'text-gold'
  const digit = (side: Side) => (
    <span
      className={
        (side === 'orc' ? 'text-orc' : 'text-human') + (side === r.match!.winner ? ' outcome-point' : '')
      }
    >
      {r.score[side]}
    </span>
  )
  return (
    <div
      role="status"
      data-left-race={races.human}
      data-right-race={races.orc}
      className="outcome absolute inset-x-0 top-[6%] z-20 mx-auto w-[min(470px,calc(100%-24px))] pointer-events-none"
    >
      <div className="outcome-card relative grid grid-cols-1 justify-items-center text-center gap-1.5 rounded-2xl border border-gold/50 bg-panel/95 shadow-2xl px-5 sm:px-8 py-4 sm:py-5">
        <button
          className="icon absolute! top-1.5 right-1.5 pointer-events-auto"
          aria-label={t('UI.close')}
          onClick={() => close(true)}
        >
          <X size={17} />
        </button>
        {!single && (
          <p className="text-gold font-bold text-sm">
            {t('Arena.round', { number: r.game, count: r.options.rounds })}
          </p>
        )}
        <div className="row justify-center gap-3 max-w-full">
          {winner && (
            <span className={'commander-portrait outcome-portrait flex shrink-0 max-sm:hidden ' + color}>
              <Avatar side={winner} hero={r.heroes?.[winner]} mood="win" big />
            </span>
          )}
          <h2 className={'font-extrabold text-xl sm:text-[26px] leading-tight wrap-anywhere ' + color}>
            {winner
              ? t(decisive ? 'Outcome.match' : 'Outcome.round', { agent: r.agents[winner] })
              : t('Arena.draw')}
          </h2>
        </div>
        <div className="row justify-center gap-4 font-extrabold text-[54px] sm:text-[72px] leading-none tabular-nums">
          {digit('human')}
          <span className="text-muted text-[0.7em]">:</span>
          {digit('orc')}
        </div>
        <p className="text-muted text-sm">
          {r.resigned
            ? t('Outcome.resigned', { agent: r.agents[r.resigned] })
            : decisive
              ? t(single ? 'Outcome.over' : 'Outcome.seriesOver')
              : !final && t('Outcome.next')}
        </p>
        {final && (
          <div className="flex flex-wrap justify-center gap-2 mt-2 pointer-events-auto">
            <Link className="control primary" href="/arena">
              {t('UI.exit')}
            </Link>
            <Link className="control" href="/history">
              {t('Nav.history')}
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
