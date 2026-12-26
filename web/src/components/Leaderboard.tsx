'use client'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Link } from '../i18n/navigation'
import type { Leader } from '../server/series'
import { Frame } from './Battles'

type List = 'arena' | 'training'
// The page comes with the same table for everyone. The fresh copy also marks the viewer.
export function LeaderRows({
  list,
  leaders: initial,
  compact = false,
}: {
  list: List
  leaders: Leader[]
  compact?: boolean
}) {
  const t = useTranslations()
  const [fresh, refresh] = useState<Leader[]>()
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/leaders', { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : undefined))
      .then((lists?: Record<List, Leader[]>) => refresh(lists?.[list]))
      .catch(() => {})
    return () => controller.abort()
  }, [list])
  const leaders = (fresh?.length ? fresh : initial).slice(0, compact ? 5 : undefined)
  const rated = leaders[0]?.rating !== undefined
  const number = 'p-2.5 text-right tabular-nums '
  return (
    <div className="rounded-xl border border-edge bg-panel overflow-hidden">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted">
          <tr className="border-b border-edge">
            <th className="p-2.5 w-9 text-right font-semibold">#</th>
            <th className="p-2.5 text-left font-semibold">{t('Leaders.player')}</th>
            {(!compact || !rated) && (
              <>
                <th className={number + 'font-semibold'}>{t('Leaders.wins')}</th>
                <th className={number + 'font-semibold max-sm:hidden'}>{t('Leaders.draws')}</th>
                <th className={number + 'font-semibold' + (rated ? ' max-sm:hidden' : '')}>
                  {t('Leaders.losses')}
                </th>
              </>
            )}
            {rated && <th className={number + 'font-semibold'}>{t('Leaders.rating')}</th>}
          </tr>
        </thead>
        <tbody>
          {leaders.map((leader, i) => (
            <tr
              key={i}
              className={'border-b border-edge last:border-0 ' + (leader.mine ? 'bg-cyan/10' : '')}
              title={leader.mine ? t('Leaders.mine') : undefined}
            >
              <td className={number + (i < 3 ? 'text-gold font-extrabold' : 'text-muted')}>{i + 1}</td>
              <td className="p-2.5 max-w-0 w-full">
                <span className="row gap-2.5">
                  <img
                    src={leader.avatar}
                    alt=""
                    className={'rounded-md border border-edge shrink-0 ' + (compact ? 'size-8' : 'size-10')}
                  />
                  <b className="min-w-0 truncate">{leader.name}</b>
                </span>
              </td>
              {(!compact || !rated) && (
                <>
                  <td className={number + 'text-live font-bold'}>{leader.wins}</td>
                  <td className={number + 'text-muted max-sm:hidden'}>{leader.draws}</td>
                  <td className={number + 'text-orc' + (rated ? ' max-sm:hidden' : '')}>{leader.losses}</td>
                </>
              )}
              {rated && <td className={number + 'font-extrabold text-gold'}>{leader.rating}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Leaderboard(lists: Record<List, Leader[]>) {
  const t = useTranslations()
  const [list, choose] = useState<List>('arena')
  return (
    <Frame>
      <h1 className="font-extrabold text-3xl">{t('Leaders.title')}</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('Leaders.title')}>
        {(['arena', 'training'] as const).map((key) => (
          <button
            key={key}
            aria-pressed={list === key}
            onClick={() => choose(key)}
            className="control aria-pressed:text-gold aria-pressed:border-gold aria-pressed:bg-[#302b25]"
          >
            {t(`Leaders.${key}`)}
          </button>
        ))}
      </div>
      <p className="text-muted leading-relaxed max-w-[640px]">{t(`Leaders.${list}Hint`)}</p>
      {lists[list].length ? (
        <LeaderRows key={list} list={list} leaders={lists[list]} />
      ) : (
        <div className="grid justify-items-start gap-4 py-6">
          <p className="text-muted">{t(list === 'arena' ? 'Leaders.empty' : 'Leaders.noTraining')}</p>
          <Link href="/arena" className="control primary">
            {t('UI.exit')}
          </Link>
        </div>
      )}
    </Frame>
  )
}
