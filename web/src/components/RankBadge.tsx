import { useTranslations } from 'next-intl'
import { nextRankAt, rankScale, rankUrl } from '../ranks'
import type { Race } from '../warriors'

// Commander rank insignia drawn in the race's own style. Without a rank (bots, guests) nothing shows.
export function RankBadge({
  race,
  rank,
  experience,
  className = '',
}: {
  race: Race
  rank?: number
  experience?: number
  className?: string
}) {
  const t = useTranslations('Ranks')
  if (!rank) return null
  const name = t(`r${rank as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`)
  const next = nextRankAt(rank)
  const progress =
    experience === undefined
      ? ''
      : ' · ' +
        (next === undefined
          ? t('top', { number: experience })
          : t('toNext', { number: experience, count: next - experience }))
  const title = t('label') + ': ' + name + progress
  return (
    <img
      src={rankUrl(race, rank)}
      alt={title}
      title={title}
      draggable={false}
      style={{ scale: rankScale(rank) }}
      className={'object-contain drop-shadow-[0_1px_2px_#000c] ' + className}
    />
  )
}
